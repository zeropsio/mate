// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * Somebody opened a terminal on the Mate's server, told by two things: a connection that begins to
 * Zerops's daemon (:22 for SSH, :65436 for its web terminal and file browser), and a new process in the
 * daemon's unit or in VS Code's. What the Mate itself opens (its own terminal, HQ's command) neither tells
 * apart from its work, so the server notes that.
 *
 * The connection is heard from its first packet. The kernel's list of connections costs 15-22 ms a read
 * in a container (it walks the whole machine's table), so it is read once, for who stands there already.
 *
 * PROTOTYPE (z3 b23): the packets are tcpdump's, run as root by sudo; nothing here is meant to live.
 *
 * @module computer/entries
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";

import type { ComputerPaths } from "./record.ts";
import { decodeHello } from "./wire.ts";

export type EntryWay = "ssh" | "service" | "web" | "mate-terminal" | "command" | "vscode";
export interface Entry {
  readonly at: number;
  readonly way: EntryWay;
  /** Known only where the Mate opened it itself. */
  readonly person?: string | undefined;
  /** For the log and the prototype's measuring: what gave it away. */
  readonly sign?: string | undefined;
}

const DAEMON = "/sys/fs/cgroup/system.slice/zerops-zembed.service/cgroup.procs";
const VSCODE = "/sys/fs/cgroup/system.slice/system-zerops.slice/zerops@vscode.service/cgroup.procs";
const ESTABLISHED = "01";
/** How long a computer's own login may take from its connection to `computer attach`. */
export const LOGIN_WAIT_MS = 3_000;

/** Reads a file of the kernel's again and again through one descriptor. */
const reader = (path: string) => {
  let fd: number | undefined;
  let bytes = Buffer.allocUnsafe(256 * 1024);
  return (): string => {
    try {
      fd ??= NodeFS.openSync(path, "r");
      let length = 0;
      while (true) {
        const got = NodeFS.readSync(fd, bytes, length, bytes.length - length, length);
        if (got === 0) return bytes.toString("latin1", 0, length);
        length += got;
        if (length === bytes.length) bytes = Buffer.concat([bytes, Buffer.allocUnsafe(length)]);
      }
    } catch {
      if (fd !== undefined) NodeFS.closeSync(fd);
      fd = undefined;
      return "";
    }
  };
};

export interface Connection {
  readonly key: string;
  /** Sixteen bytes in hex; IPv4 four. */
  readonly from: string;
  readonly web: boolean;
  /** Another service of the project, not the VPN: both addresses begin alike. */
  readonly inside: boolean;
  readonly itself: boolean;
}

/** An address as the kernel's list writes it: words of four bytes, each backwards. */
const kernelAddress = (written: string): string =>
  (written.match(/.{8}/gu) ?? [])
    .map((word) => (word.match(/../gu) ?? []).toReversed().join(""))
    .join("")
    .toLowerCase()
    .replace(/^0{20}ffff/u, "");
/** An address as people write it, in the same hex. */
export const plainAddress = (written: string): string => {
  if (!written.includes(":")) {
    return written
      .split(".")
      .map((part) => Number(part).toString(16).padStart(2, "0"))
      .join("");
  }
  const [head = "", tail] = written.split("::");
  const parts = (text: string) => (text === "" ? [] : text.split(":"));
  const [before, after] = [parts(head), parts(tail ?? "")];
  return [...before, ...Array<string>(8 - before.length - after.length).fill("0"), ...after]
    .map((part) => part.padStart(4, "0"))
    .join("");
};
const connection = (from: string, port: number, here: string, web: boolean): Connection => {
  const half = from.length / 2;
  return {
    key: `${from}.${String(port)}`,
    from,
    web,
    inside: from.slice(0, half) === here.slice(0, half),
    itself: from === here,
  };
};

/** The connections to the daemon's two ports that stand in a list of the kernel's. */
export const connectionsIn = (list: string): ReadonlyArray<Connection> =>
  list.split("\n").flatMap((line) => {
    const [, local = "", remote = "", state] = line.trim().split(/\s+/u);
    const web = local.endsWith(":FF9C");
    if (state !== ESTABLISHED || !(web || local.endsWith(":0016"))) return [];
    const [here = ""] = local.split(":");
    const [from = "", port = ""] = remote.split(":");
    return [connection(kernelAddress(from), Number.parseInt(port, 16), kernelAddress(here), web)];
  });
const standingNow = () =>
  ["/proc/net/tcp6", "/proc/net/tcp"].flatMap((path) => connectionsIn(textOf(path) ?? ""));

export interface Packet {
  readonly one: Connection;
  readonly ends: boolean;
  readonly sequence: number;
}
/** A line of tcpdump's: a connection to the daemon that begins or ends. */
export const packetIn = (line: string): Packet | undefined => {
  const told =
    /^\S+ \S+ +In +IP6? (\S+)\.(\d+) > (\S+)\.(\d+): Flags \[([^\]]+)\](?:, seq (\d+))?/u.exec(
      line,
    );
  if (told === null) return undefined;
  const [, from = "", port, here = "", to, flags = "", sequence] = told;
  return {
    one: connection(plainAddress(from), Number(port), plainAddress(here), to === "65436"),
    ends: !flags.includes("S"),
    sequence: Number(sequence ?? -1),
  };
};
const PACKETS =
  "(tcp dst port 22 or tcp dst port 65436) and ((ip and tcp[13] & 7 != 0) or (ip6 and ip6[6] = 6 and ip6[53] & 7 != 0))";

const textOf = (path: string): string | undefined => {
  try {
    return NodeFS.readFileSync(path, "latin1");
  } catch {
    return undefined;
  }
};
const parentOf = (pid: string): string | undefined =>
  textOf(`/proc/${pid}/stat`)
    ?.replace(/^.*\) /su, "")
    .split(" ")[1];

type Told = "daemon" | "zerops" | "computer" | "editor" | "somebody" | "gone";
/** What a process in the daemon's unit is, by its own words. */
const tellOf = (pid: string): { readonly told: Told; readonly words: string } => {
  const line = textOf(`/proc/${pid}/cmdline`);
  if (line === undefined || line === "") return { told: "gone", words: "" };
  const words = line.split("\0").slice(0, -1);
  const said = words.join(" ");
  if (words[0] === "/opt/zerops/bin/zerops-zembed") return { told: "daemon", words: said };
  if (words[0]?.startsWith("/opt/zerops/bin/") === true) {
    try {
      if (NodeFS.statSync(`/proc/${pid}`).uid === 0) return { told: "zerops", words: said };
    } catch {
      return { told: "gone", words: said };
    }
  }
  // The same process on its way: the shell's words, the shim's path, the program with `--`.
  const asked = /(?:^|[\s/])computer (?:-- )?attach ([\w-]+)$/u.exec(said)?.[1];
  if (asked !== undefined && decodeHello(asked) !== undefined) {
    return { told: "computer", words: said };
  }
  return { told: "somebody", words: said };
};
const isEditorOwn = (words: string): boolean =>
  words === "-i" ||
  words.startsWith("/opt/zerops/bin/") ||
  words.startsWith("zcp service start vscode") ||
  // What VS Code leaves running when its last window closes. An extension host is a window that is open.
  (words.startsWith("/usr/lib/code-server/lib/node") &&
    (!words.includes("bootstrap-fork") ||
      /--type=(?:agentHost|fileWatcher|ptyHost)\b/u.test(words)));
/** VS Code keeps the window and the shells of a browser that vanished for three hours. A browser that is there holds a connection to :8081. */
const editorSeen = (): boolean =>
  ["/proc/net/tcp6", "/proc/net/tcp"].some((path) =>
    /^ *\d+: \S+:1F91 \S+ 01 /mu.test(textOf(path) ?? ""),
  );

export interface EntriesOptions {
  readonly everyMs: number;
  /** The addresses the Mate's computers come from. */
  readonly computers: () => ReadonlySet<string>;
  /** Its key is only a computer's connector's: a login that never got to `attach` is a link that failed. */
  readonly onlyComputers: (address: string) => boolean;
  /** A computer nobody knows the address of yet may come: its login is waited for. */
  readonly waitsForAny?: boolean;
  readonly entered: (entry: Entry) => void;
  /** Nobody hears the packets any more. */
  readonly deaf: (words: string) => void;
}

/** Follows who comes in, from the moment it resolves. What stood before is `standing`'s. */
export const watchEntries = async (options: EntriesOptions) => {
  const daemon = reader(DAEMON);
  const editor = reader(VSCODE);
  const pids = (list: string) => (list === "" ? [] : list.trimEnd().split("\n"));
  const enter = (way: EntryWay, sign: string) => options.entered({ at: Date.now(), way, sign });

  /** Connections that may be a computer's own login, oldest first. */
  const logins = new Map<
    string,
    { since: number; way: EntryWay; sequence: number; from: string }
  >();
  const heard = NodeChildProcess.spawn(
    "sudo",
    ["-n", "tcpdump", "--immediate-mode", "-l", "-n", "-S", "-tt", "-i", "any", PACKETS],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stopped = false;
  await new Promise<void>((resolve, reject) => {
    let words = "";
    heard.stderr.on("data", (piece: Buffer) => {
      words = (words + piece.toString()).slice(-500);
      if (words.includes("listening on")) resolve();
    });
    heard.once("error", reject);
    heard.once("exit", () => {
      reject(new Error(words));
      if (!stopped) options.deaf(words);
    });
  });
  NodeReadline.createInterface({ input: heard.stdout }).on("line", (line) => {
    const packet = packetIn(line);
    if (packet === undefined || packet.one.itself) return;
    const { one, ends, sequence } = packet;
    if (ends) {
      // The connector asks a way whether it leads here by reading the daemon's greeting: it said nothing.
      if (logins.get(one.key)?.sequence === sequence - 1) logins.delete(one.key);
      return;
    }
    const way = one.web ? "web" : one.inside ? "service" : "ssh";
    if (!one.web && (options.waitsForAny === true || options.computers().has(one.from))) {
      if (!logins.has(one.key))
        logins.set(one.key, { since: Date.now(), way, sequence, from: one.from });
    } else {
      enter(way, `T ${one.web ? "65436" : "22"}`);
    }
  });

  /** Each process of the two units, and whether its own children are nobody's either. */
  const processes = new Map<string, Told>();
  for (const pid of pids(daemon())) processes.set(pid, tellOf(pid).told);
  for (const pid of pids(editor())) processes.set(pid, "editor");
  /** Forked and not yet what they will be. */
  const young = new Map<string, number>();
  let longest = 0;
  let looks = 0;
  let last = performance.now();

  const lookAt = (pid: string, inEditor: boolean) => {
    const parent = parentOf(pid);
    const under = parent === undefined ? undefined : processes.get(parent);
    const { told, words } = tellOf(pid);
    if (told === "gone") return;
    if (inEditor) {
      const own = isEditorOwn(words);
      processes.set(pid, own ? "editor" : "somebody");
      if (!own && under !== "somebody") enter("vscode", `P ${words.slice(0, 80)}`);
      return;
    }
    if (told === "daemon") {
      if (!young.has(pid)) young.set(pid, Date.now());
      return;
    }
    young.delete(pid);
    const is = under === "zerops" || under === "computer" ? under : told;
    processes.set(pid, is);
    if (is === "computer" && under !== "computer") {
      // One login accounts for one connection; another that came with it stays somebody's.
      const [mine] = logins.keys();
      if (mine !== undefined) logins.delete(mine);
    }
    if (is === "somebody" && under !== "somebody") enter("ssh", `P ${words.slice(0, 80)}`);
  };

  const look = () => {
    const started = performance.now();
    longest = Math.max(longest, started - last);
    last = started;
    looks += 1;
    const [ofDaemon, ofEditor] = [pids(daemon()), pids(editor())];
    for (const pid of ofDaemon) if (!processes.has(pid)) lookAt(pid, false);
    for (const pid of ofEditor) if (!processes.has(pid)) lookAt(pid, true);
    for (const [pid, since] of young) {
      if (Date.now() - since < 1_000) continue;
      young.delete(pid);
      processes.set(pid, "daemon");
    }
    if (looks % 500 === 0) {
      const alive = new Set([...ofDaemon, ...ofEditor]);
      for (const pid of processes.keys()) if (!alive.has(pid)) processes.delete(pid);
    }
    for (const [key, { since, way, from }] of logins) {
      if (Date.now() - since < LOGIN_WAIT_MS) continue;
      logins.delete(key);
      if (!options.onlyComputers(from)) enter(way, "T 22, no computer attach");
    }
  };
  const timer = setInterval(look, options.everyMs);
  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
      heard.stdout.destroy();
      heard.kill();
    },
    /** Connections of somebody's that stand now, but for the ones named. */
    standing: (but: ReadonlySet<string>): ReadonlyArray<Connection> =>
      standingNow().filter(({ key, itself }) => !itself && !but.has(key)),
    /** A shell in VS Code that is open now. */
    editing: () =>
      editorSeen() &&
      pids(editor()).some((pid) => tellOf(pid).words !== "" && !isEditorOwn(tellOf(pid).words)),
    /** The longest time between two looks, since asked last. */
    longest: () => {
      const was = longest;
      longest = 0;
      return was;
    },
  };
};

/** The Mate's own memory of who was in; HQ keeps the one that counts. */
export interface EntriesKept {
  readonly last?: Entry | undefined;
  /** Terminals of the Mate's own that are open now. */
  readonly open: number;
}
/** Beside the computers' directory: every JSON file in there is a computer. */
const memory = (paths: ComputerPaths) => `${NodePath.dirname(paths.dir)}/computer-entries`;
export const entriesKept = (paths: ComputerPaths): EntriesKept => {
  try {
    return JSON.parse(NodeFS.readFileSync(`${memory(paths)}/entered.json`, "utf8")) as EntriesKept;
  } catch {
    return { open: 0 };
  }
};
export const keepEntries = (paths: ComputerPaths, kept: EntriesKept): void => {
  NodeFS.mkdirSync(memory(paths), { recursive: true, mode: 0o700 });
  const file = `${memory(paths)}/entered.json`;
  NodeFS.writeFileSync(`${file}.${String(process.pid)}`, JSON.stringify(kept), { mode: 0o600 });
  NodeFS.renameSync(`${file}.${String(process.pid)}`, file);
};

/** Where the Mate's computers come from: a file for each address. */
export const addressesKept = (paths: ComputerPaths): ReadonlySet<string> => {
  try {
    return new Set(NodeFS.readdirSync(`${memory(paths)}/from`));
  } catch {
    return new Set();
  }
};
/** `ownKey`: the address is of a key only the connector has, so no person comes from it. */
export const keepAddress = (paths: ComputerPaths, address: string, ownKey = false): void => {
  NodeFS.mkdirSync(`${memory(paths)}/from`, { recursive: true, mode: 0o700 });
  NodeFS.writeFileSync(`${memory(paths)}/from/${address}`, ownKey ? "key" : "");
};
export const isOwnKeyAddress = (paths: ComputerPaths, address: string): boolean =>
  textOf(`${memory(paths)}/from/${address}`) === "key";

/** What HQ has not confirmed yet, by delivery. */
export type Untold = Readonly<Record<string, Entry>>;
const untoldFile = (paths: ComputerPaths) => `${memory(paths)}/untold.json`;
export const untoldEntries = (paths: ComputerPaths): Untold => {
  try {
    return JSON.parse(NodeFS.readFileSync(untoldFile(paths), "utf8")) as Untold;
  } catch {
    return {};
  }
};
export const keepUntold = (paths: ComputerPaths, untold: Untold): void => {
  NodeFS.mkdirSync(memory(paths), { recursive: true, mode: 0o700 });
  NodeFS.writeFileSync(untoldFile(paths), JSON.stringify(untold), { mode: 0o600 });
};

/** Signs of one person's coming, each its own entry otherwise. */
const ONE_VISIT_MS = 10_000;
/** Notes an entry; the one it belongs to where one was noted just before. */
export const noteEntry = (paths: ComputerPaths, entry: Entry): Entry => {
  const kept = entriesKept(paths);
  if (kept.last !== undefined && entry.at - kept.last.at < ONE_VISIT_MS) return kept.last;
  keepEntries(paths, { ...kept, last: entry });
  return entry;
};

/** Which connection each live `attach` came by. */
export const claimsKept = (paths: ComputerPaths): ReadonlySet<string> => {
  const folder = `${memory(paths)}/claims`;
  const stands = new Set(standingNow().map(({ key }) => key));
  let pids: ReadonlyArray<string>;
  try {
    pids = NodeFS.readdirSync(folder);
  } catch {
    return new Set();
  }
  return new Set(
    pids.flatMap((pid) => {
      const key = textOf(`${folder}/${pid}`) ?? "";
      // A computer that lost its network leaves a connection that stands on for minutes.
      if (NodeFS.existsSync(`/proc/${pid}`) || stands.has(key)) return [key];
      NodeFS.rmSync(`${folder}/${pid}`, { force: true });
      return [];
    }),
  );
};
export const claimConnection = (paths: ComputerPaths, key: string): void => {
  const folder = `${memory(paths)}/claims`;
  NodeFS.mkdirSync(folder, { recursive: true, mode: 0o700 });
  NodeFS.writeFileSync(`${folder}/${String(process.pid)}`, key);
};

/** Who closed a computer's link, for as long as it stays closed. */
export const closedBy = (
  paths: ComputerPaths,
  id: string,
): { readonly at: number; readonly way: string } | undefined => {
  try {
    const { at, way } = JSON.parse(NodeFS.readFileSync(paths.closed(id), "utf8")) as Entry;
    return { at, way };
  } catch {
    return undefined;
  }
};
