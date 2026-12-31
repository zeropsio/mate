// @effect-diagnostics nodeBuiltinImport:off globalTimers:off globalDate:off globalFetch:off -- the real program runs.
// The packed program itself, linked to a Mate's end of it on this machine, so it is the suite's.
import * as NodeCrypto from "node:crypto";
import * as NodeReadline from "node:readline";
import { computerDoorYesText } from "@t3tools/shared/computerDoor";
import type { DoorHere } from "../wire.ts";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeModule from "node:module";
import * as NodeNet from "node:net";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeZlib from "node:zlib";

import { afterEach, beforeAll, expect, it, vi } from "@effect/vitest";
import type { ZeropsComputerLevel } from "@t3tools/contracts";
import * as NodePty from "node-pty";
import { build } from "vite-plus";

import { buildComputerProgram } from "../../../../../../scripts/lib/computer-program.ts";
import {
  ask,
  askJson,
  filesOnly,
  lendLess,
  openLink,
  readAll,
  type Session,
  updateWaits,
} from "../client.ts";
import { readComputerRecords } from "../attach.ts";
import { computerPaths } from "../record.ts";
import {
  END,
  FILES_ONLY_WORDS,
  headLine,
  type HostState,
  makePieceReader,
  MORE_THERE_WORDS,
  OUT,
  OVER_WORDS,
  parseEnd,
  STOPPED_WORDS,
  UNNOTED_WORDS,
} from "../wire.ts";
import { type Allowed, allowedIn, GOES_BY_IT, loanIn, save } from "./allowed.ts";
import { type Loan, LOAN_MOST_MS } from "./loan.ts";
import { takeLine } from "./line.ts";
import { LEFT_FOR_GOOD } from "./service.ts";
import { readSettings, writeSettings } from "./settings.ts";
import { partsIn, press } from "./sign.ts";
import { stoppedIn } from "./stop.ts";
import { digestOf } from "./update.ts";

const repository = NodeURL.fileURLToPath(new URL("../../../../../../", import.meta.url));
let program = "";
beforeAll(async () => {
  program = await buildComputerProgram(build, repository);
});

const ends: Array<() => void> = [];
afterEach(() => {
  for (const end of ends.splice(0).reverse()) end();
});

const ID = "0123456789abcdef";
/** The Mate's end, as its `computer attach` runs it. */
const MATE_END = (base: string) => `
  import { attach, linkOut } from ${JSON.stringify(new URL("../attach.ts", import.meta.url).href)};
  import { computerPaths } from ${JSON.stringify(new URL("../record.ts", import.meta.url).href)};
  import { decodeHello } from ${JSON.stringify(new URL("../wire.ts", import.meta.url).href)};
  const hello = decodeHello(process.argv.at(-1));
  process.exit(await attach(hello, computerPaths(${JSON.stringify(base)}), () => undefined, process.stdin, linkOut(), async () => ({ cgroup: "0::/system.slice/zerops@mate.service", server: true }), ${JSON.stringify(NodePath.join(base, "watch"))}));
`;

/**
 * A computer of its own: a home nobody uses, the program there, and a Mate it reaches. `bySsh` it dials as
 * at a person's, and what it asked of ssh is in `dialed`.
 */
const computer = (
  level: ZeropsComputerLevel,
  from = "http://127.0.0.1:9",
  {
    bySsh = false,
    starts = program,
    brings,
  }: { bySsh?: boolean; starts?: string; brings?: string } = {},
) => {
  // Short: a socket's path has about a hundred characters.
  const base = NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join("/tmp", "yc-")));
  const home = NodePath.join(base, "home");
  const root = NodePath.join(home, ".zerops-mate/computer/P1");
  const file = NodePath.join(root, "program.mjs");
  const workspace = NodePath.join(home, "ZeropsMate/P1");
  NodeFS.mkdirSync(root, { recursive: true });
  NodeFS.mkdirSync(workspace, { recursive: true });
  NodeFS.writeFileSync(file, starts);
  const bin = NodePath.join(base, "bin");
  const asked = NodePath.join(base, "asked");
  if (bySsh) {
    NodeFS.mkdirSync(bin);
    // The machine's own lists of what starts are nobody's here.
    for (const lists of ["launchctl", "systemctl"]) {
      NodeFS.writeFileSync(NodePath.join(bin, lists), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    }
    NodeFS.writeFileSync(NodePath.join(bin, "mate.mjs"), MATE_END(base));
    const ssh = `#!/bin/sh\nprintf '%s\\n' "$@" >> '${asked}'\nexec '${process.execPath}' '${bin}/mate.mjs' "$@"\n`;
    NodeFS.writeFileSync(NodePath.join(bin, "ssh"), ssh, { mode: 0o755 });
    // Another project's program has the sign, so none comes up where the suite runs.
    const other = NodePath.join(NodePath.dirname(root), "P2");
    NodeFS.mkdirSync(other);
    NodeFS.writeFileSync(NodePath.join(other, "settings.json"), "{}");
    for (const held of [NodePath.join(other, "run.pid"), NodePath.join(other, "../sign.lock")]) {
      NodeFS.writeFileSync(held, `${process.pid} ${Date.now()}`);
    }
  }
  writeSettings(root, {
    project: "P1",
    host: "zcp.zerops",
    who: "Juno (project juno-shop)",
    id: ID,
    claim: true,
    workspace,
    path: process.env["PATH"] ?? "",
    from,
    ...(level === "before" ? {} : { levels: true }),
    ...(bySsh ? {} : { through: [process.execPath, "--input-type=module", "-e", MATE_END(base)] }),
  });
  // Its person's yes from before anyone was asked for how long.
  if (level === "programs") {
    NodeFS.writeFileSync(NodePath.join(root, "programs-allowed"), '{"by":"eva","at":1}');
  }
  let child: NodeChildProcess.ChildProcess | undefined;
  const socket = computerPaths(base).socket(ID);
  const start = () => {
    child = NodeChildProcess.spawn(process.execPath, [file, "run", root], {
      env: { ...process.env, HOME: home, PATH: `${bin}:${process.env["PATH"] ?? ""}` },
      stdio: "ignore",
    });
    // As what starts it notes it, so that a line knows it runs.
    NodeFS.writeFileSync(
      NodePath.join(root, "run.pid"),
      `${child.pid} ${Date.now()} ${GOES_BY_IT}`,
    );
    return new Promise<number | null>((resolve) => child?.on("exit", resolve));
  };
  const stop = async () => {
    if (child?.exitCode !== null || child.signalCode !== null) return;
    const gone = new Promise((resolve) => child?.on("exit", resolve));
    child?.kill();
    await gone;
    NodeFS.rmSync(socket, { force: true });
  };
  ends.push(() => {
    child?.kill("SIGKILL");
    NodeFS.rmSync(base, { recursive: true, force: true, maxRetries: 5 });
  });
  const link = async (): Promise<Session> => {
    for (const since = Date.now(); Date.now() - since < 20_000;) {
      const session = NodeFS.existsSync(socket) ? await openLink(socket) : undefined;
      if (session !== undefined) {
        ends.push(() => session.destroy());
        return session;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("The program did not reach its Mate");
  };
  /** Each link's words to ssh, without the program's own word at their end. */
  const dialed = () =>
    NodeFS.readFileSync(asked, "utf8")
      .split(/^-F$/mu)
      .slice(1)
      .map((words) => words.trim().split("\n").slice(0, -1));
  /** A line pasted in this computer's terminal, which brings the program it runs: what it said and how it ended. */
  const pastes = async (...words: ReadonlyArray<string>) => {
    const brought = NodePath.join(base, "line.mjs");
    NodeFS.writeFileSync(brought, brings ?? starts);
    const line = NodeChildProcess.spawn(
      process.execPath,
      [brought, "connect", "P1", "zcp", ...words],
      {
        env: { ...process.env, HOME: home, PATH: `${bin}:${process.env["PATH"] ?? ""}` },
        stdio: ["ignore", "pipe", "pipe"],
        // Nobody sits at a terminal it could ask at, wherever the suite runs.
        detached: true,
      },
    );
    let said = "";
    for (const from of [line.stdout, line.stderr]) {
      from.on("data", (bytes: Buffer) => (said += bytes.toString()));
    }
    const code = await new Promise((resolve) => line.on("close", resolve));
    return { code, said };
  };
  /** The same line where a person sits at the terminal. */
  const opens = async (...words: ReadonlyArray<string>) => {
    // It comes without the right to run; the server gives it that too (`NodePtyAdapter.ts`).
    const built = NodePath.join(
      NodePath.dirname(NodeModule.createRequire(import.meta.url).resolve("node-pty/package.json")),
      "prebuilds",
    );
    for (const system of NodeFS.readdirSync(built)) {
      const helper = NodePath.join(built, system, "spawn-helper");
      if (NodeFS.existsSync(helper)) NodeFS.chmodSync(helper, 0o755);
    }
    const brought = NodePath.join(base, "line.mjs");
    NodeFS.writeFileSync(brought, brings ?? starts);
    const terminal = NodePty.spawn(process.execPath, [brought, "connect", "P1", "zcp", ...words], {
      cols: 400,
      env: { ...process.env, HOME: home, PATH: `${bin}:${process.env["PATH"] ?? ""}` },
    });
    let said = "";
    terminal.onData((words) => (said += words));
    const ended = new Promise<{ code: number; said: string }>((resolve) =>
      terminal.onExit(({ exitCode }) => resolve({ code: exitCode, said })),
    );
    ends.push(() => terminal.kill("SIGKILL"));
    const shows = async (text: string, times = 1) => {
      for (let tries = 0; tries < 200; tries += 1) {
        if (said.split(text).length > times) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`The terminal never said: ${text}. It said: ${said}`);
    };
    return {
      shows,
      presses: () => terminal.write("\r"),
      types: (words: string) => terminal.write(`${words}\r`),
      closes: () => terminal.kill("SIGKILL"),
      ended,
    };
  };
  return { home, root, bin, file, workspace, socket, start, stop, link, dialed, pastes, opens };
};
const stateOf = (session: Session) => askJson<HostState>(session, "GET", "/state");
const runs = (session: Session, line: string) =>
  askJson<{ id: string }>(session, "POST", "/runs", { line });
const output = async (session: Session, id: string) => {
  const pieces = makePieceReader().push(await readAll(await ask(session, "GET", `/runs/${id}`)));
  const said = pieces.filter(({ kind }) => kind === OUT).map(({ bytes }) => bytes.toString());
  return {
    said: said.join("").trim(),
    end: parseEnd(pieces.find(({ kind }) => kind === END)!.bytes),
  };
};
/** How it was refused, or that it was not. */
const refusal = (asked: Promise<unknown>): Promise<unknown> =>
  asked.then(
    () => "It was not refused.",
    ({ status, message }: { status: number; message: string }) => ({ status, message }),
  );
/** The hand in the Mate's folder starts a moment after the link. */
const listed = async (session: Session): Promise<string> => {
  for (let tries = 0; ; tries += 1) {
    try {
      return (await readAll(await ask(session, "GET", "/list"))).toString();
    } catch (error) {
      if (tries > 100) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
};

// witness: apps/server/src/zerops/computer/host/main.ts | const may = () => goesOn() && level() !== "files"; → const may = () => goesOn();
it("YC-FILESONLY: A computer whose person allowed only files runs, opens and presses nothing, whatever its Mate asks; breaks: the Mate runs a command on a computer it may only exchange files with", async () => {
  const mac = computer("files");
  void mac.start();
  const session = await mac.link();
  const sign = NodePath.join(mac.home, "ran");
  const refused = { status: 409, message: FILES_ONLY_WORDS };
  expect(await refusal(runs(session, `touch ${sign}`))).toMatchObject(refused);
  expect(await refusal(askJson(session, "POST", "/open", { app: "TextEdit" }))).toMatchObject(
    refused,
  );
  expect(await refusal(askJson(session, "POST", "/device", { words: ["list"] }))).toMatchObject(
    refused,
  );
  expect(await refusal(ask(session, "GET", "/window?own"))).toMatchObject(refused);
  expect(await askJson(session, "POST", "/press", {})).toEqual({ refused: FILES_ONLY_WORDS });
  expect(await refusal(askJson(session, "POST", "/apps", { on: true }))).toMatchObject({
    status: 409,
    message: MORE_THERE_WORDS,
  });
  const { computer: seen } = await stateOf(session);
  expect([seen.level, seen.apps === "on", NodeFS.existsSync(sign)]).toEqual([
    "files",
    false,
    false,
  ]);
  NodeFS.writeFileSync(NodePath.join(mac.workspace, "photo.txt"), "hi");
  expect(await listed(session)).toContain("photo.txt");
});

// witness: apps/server/src/zerops/computer/host/main.ts | if (level() !== "before" || RELEASE !== undefined) { → if (level() === "files") {
it.each(["files", "programs"] as const)(
  "YC-NOTFROMMATE: With %s allowed, a program its Mate hands over is never written, and an older Mate still gets its link; breaks: a Mate replaces the program that holds it to what the person allowed",
  async (level) => {
    const mac = computer(level);
    void mac.start();
    const session = await mac.link();
    const theirs = Buffer.from("process.exit(0)");
    await ask(session, "PUT", "/program", (asked) => asked.end(theirs));
    expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(program);
    // An older Mate waits until the computer names this very one.
    expect((await stateOf(session)).program).toBe(digestOf(theirs));
  },
);

// witness: apps/server/src/zerops/computer/host/main.ts | const may = () => goesOn() && level() !== "files"; → const was = level(); const may = () => goesOn() && was !== "files";
it("YC-LESSEARLY: What was asked for while programs were allowed never starts once the person took them back; breaks: a slow link brings a command to a computer that no longer allows any", async () => {
  const mac = computer("programs");
  void mac.start();
  const session = await mac.link();
  const sign = NodePath.join(mac.home, "ran");
  let send = () => {};
  const asked = refusal(
    ask(session, "POST", "/runs", (stream) => {
      stream.write("{");
      send = () => stream.end(`"line":${JSON.stringify(`touch ${sign}`)}}`);
    }),
  );
  // Its first word is there before the person's no, on the one link that keeps their order.
  await stateOf(session);
  expect(await filesOnly(mac.socket)).toEqual({ left: 0, kept: true });
  send();
  expect(await asked).toMatchObject({ status: 409, message: FILES_ONLY_WORDS });
  expect(NodeFS.existsSync(sign)).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/main.ts | const left = await runs.stopEach(FILES_ONLY_WORDS); → const left = runs.running().length;
it("YC-LESS: Taking the programs back ends what runs, refuses the rest and holds over a restart, and letting the Mate go on after a Stop gives nothing back; breaks: a Mate's program goes on after the person took that back", async () => {
  const mac = computer("programs");
  void mac.start();
  const session = await mac.link();
  const home = await output(session, (await runs(session, 'echo "$HOME"')).id);
  expect(home).toEqual({ said: mac.home, end: { code: 0 } });
  const { id } = await runs(session, "sleep 60");
  expect((await stateOf(session)).computer).toMatchObject({
    level: "programs",
    allowed: { by: "eva", at: 1 },
    confined: false,
  });
  expect(await filesOnly(mac.socket)).toEqual({ left: 0, kept: true });
  expect((await output(session, id)).end.code).not.toBe(0);
  await askJson(session, "POST", "/stop", {});
  const { computer: stopped } = await stateOf(session);
  await askJson(session, "POST", "/go-on", { stopped: stopped.stopped });
  expect(await refusal(runs(session, "true"))).toMatchObject({ message: FILES_ONLY_WORDS });
  await mac.stop();
  void mac.start();
  const again = await mac.link();
  expect((await stateOf(again)).computer).toMatchObject({ level: "files", ran: true });
  expect(await refusal(runs(again, "true"))).toMatchObject({ message: FILES_ONLY_WORDS });
});

// witness: apps/server/src/zerops/computer/host/main.ts | if (level() !== "before" || RELEASE !== undefined) { → if (level.now() !== undefined) {
it("YC-ASBEFORE: A computer connected before levels works as it did and takes its Mate's program; breaks: an update takes a person's programs from their Mate, or leaves the old connector there for good", async () => {
  const mac = computer("before");
  const ended = mac.start();
  const session = await mac.link();
  expect((await stateOf(session)).computer.level).toBe("before");
  const home = await output(session, (await runs(session, 'echo "$HOME"')).id);
  expect(home.said).toBe(NodePath.join(NodeFS.realpathSync(mac.workspace), ".home"));
  const next = `${program}\n// next`;
  await ask(session, "PUT", "/program", (asked) => asked.end(next)).catch(() => {});
  const late = new Promise((resolve) => setTimeout(() => resolve("It goes on as it was."), 10_000));
  expect(await Promise.race([ended, late])).toBe(0);
  expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(next);
});

// witness: apps/server/src/zerops/computer/host/main.ts | if (level() !== "before" || RELEASE !== undefined) { → if (level.now() !== "before") {
it("YC-FROMMATEONCE: A computer connected before levels gets one program from its Mate, which brings the published one, and that one takes none from a Mate again; breaks: the Mate and the published connector replace each other for ever", async () => {
  const published = await buildComputerProgram(build, repository, {
    version: "1.0.1",
    tunnels: {},
  });
  const mac = computer("before", await address(published));
  aged(mac.file);
  expect(await mac.start()).toBe(0);
  expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(published);
  void mac.start();
  const session = await mac.link();
  expect((await stateOf(session)).release).toBe("1.0.1");
  await ask(session, "PUT", "/program", (asked) => asked.end(program));
  await stateOf(session);
  expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(published);
  expect(
    updateWaits(
      { ...(await stateOf(session)), runs: [{ id: "a", label: "a", startedAt: 1 }] },
      "other",
    ),
  ).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/way.ts | if (tunnel === undefined || !known()) return undefined; → if (tunnel === undefined) return undefined;
it.each(["before", "files", "programs"] as const)(
  "YC-STAYSBYVPN: A computer connected by its VPN with %s takes the release that has a way of its own, dials as before, keeps what its person allowed, and only then asks to be let in; breaks: an update cuts off every computer connected before it",
  async (level) => {
    const published = await withTunnel();
    const mac = computer(level, await address(published, TUNNEL), {
      bySsh: true,
      brings: published,
    });
    void mac.start();
    const runsHere = async (session: Session) =>
      level === "files"
        ? refusal(runs(session, "echo here"))
        : (await output(session, (await runs(session, "echo here")).id)).said;
    const before = await mac.link();
    const ran = await runsHere(before);
    await mac.stop();
    aged(mac.file);
    expect(await mac.start()).toBe(0);
    expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(published);
    NodeFS.rmSync(mac.socket, { force: true });
    void mac.start();
    const session = await mac.link();
    let state = await stateOf(session);
    for (let tries = 0; tries < 100 && state.entry === undefined; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      state = await stateOf(session);
    }
    const key = state.entry?.key ?? "";
    expect(state).toMatchObject({ release: "1.0.1", entry: { key, waiting: true } });
    expect(state.computer.level).toBe(level);
    expect(await runsHere(session)).toEqual(ran);
    // The link after it was asked to be let in, too.
    await mac.stop();
    void mac.start();
    await mac.link();
    const dialed = mac.dialed();
    expect(dialed.length).toBeGreaterThanOrEqual(3);
    for (const words of dialed) expect(words).toEqual(dialed[0]);
    expect(dialed[0]?.join()).not.toContain("ProxyCommand");
    expect(NodeFS.existsSync(NodePath.join(mac.root, "way/way.json"))).toBe(false);
    expect(
      await askJson(await mac.link(), "PUT", "/way", { way: { peer: { publicKey: key } } }),
    ).toEqual({});
    expect(NodeFS.existsSync(NodePath.join(mac.root, "way/way.json"))).toBe(true);
  },
);

/** A tunnel that makes one key, and takes only a way of that key; nothing reaches the Mate while `cut` is there. */
const TUNNEL = `#!/bin/sh
case "$1" in
  key) mkdir -p "$2"; [ -e "$2/key" ] || head -c 32 /dev/urandom | base64 > "$2/key"; cat "$2/key" ;;
  try) [ ! -e "$2/../cut" ] && grep -qF "$(cat "$2/key")" "$2/next.json" && printf 'SSH-2.0-test' && sleep 5 ;;
esac
`;
const withTunnel = () => {
  const digest = digestOf(Buffer.from(TUNNEL));
  const targets = ["darwin-arm64", "darwin-amd64", "linux-arm64", "linux-amd64"];
  return buildComputerProgram(build, repository, {
    version: "1.0.1",
    tunnels: Object.fromEntries(targets.map((target) => [target, digest])),
  });
};
/** A computer connected by its VPN whose program has a tunnel, and its Mate from outside, which answers `says`. */
const overVpn = async (from = (published: string) => published) => {
  const published = await withTunnel();
  const mac = computer("programs", await address(published, TUNNEL), {
    bySsh: true,
    starts: from(published),
    brings: published,
  });
  const ended = mac.start();
  const session = await mac.link();
  let state = await stateOf(session);
  for (let tries = 0; tries < 100 && state.entry === undefined; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    state = await stateOf(session);
  }
  const says = { now: { answer: "waits" } as unknown, times: 0 };
  const mate = await answering(() => {
    says.times += 1;
    return JSON.stringify(says.now);
  });
  const key = state.entry?.key;
  const way = { answer: "way", way: { peer: { publicKey: key } } };
  const kept = NodePath.join(mac.root, "way/way.json");
  return {
    mac,
    ended,
    session,
    says,
    way,
    kept,
    mate: `${mate}/mate`,
    code: `${mate}/mate/${"a".repeat(22)}`,
  };
};

/** Its Mate is out of its reach from now on, whatever runs there. */
const goesAway = async ({
  mac,
  session,
}: Pick<Awaited<ReturnType<typeof overVpn>>, "mac" | "session">) => {
  const link = NodePath.join(mac.root, "link.json");
  NodeFS.writeFileSync(NodePath.join(mac.bin, "ssh"), "#!/bin/sh\nexit 255\n", { mode: 0o755 });
  session.destroy();
  NodeChildProcess.spawnSync("sh", ["-c", `kill $(lsof -t '${mac.socket}')`]);
  for (let tries = 0; tries < 200; tries += 1) {
    if (JSON.parse(NodeFS.readFileSync(link, "utf8")).state !== "connected") return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("It never went away");
};

// witness: apps/server/src/zerops/computer/host/link.ts | session.once("ping", taken); → session.once("remoteSettings", taken);
it("YC-PAIRCUT: A computer whose first link is cut before its Mate kept it asks to be its computer again, until the Mate did; breaks: a network that drops in the second of pairing leaves a line pasted right and a computer that never connects", async () => {
  const mac = computer("programs");
  const base = NodePath.dirname(mac.home);
  const file = NodePath.join(mac.root, "settings.json");
  const settings = JSON.parse(NodeFS.readFileSync(file, "utf8"));
  /** The Mate's end that dies right after its first word, once. */
  const cut = `
    import * as NodeFS from "node:fs";
    import * as NodeHttp2 from "node:http2";
    import { linkOut as out } from ${JSON.stringify(new URL("../attach.ts", import.meta.url).href)};
    import { socketOf } from ${JSON.stringify(new URL("../wire.ts", import.meta.url).href)};
    const once = ${JSON.stringify(NodePath.join(base, "once"))};
    if (!NodeFS.existsSync(once)) {
      NodeFS.writeFileSync(once, "");
      const link = await socketOf(process.stdin, out());
      const session = NodeHttp2.connect("http://computer", { createConnection: () => link });
      await new Promise((resolve) => session.once("remoteSettings", resolve));
      await new Promise((resolve) => setTimeout(resolve, 200));
      process.exit(255);
    }
    ${MATE_END(base)}`;
  const through = [process.execPath, "--input-type=module", "-e", cut];
  NodeFS.writeFileSync(file, JSON.stringify({ ...settings, through }));
  void mac.start();
  const claims = () => JSON.parse(NodeFS.readFileSync(file, "utf8")).claim;
  const kept = () => readComputerRecords(computerPaths(base)).computers.map(({ id }) => id);
  for (let tries = 0; tries < 100 && (kept().length === 0 || claims()); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  // Kept, it asks no more: a computer taken away since does not come back by itself.
  expect([kept(), claims()]).toEqual([[ID], false]);
});

// witness: apps/server/src/zerops/computer/host/main.ts | line, known ? host : undefined); → line, undefined);
it("YC-LINECUT: A line on a computer that is away changes neither the level nor the connection where the new way does not reach the Mate; breaks: a network cut in the middle leaves a computer with less than it had, and no way back", async () => {
  const there = await overVpn();
  const { mac, says, way, kept, code } = there;
  await goesAway(there);
  NodeFS.writeFileSync(NodePath.join(mac.root, "cut"), "");
  says.now = way;
  const line = await mac.pastes("files", code);
  expect(line).toMatchObject({ code: 1, said: expect.stringContaining("so nothing changed") });
  expect(line.said).not.toContain("Press ");
  expect(NodeFS.existsSync(kept)).toBe(false);
  expect(allowedIn(mac.root).level).toBe("programs");
});

/** A line opened on such a computer while it is away, standing at its question; Return then writes and starts nothing here. */
/** A line at its question, which ends right after it saved the answer: nothing is started there. */
const atQuestion = async (there: Awaited<ReturnType<typeof overVpn>>, ...words: string[]) => {
  const link = NodePath.join(there.mac.root, "link.json");
  await there.mac.stop();
  NodeFS.rmSync(link, { recursive: true, force: true });
  there.says.now = there.way;
  const line = await there.mac.opens(...words, there.code);
  await line.shows("Press ");
  NodeFS.mkdirSync(link, { recursive: true });
  return line;
};
const saidIn = (root: string) =>
  NodeFS.existsSync(NodePath.join(root, "allowed.json")) ? allowedIn(root) : undefined;
const lend = (root: string, loan: Loan) => save(root, { ...allowedIn(root), loan });
/** Said while no program runs, as a line says it. */
const restarts = async (mac: ReturnType<typeof computer>, says: () => void) => {
  await mac.stop();
  NodeFS.rmSync(NodePath.join(mac.root, "link.json"), { force: true });
  says();
  void mac.start();
  const session = await mac.link();
  // A line goes by what the program wrote of its link, which is a moment later.
  await vi.waitFor(() => {
    const { state } = JSON.parse(NodeFS.readFileSync(NodePath.join(mac.root, "link.json"), "utf8"));
    expect(state).toBe("connected");
  }, 10_000);
  return session;
};
const always: Loan = { kind: "always", by: "eva", at: 5 };
const APPS: Allowed = { level: "programs", apps: true, yes: { by: "eva", at: 1 } };

// witness: apps/server/src/zerops/computer/host/main.ts | if (known && way?.tookOff !== true && now === undefined) return end(GONE_WORDS); →
it("YC-RETURNATONCE: A press before the question is no answer, Return writes all it said without asking the Mate, and after Forget it writes nothing; breaks: a slow Mate puts an earlier Return after a later one, or a computer the person took away comes in", async () => {
  const there = await overVpn();
  const { mac, says, way, kept, code } = there;
  await goesAway(there);
  const early = await mac.opens("files", "for=always", code);
  await early.shows("this window open");
  early.presses();
  says.now = way;
  await early.shows("Press ");
  const { times } = says;
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  expect([NodeFS.existsSync(kept), saidIn(mac.root)]).toEqual([false, undefined]);
  await mac.stop();
  const link = NodePath.join(mac.root, "link.json");
  NodeFS.rmSync(link, { recursive: true, force: true });
  NodeFS.mkdirSync(link);
  // Turned away meanwhile: the program learns that from its Mate.
  says.now = { answer: "refused" };
  early.presses();
  await early.ended;
  expect([says.times, NodeFS.existsSync(kept)]).toEqual([times, true]);
  expect(saidIn(mac.root)).toMatchObject({ level: "files", apps: false, loan: { kind: "always" } });
  NodeFS.rmSync(kept);
  const late = await atQuestion(there, "programs");
  NodeFS.rmSync(NodePath.join(mac.root, "settings.json"));
  late.presses();
  expect((await late.ended).said).toContain("was taken away meanwhile");
  expect([NodeFS.existsSync(kept), saidIn(mac.root)?.level]).toEqual([false, "files"]);
});

// witness: apps/server/src/zerops/computer/host/main.ts | chosen === undefined && lends === undefined && !anew → chosen === undefined && lends === undefined
it("YC-LASTRETURN: Of two lines at their questions the later one asks again before it holds, and one that names no choice leaves what its question said, whatever a line cut before the first start left; breaks: the Mate gets apps or programs from a line its person answered otherwise since", async () => {
  const there = await overVpn();
  const { mac } = there;
  await goesAway(there);
  for (const [first, second] of [
    ["files", "programs"],
    ["programs", "files"],
  ] as const) {
    lend(mac.root, always);
    const lines = { [first]: await atQuestion(there, first) };
    lines[second] = await atQuestion(there, second);
    lines[first]?.presses();
    await lines[first]?.ended;
    expect(saidIn(mac.root)).toMatchObject({ level: first });
    lines[second]?.presses();
    await lines[second]?.shows("This changed here meanwhile.");
    expect(saidIn(mac.root)).toMatchObject({ level: first });
    lines[second]?.presses();
    await lines[second]?.ended;
    expect(saidIn(mac.root)).toMatchObject({ level: second });
  }
  // One that names none asks again once the other said something else.
  save(mac.root, { ...APPS, loan: always });
  const again = await atQuestion(there);
  save(mac.root, { ...APPS, apps: false, loan: always });
  again.presses();
  await again.shows("Press ", 2);
  again.presses();
  await again.ended;
  expect(saidIn(mac.root)).toMatchObject({ level: "programs", apps: false, loan: always });
  expect(saidIn(mac.root)?.yes?.at).toBeGreaterThan(1);
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | "tunnel", "door.json", "stopped" → "tunnel", "stopped"
// witness: apps/server/src/zerops/computer/host/way.ts | if (said.asks === true) anew(); →
it("YC-ENDEDAWAY: A computer that is away and has to be let in again loses what an earlier Return allowed as soon as a new line on it hears so, says it, and keeps the key the line asks with; breaks: let in again by the same key, it gives the Mate its programs though its person's new line chose files and was closed unanswered", async () => {
  const there = await overVpn();
  const { mac, ended, says, way, kept, code } = there;
  await goesAway(there);
  NodeFS.writeFileSync(kept, JSON.stringify(way.way));
  save(mac.root, { ...APPS, loan: always });
  const record = NodePath.join(mac.root, "door.json");
  const before = NodeFS.readFileSync(record, "utf8");
  const all = NodeFS.readdirSync(mac.root);
  // It only waits for Zerops: nothing is taken.
  const line = await mac.opens("files", "for=always", code);
  await line.shows("this window open");
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  expect(NodeFS.readdirSync(mac.root)).toEqual(expect.arrayContaining(all));
  expect(allowedIn(mac.root).level).toBe("programs");
  says.now = { answer: "waits", asks: true };
  for (let tries = 0; tries < 100 && NodeFS.existsSync(kept); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect(NodeFS.readdirSync(mac.root).toSorted()).toEqual(["door.json", "tunnel", "way"]);
  expect(NodeFS.readFileSync(record, "utf8")).toBe(before);
  expect(NodeFS.readdirSync(NodePath.join(mac.root, "way"))).toEqual(["key"]);
  await ended;
  // It goes on as on a new computer.
  says.now = way;
  await line.shows("Press ");
  line.closes();
  NodeFS.writeFileSync(kept, JSON.stringify(way.way));
  says.now = { answer: "waits", asks: true };
  const next = await mac.opens("files", code);
  await next.shows("this window open");
  says.now = { answer: "refused" };
  expect((await next.ended).said).toContain("so it was taken off here");
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | if (!hasWay(root) || (programRuns(root) && linkOf(root)?.state === "connected")) return false; → if (!hasWay(root)) return false;
it("YC-ENDEDHERE: A computer connected meanwhile, or by another VPN, loses nothing to a line that has to be let in; breaks: a line pasted for something else cuts a Mate off its work", async () => {
  const there = await overVpn();
  const { mac, session, says, way, kept, code } = there;
  const { id } = await runs(session, "sleep 300");
  const file = NodePath.join(mac.root, "settings.json");
  const settings = JSON.parse(NodeFS.readFileSync(file, "utf8"));
  // Another address of the same Mate: the line asks though the computer is connected.
  NodeFS.writeFileSync(file, JSON.stringify({ ...settings, host: "other.zerops" }));
  says.now = { answer: "waits", asks: true };
  for (const own of [false, true]) {
    if (own) NodeFS.writeFileSync(kept, JSON.stringify(way.way));
    const line = await mac.opens("files", code);
    const { times } = says;
    await line.shows("this window open");
    while (says.times < times + 2) await new Promise((resolve) => setTimeout(resolve, 100));
    expect([NodeFS.existsSync(file), NodeFS.existsSync(kept)]).toEqual([true, own]);
    expect((await stateOf(session)).runs.map((one) => one.id)).toEqual([id]);
    line.closes();
  }
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | way === undefined && chosen === undefined && lends === undefined && hasPlace(root, host); → false;
it("YC-LINEHERE: On a computer that is connected a line waits for nobody: with nothing new chosen it leaves the Mate's work alone, and one that would end it asks first; breaks: an hour of work is lost to a line pasted for something else, or the terminal waits for a press the page does not show", async () => {
  const { mac, session, says, kept, code } = await overVpn();
  const { id } = await runs(session, "sleep 300");
  for (const words of [[code], ["programs", code]]) {
    expect(await mac.pastes(...words)).toMatchObject({
      code: 0,
      said: expect.stringContaining("Connected."),
    });
  }
  const less = await mac.pastes("files", "for=always", code);
  expect(less).toMatchObject({ code: 1, said: expect.stringContaining("runs here now ends.") });
  expect(less.said).toContain("will only exchange files");
  expect(less.said).toContain("Nothing changed");
  expect([says.times, NodeFS.existsSync(kept)]).toEqual([0, false]);
  const { computer: now, runs: left } = await stateOf(session);
  expect(now.level).toBe("programs");
  expect(left.map((one) => one.id)).toEqual([id]);
});

// witness: apps/server/src/zerops/computer/host/main.ts | way === undefined && chosen === undefined && lends === undefined && hasPlace(root, host); → chosen === undefined && lends === undefined && hasPlace(root, host);
it("YC-AWAYENDS: A line that connects a computer again says whose it is and that what its Mate runs there ends; breaks: the old program is left at its work and never finds the way, or an hour of work ends without a word", async () => {
  const there = await overVpn();
  const { mac, session, says, way, kept, code } = there;
  says.now = way;
  await runs(session, "sleep 300");
  await goesAway(there);
  const line = await mac.pastes(code);
  expect(line).toMatchObject({ code: 1, said: expect.stringContaining("runs here now ends.") });
  expect(line.said).toContain("Juno (project juno-shop) will");
  expect(line.said).toContain("Nothing changed");
  expect(NodeFS.existsSync(kept)).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/way.ts | JSON.stringify({ ...way, mate }) → JSON.stringify(way)
it("YC-LEARNSOFF: A computer that switched to its own way while its Mate's work ran there, and was forgotten while it was off, learns it from outside and removes itself with its key, and nothing of another project's; breaks: a forgotten computer keeps a key and tries for ever, or takes another Mate's connection with it", async () => {
  const { mac, ended, session, says, way, kept, mate } = await overVpn();
  const { id } = await runs(session, "sleep 300");
  expect(await askJson(session, "PUT", "/way", { way: way.way, mate })).toEqual({});
  expect(JSON.parse(NodeFS.readFileSync(kept, "utf8"))).toEqual({ ...way.way, mate });
  // It cut nothing off.
  expect((await stateOf(session)).runs.map((one) => one.id)).toEqual([id]);
  const other = NodePath.join(mac.root, "../P2/way");
  NodeFS.mkdirSync(other);
  NodeFS.writeFileSync(NodePath.join(other, "key"), "theirs");
  await mac.stop();
  await ended;
  NodeFS.writeFileSync(NodePath.join(mac.bin, "ssh"), "#!/bin/sh\nexit 255\n", { mode: 0o755 });
  says.now = { answer: "forgotten" };
  expect(await mac.start()).toBe(LEFT_FOR_GOOD);
  expect(NodeFS.existsSync(mac.root)).toBe(false);
  expect(NodeFS.readFileSync(NodePath.join(other, "key"), "utf8")).toBe("theirs");
});

// witness: apps/server/src/zerops/computer/wire.ts | far.on("data", (bytes: Buffer) => writable.write(bytes)); → far.pipe(writable, { end: false });
it("YC-BOTHWAYS: A file goes to the computer while another comes from it; breaks: both stop for good, and the link with everything on it is cut", async () => {
  const mac = computer("files");
  void mac.start();
  const session = await mac.link();
  const film = NodePath.join(mac.workspace, "film.mov");
  NodeFS.writeFileSync(film, "");
  NodeFS.truncateSync(film, 48 * 1024 * 1024);
  await listed(session);
  const coming = await ask(await mac.link(), "GET", `/get?path=${encodeURIComponent("film.mov")}`);
  const mine = Buffer.alloc(48 * 1024 * 1024);
  const head = { to: "photo.raw", size: mine.length, mode: 0o644, at: 1 };
  const sent = ask(session, "PUT", "/copy/files?path=work", (asked) => {
    asked.write(headLine(head));
    asked.write(mine);
    asked.end(headLine({ last: true, all: [head] }));
  }).then(() => "sent");
  const late = new Promise((resolve) => setTimeout(() => resolve("stuck"), 10_000));
  expect(await Promise.race([sent, late])).toBe("sent");
  expect((await readAll(coming)).length).toBeGreaterThanOrEqual(48 * 1024 * 1024);
});

// witness: apps/server/src/zerops/computer/host/main.ts | anyOpen() || busy.size > 0; → anyOpen();
it("YC-UPDATEFILE: A next version waits for a file on its way, says so, and goes in once that came whole; breaks: an update cuts a long film the person waits for", async () => {
  const mac = computer("before");
  const ended = mac.start();
  const session = await mac.link();
  const film = NodePath.join(mac.workspace, "film.mov");
  NodeFS.writeFileSync(film, "");
  // More than the link holds before somebody reads it.
  NodeFS.truncateSync(film, 48 * 1024 * 1024);
  await listed(session);
  // Each call of a Mate has a link of its own: one nobody reads holds no other up.
  const coming = await ask(await mac.link(), "GET", `/get?path=${encodeURIComponent("film.mov")}`);
  const next = `${program}\n// next`;
  await ask(session, "PUT", "/program", (asked) => asked.end(next));
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(program);
  expect((await stateOf(session)).appWaits).toBe(true);
  expect((await readAll(coming)).length).toBeGreaterThanOrEqual(48 * 1024 * 1024);
  expect(await ended).toBe(0);
  expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(next);
});

const address = (next: string, tunnel = "") => {
  const latest = JSON.stringify({ version: "1.0.1", program: digestOf(Buffer.from(next)) });
  return answering((url) =>
    url.endsWith("/latest.json") ? latest : url.endsWith(".gz") ? NodeZlib.gzipSync(tunnel) : next,
  );
};
const answering = async (said: (url: string) => string | Buffer) => {
  const server = NodeHttp.createServer((asked, answer) => answer.end(said(asked.url ?? "")));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  ends.push(() => server.close());
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
};
const aged = (file: string) => {
  const hours = Date.now() / 1000 - 7_200;
  NodeFS.utimesSync(file, hours, hours);
};

// witness: apps/server/src/zerops/computer/host/main.ts | next = startsWell(NodeProcess.execPath, file) && (await mayTake(file)); → next = true;
it("YC-UPDATES: With a level the connector fetches its next version itself, and takes only one that starts; breaks: a broken release takes the connector's place and the computer is gone", async () => {
  const next = `${program}\n// next`;
  const good = computer("files", await address(next));
  aged(good.file);
  expect(await good.start()).toBe(0);
  expect(NodeFS.readFileSync(good.file, "utf8")).toBe(next);
  const broken = computer("files", await address("throw new Error('no')"));
  aged(broken.file);
  void broken.start();
  const brought = NodePath.join(broken.root, "program-next.mjs");
  for (let tries = 0; tries < 100 && !NodeFS.existsSync(brought); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  expect(NodeFS.readFileSync(broken.file, "utf8")).toBe(program);
  expect((await stateOf(await broken.link())).appWaits).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/main.ts | if (way.known() && !nextByWay) { → if (false) {
// witness: apps/server/src/zerops/computer/host/main.ts | return !nextByWay || → return true ||
it.each(["before", "after"])(
  "YC-UPDATEWAY: On a computer that got a way of its own %s the next version came, it goes in only once it has its tunnel there; breaks: an update the computer refuses to start cuts it off from its Mate for good",
  async (when) => {
    const next = `if (process.argv[2] !== "check") process.exit(1);\nconsole.log("zerops-mate-connector");`;
    const mac = computer("files", await address(next));
    const getsWay = () => {
      NodeFS.mkdirSync(NodePath.join(mac.root, "way"), { recursive: true });
      NodeFS.writeFileSync(NodePath.join(mac.root, "way/way.json"), "{}");
    };
    // A version waits an hour after the one before it.
    if (when === "before") {
      getsWay();
      aged(mac.file);
    }
    void mac.start();
    const session = await mac.link();
    const brought = NodePath.join(mac.root, "program-next.mjs");
    for (let tries = 0; tries < 100 && !NodeFS.existsSync(brought); tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    if (when === "after") {
      expect((await stateOf(session)).appWaits).toBe(true);
      getsWay();
      aged(mac.file);
      // It looks again after each file that came or went.
      await listed(session);
      await new Promise((resolve) => setTimeout(resolve, 1_500));
    }
    expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(program);
  },
);

// witness: apps/server/src/zerops/computer/host/main.ts | if (!ready && way === undefined && hasWay(root) && !(stays && worksNow(root))) { → if (false) {
it("YC-PASTEWAY: A line pasted on a connected computer puts its program in only once that has its tunnel there; breaks: one failed download cuts off a computer that worked", async () => {
  const mac = computer("programs");
  NodeFS.mkdirSync(NodePath.join(mac.root, "way"), { recursive: true });
  NodeFS.writeFileSync(NodePath.join(mac.root, "way/way.json"), "{}");
  void mac.start();
  const session = await mac.link();
  const before = NodeFS.readFileSync(mac.file, "utf8") + "\n// what runs here";
  NodeFS.writeFileSync(mac.file, before);
  for (const words of [["files"], []]) {
    const line = await mac.pastes(...words);
    expect(NodeFS.readFileSync(mac.file, "utf8")).toBe(before);
    expect(line).toMatchObject({ code: 1, said: expect.stringContaining("Nothing changed.") });
  }
  expect((await stateOf(session)).computer.level).toBe("programs");
});

// witness: apps/server/src/zerops/computer/host/main.ts | if (pressed.act === "stop") await stopAll(true); → if (pressed.act === "stop") changed();
it("YC-HERE: Stop pressed on the computer itself ends what runs and holds, and only going on there or on the page ends it; breaks: the person at the computer can't stop a Mate they see working", async () => {
  const mac = computer("programs");
  void mac.start();
  const session = await mac.link();
  const { id } = await runs(session, "echo here; sleep 300");
  const folder = NodePath.dirname(mac.root);
  const shown = async (words: string) => {
    for (let tries = 0; tries < 100; tries += 1) {
      const [part] = partsIn(folder);
      if (part !== undefined && `${part.title} ${part.line}`.includes(words)) return part;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`The sign never said: ${words}`);
  };
  await shown("Now: echo");
  const command = (act: string) =>
    NodeChildProcess.spawnSync(process.execPath, [mac.file, "here", folder, act], {
      encoding: "utf8",
    });
  expect(command("stop").status).toBe(0);
  expect((await output(session, id)).end).toMatchObject({ code: 130 });
  expect(await refusal(runs(session, "true"))).toMatchObject({ message: STOPPED_WORDS });
  await shown("Nothing new starts here. What it changed or sent stays.");
  expect(command("go-on").stdout).toContain("can use");
  expect((await output(session, (await runs(session, "echo again")).id)).said).toBe("again");
});

// witness: apps/server/src/zerops/computer/host/main.ts | if (!(await pressedReturn(SYSTEM, () => console.log(question)))) return unanswered(); → await pressedReturn(SYSTEM, () => console.log(question));
it("YC-RETURN: More is allowed only with Return in the computer's own terminal: without one the line changes nothing; breaks: a script pastes the line and allows a Mate the person's programs", async () => {
  const mac = computer("files", undefined, { bySsh: true });
  void mac.start();
  const session = await mac.link();
  const line = await mac.pastes("programs", "Juno (project juno-shop)", "for=always");
  expect(line.code).toBe(1);
  expect(line.said).toContain("Juno (project juno-shop) will be able to use this");
  expect(line.said).toContain("Nothing changed");
  expect((await stateOf(session)).computer.level).toBe("files");
});

/** Lent for this work so long ago that it is over in `left`, its Mate at work there until now. */
const lentFor = (root: string, left: number) => {
  const at = Date.now() - LOAN_MOST_MS + left;
  lend(root, { kind: "work", by: "eva", at });
  const used = { of: at, last: Date.now(), seen: Date.now(), back: 0 };
  NodeFS.writeFileSync(NodePath.join(root, "loan-used.json"), JSON.stringify(used));
};
const isOver = async (session: Session) => {
  for (let tries = 0; tries < 200; tries += 1) {
    if ((await stateOf(session)).computer.loan?.over !== undefined) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The loan never ended");
};

// witness: apps/server/src/zerops/computer/host/main.ts | if (first === "get" && url.searchParams.has("shown")) { → if (first === "get" && url.searchParams.has("shown") && hand) { return forward(hand, stream, headers);
// witness: apps/server/src/zerops/computer/host/main.ts | const lookAtLoan = () => { → const lookAtLoan = () => { if (!loan.open()) void runs.stopEach(OVER_WORDS);
// witness: apps/server/src/zerops/computer/host/stop.ts | if (before && !wasLent) for → if (false) for
it("YC-LOANEND: At the end of a loan what runs goes on and its result waits, a file on its way replaces nothing, all else is refused, and the connection stays until the person lends it again there; breaks: an hour of work is killed at the end, half a file stands in place, or the computer is gone from the list", async () => {
  const mac = computer("programs");
  lentFor(mac.root, 4_000);
  void mac.start();
  const session = await mac.link();
  const there = NodePath.join(mac.workspace, "work/plan.txt");
  NodeFS.mkdirSync(NodePath.dirname(there), { recursive: true });
  NodeFS.writeFileSync(there, "the old plan");
  const { id } = await runs(session, "sleep 6; echo done");
  const head = { to: "plan.txt", size: 40, mode: 0o644, at: 1 };
  const sent = refusal(
    ask(session, "PUT", "/copy/files?path=work", (asked) => {
      asked.on("error", () => {});
      asked.write(headLine(head));
      asked.write("half of it");
    }),
  );
  const reads = refusal(output(session, id));
  await isOver(session);
  expect(await sent).not.toBe("It was not refused.");
  expect(await reads).not.toBe("It was not refused.");
  expect(NodeFS.readFileSync(there, "utf8")).toBe("the old plan");
  const refused = { status: 409, message: OVER_WORDS };
  expect(await refusal(runs(session, "true"))).toMatchObject(refused);
  expect(await refusal(output(session, id))).toMatchObject(refused);
  expect(await refusal(ask(session, "GET", "/list"))).toMatchObject(refused);
  // Also the picture a page asks for by itself.
  expect(await refusal(ask(session, "GET", "/get?path=work/plan.txt&shown=1"))).toMatchObject(
    refused,
  );
  expect((await stateOf(session)).runs.map((one) => one.id)).toEqual([id]);
  await new Promise((resolve) => setTimeout(resolve, 4_000));
  expect(NodeFS.existsSync(NodePath.join(mac.root, "settings.json"))).toBe(true);
  expect(readComputerRecords(computerPaths(NodePath.dirname(mac.home))).computers).toHaveLength(1);
  const pressed = NodeChildProcess.spawnSync(
    process.execPath,
    [mac.file, "here", NodePath.dirname(mac.root), "lend"],
    { encoding: "utf8" },
  );
  expect(pressed.stdout).toContain("can use");
  expect(await output(session, id)).toEqual({ said: "done", end: { code: 0 } });
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | if (asked.seconds > 0 && !may()) → if (asked.seconds > 0 && !acts())
it("YC-LOANIDLE: Reading what a run left is work of the Mate's, a page's own picture and a go-ahead that is renewed are none; breaks: a loan nobody works in never ends, or one lent to fetch a result stays for the day", async () => {
  const mac = computer("programs");
  lend(mac.root, { kind: "always", by: "eva", at: 5 });
  void mac.start();
  const before = await mac.link();
  const { id } = await runs(before, "echo done");
  await output(before, id);
  NodeFS.writeFileSync(NodePath.join(mac.workspace, "a.txt"), "a");
  await mac.stop();
  lend(mac.root, { kind: "work", by: "eva", at: Date.now() });
  void mac.start();
  const session = await mac.link();
  const last = () =>
    JSON.parse(NodeFS.readFileSync(NodePath.join(mac.root, "loan-used.json"), "utf8")).last;
  await askJson(session, "POST", "/hands", { by: "chat", seconds: 60, ago: 0 });
  await ask(session, "GET", "/get?path=a.txt&shown=1");
  expect(last()).toBeUndefined();
  expect((await output(session, id)).said).toBe("done");
  expect(last()).toBeGreaterThan(0);
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | { loan: { kind: "work", by: always, at } } → { loan: { kind: "always", by: always, at } }
it("YC-LOANLESS: Its Mate makes a loan shorter and never longer, also by asking twice or by any word a computer is lent with; breaks: a Mate keeps a computer for ever that was lent for one piece of work", async () => {
  const mac = computer("programs");
  lend(mac.root, { kind: "always", by: "eva", at: 5 });
  void mac.start();
  const session = await mac.link();
  const loan = async () => (await stateOf(session)).computer.loan;
  expect(await loan()).toMatchObject({ kind: "always", by: "eva" });
  expect(await lendLess(mac.socket)).toEqual({ kept: true });
  const less = await loan();
  expect(less).toMatchObject({ kind: "work", by: "eva" });
  await new Promise((resolve) => setTimeout(resolve, 50));
  await askJson(session, "POST", "/lend-less", { kind: "always", at: Date.now() * 2 });
  expect(await loan()).toEqual(less);
  for (const route of ["/lend", "/lend-more", "/loan"]) {
    expect(await refusal(askJson(session, "POST", route, { kind: "always" }))).toMatchObject({
      status: 404,
    });
  }
  await mac.stop();
  void mac.start();
  expect((await stateOf(await mac.link())).computer.loan).toEqual(less);
});

it("YC-LOANASBEFORE: A computer connected before anyone was asked for how long stays lent always, and its person is told at the computer; breaks: an update takes a computer its person never limited", async () => {
  const mac = computer("programs");
  void mac.start();
  const session = await mac.link();
  expect((await stateOf(session)).computer.loan).toEqual({ kind: "always", before: true });
  expect((await output(session, (await runs(session, "echo here")).id)).said).toBe("here");
  const words = async () => partsIn(NodePath.dirname(mac.root)).flatMap(({ lines = [] }) => lines);
  for (let tries = 0; tries < 100 && (await words()).length === 0; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect((await words()).join()).toContain("Always, as before");
});

// witness: apps/server/src/zerops/computer/host/main.ts | if (howLong === undefined && (now === undefined || unsaid)) { → if (false) {
it("YC-LOANASKED: A line that says no length asks for one in the terminal, takes nothing but the two answers, and lends only at the Return after; breaks: a line without a choice lends the computer all the same", async () => {
  const { mac, code } = await overVpn();
  await isOver(await restarts(mac, () => lentFor(mac.root, -1_000)));
  expect(await mac.pastes(code)).toMatchObject({
    code: 1,
    said: expect.stringContaining("Nothing changed"),
  });
  const line = await mac.opens(code);
  await line.shows("Type 1 or 2");
  line.types("");
  await line.shows("Type 1 or 2", 2);
  line.types("1");
  await line.shows("For how long: this work.");
  expect(loanIn(mac.root).over).toBeDefined();
  line.presses();
  expect(await line.ended).toMatchObject({ code: 0, said: expect.stringContaining("Connected.") });
  expect(loanIn(mac.root)).toMatchObject({ kind: "work" });
  expect(loanIn(mac.root).over).toBeUndefined();
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | loan: lends ?? had.loan, → loan: had.loan,
it("YC-LOANSTAYS: A new length alone leaves what the Mate may do as it is, and says first that what runs ends; breaks: the person lends the computer for longer and gives a right with it, or an hour of work ends without a word", async () => {
  const { mac, code } = await overVpn();
  const session = await restarts(mac, () =>
    lend(mac.root, { kind: "work", by: "eva", at: Date.now() }),
  );
  await runs(session, "sleep 30");
  const line = await mac.opens("for=always", code);
  await line.shows("For how long: always");
  await line.shows("runs here now ends.");
  await line.shows("programs, files and accounts");
  line.presses();
  expect(await line.ended).toMatchObject({ code: 0, said: expect.stringContaining("Always") });
  expect(allowedIn(mac.root)).toMatchObject({
    level: "programs",
    apps: false,
    loan: { kind: "always" },
  });
  // The question said all of it, so the yes is this Return's.
  expect(allowedIn(mac.root).yes?.at).toBeGreaterThan(1);
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | (given.keepOpen ?? had.keepOpen) || undefined, → had.keepOpen,
// witness: apps/server/src/zerops/computer/host/main.ts | const kept = allowed.less({ keepOpen: undefined }); → const kept = true;
it("YC-KEEPSOPEN: It stays open for whoever comes into the Mate's server only by Return at the computer, and a press in Mate ends that and leaves for how long as it is; breaks: a Mate somebody came into keeps the computer open for itself, or the person can't take it back", async () => {
  const { mac, code } = await overVpn();
  await restarts(mac, () => lend(mac.root, always));
  const line = await mac.opens("for=always,open", code);
  await line.shows("It stays open, even when somebody else comes into Juno's server");
  expect(allowedIn(mac.root).keepOpen).toBeUndefined();
  line.presses();
  expect(await line.ended).toMatchObject({ code: 0 });
  expect(allowedIn(mac.root)).toMatchObject({ keepOpen: true, loan: { kind: "always" } });
  await vi.waitFor(
    async () => expect(await lendLess(mac.socket, "ask-on-entry")).toEqual({ kept: true }),
    { timeout: 20_000, interval: 200 },
  );
  expect(allowedIn(mac.root)).toMatchObject({ level: "programs", loan: { kind: "always" } });
  expect(allowedIn(mac.root).keepOpen).toBeUndefined();
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | return end(unsavedWords(root, given.who, before === undefined)); → void before;
// witness: apps/server/src/zerops/computer/host/main.ts | return `${unsaved} Nothing changed: ${who} stays stopped here.`; → void who;
it("YC-RETURNUNSAVED: A Return the computer can't save changes nothing, and the terminal says what holds: as before, over, stopped, or on a new computer nothing lent and not connected; breaks: the person walks away from a computer they believe they took back", async () => {
  const { mac, code, says, way } = await overVpn();
  const unsaved = async (words: ReadonlyArray<string>, file = "allowed.json.new") => {
    const blocked = NodePath.join(mac.root, file);
    NodeFS.mkdirSync(blocked, { recursive: true });
    const was = saidIn(mac.root);
    const line = await mac.opens(...words, code);
    await line.shows("Press ");
    line.presses();
    const { code: ended, said } = await line.ended;
    expect([ended, said.includes("couldn't save"), said.includes("Connected.")]).toEqual([
      1,
      true,
      false,
    ]);
    expect(saidIn(mac.root)).toEqual(was);
    NodeFS.rmSync(blocked, { recursive: true });
    return said;
  };
  let session = await restarts(mac, () => lend(mac.root, always));
  const { id } = await runs(session, "sleep 60");
  for (const part of ["program.mjs.new", "line.pid", "allowed.json.new", "settings.json.new"]) {
    const holds = await unsaved(["files", "for=this-work"], part);
    expect(holds).toContain("Nothing changed: Juno (project juno-shop) may use it as before.");
    expect(holds).toContain("Always, until you stop it.");
    expect(holds).toContain("press Stop in Your computers in Mate");
    if (part === "program.mjs.new" || part === "line.pid") {
      // Nothing ended yet.
      expect((await stateOf(session)).runs.map((one) => one.id)).toEqual([id]);
    } else session = await restarts(mac, () => {});
  }
  await isOver(await restarts(mac, () => lentFor(mac.root, -1_000)));
  expect(await unsaved(["for=always"])).toContain("It is no longer lent");
  await restarts(mac, () => NodeFS.writeFileSync(NodePath.join(mac.root, "stopped"), "5"));
  expect(await unsaved(["for=always"])).toContain("stays stopped here");
  // As on a new computer.
  await mac.stop();
  for (const name of NodeFS.readdirSync(mac.root)) {
    if (name !== "way" && name !== "tunnel") {
      NodeFS.rmSync(NodePath.join(mac.root, name), { recursive: true });
    }
  }
  says.now = way;
  expect(await unsaved(["programs", "for=always"])).toContain(
    "Nothing is lent, and this computer is not connected.",
  );
  expect(NodeFS.existsSync(NodePath.join(mac.root, "settings.json"))).toBe(false);
}, 120_000);

// witness: apps/server/src/zerops/computer/host/main.ts | endHand(); →
it("YC-LESSNOW: Less said while its Mate works there holds for the very next word: no file from elsewhere, nothing runs on; breaks: a Mate set to files only still takes the person's documents until a restart", async () => {
  const mac = computer("programs");
  save(mac.root, { ...APPS, loan: always });
  void mac.start();
  const session = await mac.link();
  await listed(session);
  const mine = NodePath.join(mac.home, "mine.txt");
  NodeFS.writeFileSync(mine, "mine");
  const takes = () => ask(session, "GET", `/get?path=${encodeURIComponent(mine)}`).then(readAll);
  expect((await takes()).toString()).toContain("mine");
  const { id } = await runs(session, "sleep 60");
  expect(await filesOnly(mac.socket)).toMatchObject({ kept: true });
  expect(await takes().then(String, () => "refused")).not.toContain("mine");
  await listed(session);
  expect(await takes().then(String, () => "refused")).not.toContain("mine");
  expect((await output(session, id)).end).toMatchObject({ code: 130 });
  expect((await stateOf(session)).computer).toMatchObject({ level: "files" });
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | const mayName = () => loan.open() && door.open(); → const mayName = () => true;
// witness: apps/server/src/zerops/computer/host/main.ts | if (stop.look()) { → if (stop.look() && false) {
it("YC-LOANNAMES: What appears in the Mate's folder after the end of a loan is not told until it is lent again; breaks: the Mate goes on learning what the person makes there", async () => {
  const mac = computer("programs");
  // Long enough for a busy computer to start the program within it.
  lentFor(mac.root, 10_000);
  void mac.start();
  const session = await mac.link();
  const { id } = await runs(session, "sleep 12; echo x > made-after.png");
  await isOver(session);
  await vi.waitFor(async () => expect((await stateOf(session)).runs).toEqual([]), 15_000);
  // Whoever looks at the page asks for the names.
  void ask(session, "GET", "/events").catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  expect(JSON.stringify((await stateOf(session)).made)).not.toContain("made-after");
  const here = [mac.file, "here", NodePath.dirname(mac.root), "lend"];
  expect(NodeChildProcess.spawnSync(process.execPath, here).status).toBe(0);
  await vi.waitFor(
    async () => expect(JSON.stringify((await stateOf(session)).made)).toContain("made-after"),
    10_000,
  );
  expect(id).toBeDefined();
}, 60_000);

// witness: apps/server/src/zerops/computer/host/loan.ts | if (!first || note(now)) return true; → note(now); return true;
it("YC-LOANUNNOTED: The first work of a loan the computer can't note is refused and the Mate hears why; breaks: a full disk and a restart make a day of two hours, or the Mate says its person ended its work", async () => {
  const mac = computer("programs");
  lend(mac.root, { kind: "work", by: "eva", at: Date.now() });
  void mac.start();
  const session = await mac.link();
  const blocked = NodePath.join(mac.root, "loan-used.json.new");
  NodeFS.mkdirSync(blocked);
  expect(await refusal(runs(session, "true"))).toMatchObject({
    status: 409,
    message: UNNOTED_WORDS,
  });
  NodeFS.rmdirSync(blocked);
  const { id } = await runs(session, "echo here");
  expect((await output(session, id)).said).toBe("here");
});

// witness: apps/server/src/zerops/computer/host/allowed.ts | unsay(fileOf(root)); →
it("YC-LOANUNSAVED: A restart after an unsaved change needs a new loan at the computer; breaks: Go on from the page restores the old loan", async () => {
  const mac = computer("programs");
  lend(mac.root, always);
  void mac.start();
  const session = await mac.link();
  const { id } = await runs(session, "echo done");
  expect((await output(session, id)).said).toBe("done");
  const blocked = NodePath.join(mac.root, "allowed.json.new");
  NodeFS.mkdirSync(blocked);
  expect(await lendLess(mac.socket)).toEqual({ kept: false });
  await askJson(session, "POST", "/stop", {});
  await mac.stop();
  void mac.start();
  const again = await mac.link();
  expect(await refusal(output(again, id))).toMatchObject({ status: 409, message: OVER_WORDS });
  const { stopped, loan } = (await stateOf(again)).computer;
  expect(loan?.over).toBe(0);
  expect(stopped).toBeDefined();
  await askJson(again, "POST", "/go-on", { stopped });
  expect((await stateOf(again)).computer).toMatchObject({ loan: { over: 0 } });
  await mac.stop();
  void mac.start();
  const last = await mac.link();
  const here = (await stateOf(last)).computer;
  expect(here.loan?.over).toBe(0);
  NodeFS.rmdirSync(blocked);
  expect(here.stopped).toBeUndefined();
  press(mac.root, { act: "lend" });
  await vi.waitFor(async () => {
    const now = (await stateOf(last)).computer;
    expect([now.stopped, now.level, now.loan?.kind, now.loan?.over]).toEqual([
      undefined,
      "files",
      "work",
      undefined,
    ]);
  }, 10_000);
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | by: NodeOS.userInfo().username, at } → by: NodeOS.userInfo().username, at: Date.now() }
it("YC-LOANPRESS: A loan counts from the press at the computer; breaks: waking the computer lends it another day", async () => {
  const mac = computer("programs");
  const hour = 3_600_000;
  const pressed = NodePath.join(mac.root, "pressed.json");
  const after = async (hours: number) => {
    const at = Math.floor(Date.now() / 1000) * 1000 - hours * hour;
    const session = await restarts(mac, () => {
      press(mac.root, { act: "lend" });
      NodeFS.utimesSync(pressed, at / 1000, at / 1000);
    });
    await vi.waitFor(() => expect(NodeFS.existsSync(pressed)).toBe(false), 10_000);
    return { session, at };
  };
  const old = await after(25);
  expect((await stateOf(old.session)).computer.loan?.over).toBe(old.at + LOAN_MOST_MS);
  expect(await refusal(runs(old.session, "true"))).toMatchObject({ message: OVER_WORDS });
  const recent = await after(1);
  expect((await stateOf(recent.session)).computer.loan?.until).toBe(recent.at + LOAN_MOST_MS);
}, 60_000);

// witness: apps/server/src/zerops/computer/host/allowed.ts | nextStart.lacks("less", true); →
it("YC-LESSUNSAVED: Less from the page holds at once where the disk refuses it, and the program starts again stopped; breaks: a Mate has the programs back after a restart", async () => {
  const mac = computer("programs");
  lend(mac.root, always);
  void mac.start();
  const session = await mac.link();
  const blocked = NodePath.join(mac.root, "allowed.json.new");
  NodeFS.mkdirSync(blocked);
  expect(await filesOnly(mac.socket)).toMatchObject({ kept: false });
  expect((await stateOf(session)).computer).toMatchObject({ level: "files", levelUnkept: true });
  await mac.stop();
  void mac.start();
  const again = await mac.link();
  const { computer: found } = await stateOf(again);
  expect(found).toMatchObject({ level: "files", lostChange: true, loan: { over: 0 } });
  expect(found.stopped).toBeDefined();
  expect(await refusal(runs(again, "true"))).toMatchObject({ message: STOPPED_WORDS });
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | if (asksNow && `${holds}${question}` !== answered) { → if (asksNow && answered === undefined) {
// witness: apps/server/src/zerops/computer/host/main.ts | meanwhile. ${stoppedIn(root) === undefined → meanwhile. ${stoppedIn(root) !== null
it("YC-RETURNMEANWHILE: What its Mate or the page takes away while a line stands at its question is told and asked anew before Return sets anything; breaks: the person takes the computer back on the phone and the Return they pressed before gives it away again", async () => {
  const { mac, code } = await overVpn();
  await restarts(mac, () => save(mac.root, { level: "files", apps: false, loan: always }));
  const line = await mac.opens("programs", code);
  await line.shows("For how long, as now: Always");
  expect(await lendLess(mac.socket)).toEqual({ kept: true });
  line.presses();
  await line.shows("This changed here meanwhile.");
  await line.shows("For how long, as now: For this work");
  expect(allowedIn(mac.root)).toMatchObject({ level: "files", loan: { kind: "work" } });
  await askJson(await mac.link(), "POST", "/stop", {});
  line.presses();
  await line.shows("This changed here meanwhile. Your Mate is stopped here, and stays so.");
  line.presses();
  expect(await line.ended).toMatchObject({ code: 0 });
  expect(allowedIn(mac.root)).toMatchObject({ level: "programs", loan: { kind: "work" } });
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | loan.over !== undefined || (unsaved && chooses); → loan.over !== undefined;
it("YC-RETURNLOST: Where the computer could not save less, a later line on one part says so, asks for how long anew and leaves the Mate stopped; breaks: a loan the person shortened on a full disk is always again once they change something else", async () => {
  const { mac, code } = await overVpn();
  const session = await restarts(mac, () => save(mac.root, { ...APPS, loan: always }));
  await runs(session, "sleep 300");
  const blocked = NodePath.join(mac.root, "allowed.json.new");
  const line = await mac.opens("files", code);
  await line.shows("Press ");
  NodeFS.mkdirSync(blocked);
  expect(await lendLess(mac.socket)).toEqual({ kept: false });
  // It ends before the disk took it.
  await mac.stop();
  NodeFS.rmdirSync(blocked);
  line.presses();
  await line.shows("Type 1 or 2");
  line.types("1");
  await line.shows("The last change here could not be saved");
  line.presses();
  expect(await line.ended).toMatchObject({ code: 0, said: expect.stringContaining("is stopped") });
  expect(allowedIn(mac.root)).toMatchObject({ level: "files", loan: { kind: "work" } });
  expect(stoppedIn(mac.root)).toBeDefined();
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | if (!endProgram(serviceOf(root, project))) { → if (void endProgram(serviceOf(root, project))) {
it("YC-RETURNRUNNING: Where the connector does not stop, Return saves nothing and says so; breaks: the program writes what it holds over what the person just chose", async () => {
  const { mac, code } = await overVpn();
  await mac.stop();
  save(mac.root, { ...APPS, loan: always });
  const stays = NodeChildProcess.spawn(process.execPath, [
    "-e",
    'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000); console.log("up")',
  ]);
  ends.push(() => stays.kill("SIGKILL"));
  await new Promise((resolve) => stays.stdout.once("data", resolve));
  NodeFS.writeFileSync(
    NodePath.join(mac.root, "run.pid"),
    `${stays.pid} ${Date.now()} ${GOES_BY_IT}`,
  );
  const line = await mac.opens("files", "for=this-work", code);
  await line.shows("Press ");
  line.presses();
  expect(await line.ended).toMatchObject({
    code: 1,
    said: expect.stringContaining("What you chose is not saved."),
  });
  expect(allowedIn(mac.root)).toMatchObject({ level: "programs", loan: always });
  expect(NodeFS.existsSync(NodePath.join(mac.root, "line.pid"))).toBe(false);
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | if (lineWrites(root) || !allowed.stands()) NodeProcess.exit(0); →
// witness: apps/server/src/zerops/computer/host/line.ts | if (lineWrites(root)) return undefined; →
// witness: apps/server/src/zerops/computer/host/line.ts | Math.abs(Date.now() - since) > LEFT_MS → false
it("YC-ONEWRITER: While a line writes, neither the program nor another line does, and a mark left behind stops nobody; breaks: the system starts the program again in the middle, and it writes back what the person just took away", async () => {
  const mac = computer("programs");
  const line = takeLine(mac.root);
  expect([line?.mine(), takeLine(mac.root)]).toEqual([true, undefined]);
  expect(await mac.start()).toBe(0);
  line?.leave();
  NodeFS.writeFileSync(
    NodePath.join(mac.root, "line.pid"),
    `${process.pid} ${Date.now() - 90_000}`,
  );
  expect(line?.mine()).toBe(false);
  void mac.start();
  expect((await stateOf(await mac.link())).computer.level).toBe("programs");
  const next = takeLine(mac.root);
  expect(next?.mine()).toBe(true);
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | allowed.more({ asksMac: undefined }); →
it("YC-MACASKEDONCE: macOS is asked for apps at the first start after the yes and not at each one; breaks: a person who told macOS no is asked again every morning", async () => {
  const mac = computer("programs");
  save(mac.root, { ...APPS, asksMac: true, loan: always });
  void mac.start();
  await mac.link();
  expect(allowedIn(mac.root)).toEqual({ ...APPS, asksMac: undefined, loan: always });
}, 60_000);

const withDoor = async () => {
  const hq = NodeCrypto.generateKeyPairSync("ed25519");
  const browser = NodeCrypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = browser.publicKey.export({ format: "jwk" });
  const key = Buffer.concat([
    Buffer.of(4),
    Buffer.from(x!, "base64url"),
    Buffer.from(y!, "base64url"),
  ]).toString("base64url");
  let kid = 1;
  const from = await answering((path): string => {
    if (path === "/computer/hq.json") return JSON.stringify({ hq: from });
    if (path === "/api/mate/ticket-keys")
      return JSON.stringify({
        keys: [{ kid, publicKey: hq.publicKey.export({ format: "jwk" }).x }],
        refuseUnsigned: true,
      });
    return "";
  });
  const mac = computer("programs", from);
  const watched = new Set<NodeNet.Socket>();
  const watcher = NodeNet.createServer((socket) => {
    watched.add(socket);
    socket.on("error", () => {});
    socket.write('{"hello":{"container":"c","number":1}}\n');
    NodeReadline.createInterface({ input: socket }).on("line", (line) => {
      const { read } = JSON.parse(line);
      if (read) socket.write(JSON.stringify({ read, number: 1 }) + "\n");
    });
  });
  const watch = () =>
    new Promise<void>((resolve, reject) =>
      watcher.once("error", reject).listen(NodePath.join(mac.root, "../../../../watch"), resolve),
    );
  await watch();
  const unwatch = () => {
    watcher.close();
    for (const socket of watched) socket.destroy();
    watched.clear();
  };
  ends.push(unwatch);
  void mac.start();
  const session = await mac.link();
  const follow = async (link: Session) => {
    const stream = await ask(link, "GET", "/door?port=22");
    const lines = NodeReadline.createInterface({ input: stream })[Symbol.asyncIterator]();
    return async () => {
      for (;;) {
        const { value } = await lines.next();
        const here = JSON.parse(value!) as DoorHere;
        if (here.asks) return here.asks;
      }
    };
  };
  const question = await follow(session);
  const given = new Set<string>();
  /** To the question that stands: what came in between asks a new one, as the Mate's end that starts to guard. */
  const answer = async (fields = {}, link = session, asks = question): Promise<DoorHere> => {
    let asked = await asks();
    while (given.has(asked.random)) asked = await asks();
    given.add(asked.random);
    const body = {
      projectId: "P1",
      since: null,
      ...asked,
      number: 1,
      inForce: true,
      owner: { userId: "one", since: null },
      reasons: [],
      browsers: [{ key, standing: "known" }],
      ...fields,
    };
    const payload = Buffer.concat([Buffer.of(kid, 0, 0, 0, 1), Buffer.from(JSON.stringify(body))]);
    const signature = NodeCrypto.sign(
      null,
      Buffer.concat([Buffer.from("mate-word-v1|P1|"), payload]),
      hq.privateKey,
    );
    const word = ["w1", payload.toString("base64url"), signature.toString("base64url")].join(".");
    const response = await ask(link, "PUT", "/door/word", (stream) =>
      stream.end(JSON.stringify({ word })),
    );
    const here = JSON.parse((await readAll(response)).toString()) as DoorHere;
    return here.asks && !given.has(here.asks.random) ? answer(fields, link, asks) : here;
  };
  const close = (computer = false) => {
    const said = Buffer.from(
      JSON.stringify({ kind: "mate_entered", number: 2, at: 1, computer }),
    ).toString("base64url");
    return askJson<DoorHere>(session, "POST", "/door/closing?said=" + said);
  };
  const yes = async () => {
    const asked = (await stateOf(session)).computer.door!.asked!;
    const signature = NodeCrypto.sign("sha256", Buffer.from(computerDoorYesText("P1", ID, asked)), {
      key: browser.privateKey,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
    return askJson(session, "POST", "/door/yes", { random: asked.random, key, signature });
  };
  return { mac, session, answer, close, yes, follow, watch, unwatch, rotate: () => kid++ };
};
const changedThere = {
  number: 2,
  reasons: [
    {
      kind: "mate_deployed",
      number: 2,
      at: "2026-01-01T10:00:00Z",
      by: { kind: "person", userId: "colleague" },
    },
  ],
};

// witness: apps/server/src/zerops/computer/host/main.ts | await keys.before(text); →
it("YC-DOORORDER: A closing holds the next run on its link until a fresh word, even after HQ changes keys.", async () => {
  const t = await withDoor();
  await t.answer();
  const closing = t.close();
  const run = refusal(runs(t.session, "true"));
  expect((await closing).cuts).toBe(true);
  expect(await Promise.race([run, stateOf(t.session).then(() => "waiting")])).toBe("waiting");
  t.rotate();
  expect((await t.answer(changedThere)).closedFor).toEqual([2]);
  expect(await run).toMatchObject({
    status: 409,
    message: expect.stringContaining("Do not try again"),
  });
  await askJson(t.session, "POST", "/stop");
  const stopped = (await stateOf(t.session)).computer.stopped;
  expect(await askJson(t.session, "POST", "/go-on", { stopped })).toHaveProperty("refused");
  expect(
    await askJson(t.session, "POST", "/door/yes", {
      here: true,
      random: (await stateOf(t.session)).computer.door!.asked!.random,
    }),
  ).toHaveProperty("refused");
  expect(await t.yes()).toEqual({});
  expect((await stateOf(t.session)).computer.stopped).toBeUndefined();
  press(t.mac.root, { act: "stop" });
  await vi.waitFor(async () => expect((await stateOf(t.session)).computer.stoppedHere).toBe(true), {
    timeout: 5000,
  });
  expect(await t.yes()).toHaveProperty("refused");
});

// witness: apps/server/src/zerops/computer/host/door.ts | guard = undefined; → return;
it("YC-DOORGAP: Whoever came in while nobody watched the Mate's server is found by the word asked once somebody watches again, and until then nothing starts; breaks: an entry in that gap works on through the computer", async () => {
  const t = await withDoor();
  await t.answer();
  await runs(t.session, "true");
  t.unwatch();
  await vi.waitFor(async () =>
    expect((await stateOf(t.session)).computer.door?.state).not.toBe("open"),
  );
  const run = refusal(runs(t.session, "true"));
  const still = new Promise((resolve) => setTimeout(() => resolve("waiting"), 1500));
  expect(await Promise.race([run, still])).toBe("waiting");
  await t.watch();
  // HQ alone knows of the entry: the Mate's end never heard its closing.
  expect((await t.answer(changedThere)).closedFor).toEqual([2]);
  expect(await run).toMatchObject({
    status: 409,
    message: expect.stringContaining("Do not try again"),
  });
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | if (!askers.size && door.here().inForce) → if (!followers.size && door.here().inForce)
it("YC-DOORCOUNT: Counting lets work through, but after enforcement a restart with an old Mate stays shut until a fresh question.", async () => {
  const t = await withDoor();
  await t.answer({ inForce: false });
  await t.close();
  expect(await t.answer({ ...changedThere, inForce: false })).toMatchObject({
    waits: false,
    counted: { byKind: { mate_deployed: 1 } },
  });
  expect((await stateOf(t.session)).computer.door?.inForce).toBe(false);
  await runs(t.session, "true");
  await t.close();
  await t.answer({ number: 3 });
  await t.mac.stop();
  void t.mac.start();
  const next = await t.mac.link();
  expect((await stateOf(next)).computer.door?.state).toBe("asking");
  await vi.waitFor(async () => expect((await stateOf(next)).computer.door?.state).toBe("cannot"), {
    interval: 1000,
    timeout: 65000,
  });
  expect(await refusal(runs(next, "true"))).toMatchObject({ status: 409 });
  expect((await t.answer({ number: 3 }, next, await t.follow(next))).cuts).toBe(false);
}, 80000);

// witness: apps/server/src/zerops/computer/host/main.ts | if (port) setTimeout(linkAnew, OLD_END_MS).unref(); → void linkAnew;
it("YC-OLDLINK: A link made before the Mate's update, whose end there never follows the door, is made anew by itself; breaks: nobody guards the computer until it restarts, and whoever comes in works on there", async () => {
  const mac = computer("programs");
  const base = NodePath.join(mac.root, "../../../..");
  const made = NodePath.join(base, "made");
  // The Mate's end from before the door: it passes what is asked and asks nothing itself.
  const end = `
    import * as fs from "node:fs";
    import * as net from "node:net";
    fs.appendFileSync(${JSON.stringify(made)}, "x");
    fs.rmSync(${JSON.stringify(mac.socket)}, { force: true });
    net.createServer((from) => {
      process.stdin.pipe(from).pipe(process.stdout);
    }).listen(${JSON.stringify(mac.socket)});
    process.stdin.on("end", () => process.exit());
  `;
  NodeFS.mkdirSync(NodePath.dirname(mac.socket), { recursive: true });
  writeSettings(mac.root, {
    ...readSettings(mac.root),
    through: [process.execPath, "--input-type=module", "-e", end],
  });
  void mac.start();
  await ask(await mac.link(), "GET", "/door?port=22");
  expect(NodeFS.readFileSync(made, "utf8")).toBe("x");
  await vi.waitFor(() => expect(NodeFS.readFileSync(made, "utf8")).toBe("xx"), {
    interval: 500,
    timeout: 30_000,
  });
}, 60_000);

// witness: apps/server/src/zerops/computer/host/main.ts | gave: lastWork, →
it("YC-DOORGAVE: The sign says from which browser the Mate last got work, as its server told it; breaks: the person sees it work and not that it is them on the phone", async () => {
  const mac = computer("programs");
  void mac.start();
  await askJson(await mac.link(), "POST", "/door/gave", {
    from: "Safari on iPhone",
    ago: 24 * 60 * 60_000,
  });
  await vi.waitFor(() =>
    expect(NodeFS.readFileSync(NodePath.join(mac.root, "sign.json"), "utf8")).toContain(
      "Last work from Safari on iPhone, yesterday",
    ),
  );
}, 60_000);

// witness: apps/server/src/zerops/computer/host/stop.ts | !door?.cuts() → true
it("YC-DOORCUT: Judging lets a copy finish, a closing cuts the next copy and ask, and only Stop ends the run.", async () => {
  const t = await withDoor();
  const { mac, session } = t;
  await t.answer();
  await listed(session);
  const { id } = await runs(session, "sleep 60");
  const head = { to: "plan.txt", size: 4, mode: 0o644, at: 1 };
  const path = NodePath.join(mac.workspace, "work/plan.txt");
  for (const kind of ["judge", "close", "stop"]) {
    let finish = () => {};
    const sent = refusal(
      ask(session, "PUT", "/copy/files?path=work", (stream) => {
        stream.on("error", () => {});
        stream.write(headLine(head));
        stream.write(kind === "judge" ? "pl" : "xx");
        finish = () => {
          stream.write("an");
          stream.end(headLine({ last: true, all: [head] }));
        };
      }),
    );
    let send = () => {};
    const asked = refusal(
      ask(session, "POST", "/runs", (stream) => {
        stream.write("{");
        send = () => stream.end('"line":"true"}');
      }),
    );
    // Asked after both, so both have reached the computer.
    await listed(session);
    if (kind === "stop") await askJson(session, "POST", "/stop");
    else await t.close(kind === "judge");
    finish();
    if (kind === "judge") {
      expect(await sent).toBe("It was not refused.");
      await t.answer();
    } else {
      if (kind === "close") await t.answer(changedThere);
      expect(await sent).not.toBe("It was not refused.");
    }
    send();
    if (kind === "judge") await asked;
    else
      expect(await asked).toMatchObject({
        status: 409,
        message: kind === "stop" ? STOPPED_WORDS : expect.stringContaining("Do not try again"),
      });
    expect(NodeFS.readFileSync(path, "utf8")).toBe("plan");
    expect((await stateOf(session)).runs.some((one) => one.id === id)).toBe(kind !== "stop");
    if (kind === "close") expect(await t.yes()).toEqual({});
  }
});
