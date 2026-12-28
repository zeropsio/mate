// @effect-diagnostics nodeBuiltinImport:off globalFetch:off globalDate:off globalTimers:off
/**
 * The connector's own way into its project's private network: a small program beside it
 * (`apps/computer-tunnel`), which ssh runs as its `ProxyCommand`, and in `way/` this computer's key for
 * this one project and what Zerops says to it. Nothing on the computer's own network changes, and two
 * projects never share a table of addresses, since each has a program and a folder of its own.
 *
 * The key is made here and its private half never leaves the folder. The Mate brings the rest of the way
 * once the person let the key in (`computer/entry.ts`). There is one key for as long as the connector is here.
 *
 * @module computer/host/way
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import * as NodeZlib from "node:zlib";

import type { ZeropsComputerSystem } from "@t3tools/contracts";
import { computerKeyWord, isComputerKey } from "@t3tools/shared/computerKey";

import type { Answer, Way } from "../entry.ts";
import { APP_NAME } from "./macApp.ts";
import { RELEASE } from "./release.ts";
import { addressOf, digestOf, getWhole, releasesOf } from "./update.ts";

/** This computer's tunnel: what it is made for, the digest this program goes by, and their common release. */
export interface Tunnel {
  readonly target: string;
  readonly digest: string;
  readonly version: string;
}

const OS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: "darwin",
  linux: "linux",
  win32: "windows",
};
const ARCH: Partial<Record<NodeJS.Architecture, string>> = { arm64: "arm64", x64: "amd64" };

export const ownTunnel = (): Tunnel | undefined => {
  const target = `${OS[NodeProcess.platform]}-${ARCH[NodeProcess.arch]}`;
  const digest = RELEASE?.tunnels[target];
  return RELEASE === undefined || digest === undefined
    ? undefined
    : { target, digest, version: RELEASE.version };
};

/** Where it is among the releases, packed, beside the very program that names it. */
export const tunnelPath = ({ target, version }: Tunnel): string =>
  `/download/v${version}/mate-tunnel-${target}.gz`;

const START_MS = 20_000;
/** The tunnel's own waits end before this. */
const REACH_MS = 30_000;
const POST_MS = 15_000;

/** Why this computer has no way of its own: a sentence for its person. */
export interface NoWay {
  readonly words: string;
}

export const wayFolder = (root: string) => NodePath.join(root, "way");
const wayFile = (root: string) => NodePath.join(wayFolder(root), "way.json");
export const hasWay = (root: string): boolean => NodeFS.existsSync(wayFile(root));
/** A way that is only tried yet: nothing dials by it but the try (`mate-tunnel try`). */
const nextFile = (root: string) => NodePath.join(wayFolder(root), "next.json");
const tunnelsFolder = (root: string) => NodePath.join(root, "tunnel");
const nameOf = ({ digest, target }: Tunnel) =>
  NodePath.join(
    "tunnel",
    digest.slice(0, 16),
    `mate-tunnel${target.startsWith("windows") ? ".exe" : ""}`,
  );

const NOT_BROUGHT: NoWay = {
  words:
    "A part of the Zerops Mate Connector could not be downloaded from get.zerops.io. Nothing changed. Paste the line again in a few minutes.",
};

/** What Windows says to a program nobody signed: Smart App Control refuses it, and only its person can turn that off. */
const smartAppControl = (): boolean => {
  const said = NodeChildProcess.spawnSync(
    "reg",
    [
      "query",
      "HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy",
      "/v",
      "VerifiedAndReputablePolicyState",
    ],
    { encoding: "utf8", timeout: 5_000, windowsHide: true },
  );
  return /REG_DWORD\s+0x1\b/.test(said.stdout ?? "");
};

/** The end of the line where the computer does not let the tunnel start. */
export const notStarted = (
  system: ZeropsComputerSystem,
  file: string,
  smart: () => boolean = smartAppControl,
): NoWay => {
  if (system !== "windows") {
    return {
      words: `This computer does not let a part of the Zerops Mate Connector start: ${file}\nAllow it there, then paste the line again.`,
    };
  }
  return {
    words: smart()
      ? "Windows does not let the Zerops Mate Connector start on this PC: Smart App Control is on, and it only lets in programs Microsoft knows. This PC can be connected only with it off. That is in Windows Security, under App & browser control. Windows may not let you turn it on again later, so decide first whether you want that. Then paste the line again."
      : `Windows or this PC's antivirus does not let a part of the Zerops Mate Connector start: ${file}\nAllow it there, then paste the line again.`,
  };
};

export interface WayOptions {
  readonly root: string;
  readonly system: ZeropsComputerSystem;
  readonly from: string | undefined;
  readonly tunnel?: Tunnel | undefined;
}

export const makeWay = ({ root, system, from, tunnel = ownTunnel() }: WayOptions) => {
  const file = tunnel === undefined ? "" : NodePath.join(root, nameOf(tunnel));
  let key: string | undefined;

  const whole = () => {
    try {
      return digestOf(NodeFS.readFileSync(file)) === tunnel?.digest;
    } catch {
      return false;
    }
  };
  const bring = async (): Promise<boolean> => {
    if (tunnel === undefined) return false;
    if (whole()) return true;
    try {
      const packed = await getWhole(`${releasesOf(from)}${tunnelPath(tunnel)}`);
      const bytes = packed && NodeZlib.gunzipSync(packed);
      if (bytes === undefined || digestOf(bytes) !== tunnel.digest) return false;
      NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true, mode: 0o700 });
      const next = `${file}.${NodeProcess.pid}`;
      NodeFS.writeFileSync(next, bytes, { mode: 0o700 });
      NodeFS.renameSync(next, file);
      return true;
    } catch {
      return false;
    }
  };

  /** The tunnel is here and starts, and this computer has a key: its public half. */
  const ready = async (): Promise<string | NoWay> => {
    if (!(await bring())) return NOT_BROUGHT;
    const said = NodeChildProcess.spawnSync(file, ["key", wayFolder(root)], {
      encoding: "utf8",
      timeout: START_MS,
      windowsHide: true,
    });
    const public_ = said.stdout?.trim() ?? "";
    if (said.status !== 0 || !isComputerKey(public_)) return notStarted(system, file);
    key = public_;
    return public_;
  };

  const known = (): boolean => hasWay(root);
  const write = (way: Way, mate: string | undefined) => {
    // The line and the program that runs may both write it.
    const next = `${wayFile(root)}.${NodeProcess.pid}`;
    NodeFS.writeFileSync(next, JSON.stringify({ ...way, mate }), { mode: 0o600 });
    NodeFS.renameSync(next, wayFile(root));
  };

  /** Whether the Mate's ssh answers by the way that is tried. */
  const reaches = (host: string) =>
    new Promise<boolean>((resolve) => {
      const child = NodeChildProcess.spawn(file, ["try", wayFolder(root), host, "22"], {
        stdio: ["pipe", "pipe", "ignore"],
        windowsHide: true,
      });
      let said = "";
      const end = (answers: boolean) => {
        clearTimeout(late);
        child.kill("SIGKILL");
        resolve(answers);
      };
      const late = setTimeout(() => end(false), REACH_MS);
      child.on("error", () => end(false));
      child.stdin.on("error", () => {});
      child.stdout.on("data", (bytes: Buffer) => {
        said += bytes.toString("latin1");
        if (said.length >= 4) end(said.startsWith("SSH-"));
      });
      child.on("close", () => end(false));
    });

  return {
    ready,
    known,
    /** The Mate's public address, asked when the project's network no longer lets this computer in. */
    mate: (): string | undefined => {
      try {
        const { mate } = JSON.parse(NodeFS.readFileSync(wayFile(root), "utf8"));
        return mateAddress(mate);
      } catch {
        return undefined;
      }
    },
    /**
     * Whether the way may be taken: in place of the VPN a computer was connected by (`over`: its Mate's
     * host there) only one that reaches the Mate. Nothing dials by it for that.
     */
    tries: async (way: Way, over: string | undefined): Promise<boolean> => {
      if (over === undefined || known()) return true;
      NodeFS.writeFileSync(nextFile(root), JSON.stringify(way), { mode: 0o600 });
      const reached = await reaches(over);
      NodeFS.rmSync(nextFile(root), { force: true });
      // Another taker of the same way may have been faster.
      return reached || known();
    },
    /** Takes the way, whoever brings it. */
    take: write,
    /** What the Mate is told of it. */
    entry: () =>
      key === undefined ? undefined : known() ? { key } : { key, waiting: true as const },
    key: () => key,
    /**
     * What ssh runs in place of dialing itself, once there is a way. Named from the folder ssh starts in,
     * the one that holds every project's: a person's own folder may have a space or a sign a shell reads.
     */
    proxy: (): string | undefined => {
      if (tunnel === undefined || !known()) return undefined;
      const project = `.${NodePath.sep}${NodePath.basename(root)}${NodePath.sep}`;
      return `${project}${nameOf(tunnel)} dial ${project}way %h %p`;
    },
    /** Versions before this one; one that still runs on Windows stays until the next start. */
    tidy: () => {
      let names: ReadonlyArray<string> = [];
      try {
        names = NodeFS.readdirSync(tunnelsFolder(root));
      } catch {
        return;
      }
      for (const name of names) {
        if (tunnel !== undefined && name === tunnel.digest.slice(0, 16)) continue;
        try {
          NodeFS.rmSync(NodePath.join(tunnelsFolder(root), name), { recursive: true, force: true });
        } catch {
          // It runs.
        }
      }
    },
    forget: () => {
      key = undefined;
      NodeFS.rmSync(wayFolder(root), { recursive: true, force: true, maxRetries: 3 });
    },
  };
};
export type OwnWay = ReturnType<typeof makeWay>;

/** The Mate's public address from the line or from the Mate itself: only a try on this computer goes without TLS. */
export const mateAddress = (said: string | undefined): string | undefined => {
  try {
    const url = new URL(said ?? "");
    if (url.search !== "" || url.hash !== "" || url.username !== "") return undefined;
    if (addressOf(url.origin) === undefined) return undefined;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return undefined;
  }
};

/** Who asks, and with which line's word. */
export interface AskedAs {
  readonly key: string;
  readonly name: string;
  readonly system: ZeropsComputerSystem;
  readonly word?: string | undefined;
}

/** One question to the Mate; `old` where it does not know the question, nothing where it does not answer. */
export const askOnce = async (
  mate: string,
  asked: AskedAs,
): Promise<Answer | "old" | undefined> => {
  try {
    const answer = await fetch(`${mate}/computer/ask`, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(asked),
      signal: AbortSignal.timeout(POST_MS),
    });
    if (answer.status === 404 || answer.status === 405) return "old";
    if (!answer.ok) return undefined;
    const said = (await answer.json()) as Answer;
    return typeof said?.answer === "string" ? said : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The words of a tunnel that heard nothing back, for the person: a network that takes web pages and not UDP
 * is the likely one, since a Mate that forgot this computer says so from outside. Any other end has no
 * sentence of its own.
 */
export const heldBack = (
  said: string,
): { readonly long: string; readonly short: string } | undefined => {
  const endpoint = /no answer over UDP from (\S+)/.exec(said)?.[1];
  if (endpoint === undefined) return undefined;
  return {
    long: `This network doesn't let the ${APP_NAME} out: it needs UDP to ${endpoint}, and web pages alone are not enough. Try another network, such as a phone's hotspot, or ask whoever runs this one to allow it. The connector keeps trying and connects by itself.`,
    short: "Not connected: this network doesn't let the connector out. It keeps trying.",
  };
};

/** On the computer's own sign where Zerops no longer lets its key in: no wait brings that back. */
export const LET_IN_AGAIN =
  "Not connected. Connect this computer again from Your computers in Mate.";

const ASK_EVERY_MS = 2_500;
/** A few in a row, so that one slow answer says nothing. */
const SILENT_TIMES = 4;
/** A Mate that is being updated answers with none of its own for a moment. */
const OLD_TIMES = 4;

export const askWords = (key: string): string =>
  `\nIn Mate, under Your computers, this computer now asks to be connected. It shows this code:\n\n    ${computerKeyWord(key)}\n\nIf Mate shows the same one, press “Same code, connect” there. Leave this window open.`;

export type LetIn = Way | NoWay;

const TURNED_AWAY: NoWay = {
  words: "In Mate this computer was turned away, so nothing changed here.",
};

/** Asks until the person let this computer in, turned it away, or the line is no longer good. */
export const waitForWay = async (input: {
  readonly asked: AskedAs;
  readonly ask: (asked: AskedAs) => Promise<Answer | "old" | undefined>;
  readonly say: (words: string) => void;
  readonly wait?: (ms: number) => Promise<unknown>;
}): Promise<LetIn> => {
  const { asked, ask, say } = input;
  const wait = input.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let silent = 0;
  let old = 0;
  let told = false;
  while (true) {
    const said = await ask(asked);
    if (said === undefined) {
      silent += 1;
      if (silent === SILENT_TIMES) say("\nYour Mate does not answer right now. Still trying.");
    } else if (said === "old") {
      old += 1;
      if (old === OLD_TIMES) {
        return {
          words:
            "Your Mate is too old for this. Update it in Mate, then copy the line again from Your computers. Nothing changed.",
        };
      }
    } else {
      silent = 0;
      old = 0;
      switch (said.answer) {
        case "way":
          return said.way;
        case "forgotten":
        case "refused":
          return TURNED_AWAY;
        case "used":
          return {
            words:
              "Another computer already used this line. Copy a new one from Your computers in Mate. Nothing changed.",
          };
        case "unknown":
          return {
            words:
              "This line is too old. Copy a new one from Your computers in Mate. Nothing changed.",
          };
        case "waits":
          if (!told) say(askWords(asked.key));
          told = true;
      }
    }
    await wait(ASK_EVERY_MS);
  }
};

/** Whether one let in still is, asked right after its person's Return: they may have taken it back since. */
export const stillLetIn = async (
  ask: () => Promise<Answer | "old" | undefined>,
  wait: (ms: number) => Promise<unknown> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<LetIn> => {
  for (let times = 0; times < SILENT_TIMES; times += 1) {
    if (times > 0) await wait(ASK_EVERY_MS);
    const said = await ask();
    if (said === undefined || said === "old" || said.answer === "waits") continue;
    return said.answer === "way" ? said.way : TURNED_AWAY;
  }
  return {
    words:
      "Your Mate did not say that this computer is still let in, so nothing changed here. Paste the line again.",
  };
};
