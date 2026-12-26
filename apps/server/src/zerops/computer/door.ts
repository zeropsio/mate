// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off globalTimers:off
/**
 * The Mate's end of a computer that comes over its public address: a WebSocket whose first frame
 * says so, before anything of a browser's starts. Inside it both ends speak TLS with a key of their
 * own (`pair.ts`); once the computer's is one this Mate lets in, today's `computer attach` is started
 * and the bytes pass. A stranger costs one handshake: no process, and nothing written.
 *
 * Which keys are let in is files beside the records: `<id>.key` for one that is, `<id>.gone` for one
 * that was forgotten. Forgetting takes the first away and leaves the second (`shutOut`), whichever
 * way it is done, so a computer hears "forgotten" from its Mate or not at all.
 *
 * @module computer/door
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeStream from "node:stream";
import * as NodeTls from "node:tls";

import {
  AHEAD,
  type Answered,
  type Asking,
  computerId,
  digestOf,
  type Identity,
  makeIdentity,
  peerDigest,
  readLine,
  TLS_OPTIONS,
} from "./pair.ts";
import { type ComputerPaths, computerPaths } from "./record.ts";
import { ATTACH_FORGOTTEN, encodeHello, socketOf } from "./wire.ts";

const PROVE_MS = 5_000;
const STRANGERS = 8;
const LINKS = 8;
const FRAME_BYTES = 1024 * 1024;
const TOLD_CHARS = 64;
const INVITED_MS = 10 * 60_000;

const digestOfCode = (code: string) => NodeCrypto.createHash("sha256").update(code).digest("hex");
const keyFile = (paths: ComputerPaths, id: string) => `${paths.dir}/${id}.key`;
const goneFile = (paths: ComputerPaths, id: string) => `${paths.dir}/${id}.gone`;
const invites = (paths: ComputerPaths) => `${paths.dir}/invites`;

/** The Mate's own key, made when the first computer is invited; a rebuilt container has another. */
export const mateIdentity = (paths: ComputerPaths): Identity => {
  const file = `${paths.dir}/mate.identity`;
  if (!NodeFS.existsSync(file)) {
    NodeFS.mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
    const next = `${file}.${process.pid}`;
    NodeFS.writeFileSync(next, JSON.stringify(makeIdentity()), { mode: 0o600 });
    try {
      // Whoever was first keeps theirs: a computer already knows the Mate by it.
      NodeFS.linkSync(next, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    NodeFS.rmSync(next, { force: true });
  }
  return JSON.parse(NodeFS.readFileSync(file, "utf8")) as Identity;
};

/** A code that lets one computer in; only its digest is kept. */
export const invite = (paths: ComputerPaths): string => {
  const dir = invites(paths);
  NodeFS.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of NodeFS.readdirSync(dir)) {
    const file = `${dir}/${name}`;
    const made = NodeFS.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (Date.now() - made > INVITED_MS) NodeFS.rmSync(file, { force: true });
  }
  const code = NodeCrypto.randomBytes(32).toString("base64url");
  NodeFS.writeFileSync(`${dir}/${digestOfCode(code)}`, "", { mode: 0o600 });
  return code;
};

/**
 * Spends a code on a key. Its file takes the key's id into its name in one step, so two computers
 * never share one, and the key it was spent on may bring it again after a cut.
 */
const spend = (paths: ComputerPaths, code: string, id: string): "fresh" | "again" | undefined => {
  const file = `${invites(paths)}/${digestOfCode(code)}`;
  const spent = `${file}.${id}`;
  const good = (name: string) => {
    const made = NodeFS.statSync(name, { throwIfNoEntry: false })?.mtimeMs;
    return made !== undefined && Date.now() - made <= INVITED_MS;
  };
  if (good(spent)) return "again";
  if (!good(file)) return undefined;
  try {
    NodeFS.renameSync(file, spent);
    return "fresh";
  } catch {
    return undefined;
  }
};

/** Whether this key is let in now; read at each look, so a forgotten one is out at once. */
export const letIn = (paths: ComputerPaths, id: string): boolean =>
  NodeFS.existsSync(keyFile(paths, id));

/** The one way a key is out again. */
export const shutOut = (paths: ComputerPaths, id: string): void => {
  try {
    NodeFS.renameSync(keyFile(paths, id), goneFile(paths, id));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
};

export const judge = (
  paths: ComputerPaths,
  project: string,
  id: string,
  asking: Asking,
): Answered => {
  if (asking.project !== project) return "elsewhere";
  if (letIn(paths, id)) return "linked";
  const gone = NodeFS.existsSync(goneFile(paths, id));
  const spent = asking.code === undefined ? undefined : spend(paths, asking.code, id);
  if (spent === "fresh" || (spent === "again" && !gone)) {
    NodeFS.writeFileSync(keyFile(paths, id), "", { mode: 0o600 });
    NodeFS.rmSync(goneFile(paths, id), { force: true });
    return "linked";
  }
  return gone ? "forgotten" : "unknown";
};

const askingOf = (line: unknown): Asking | undefined => {
  if (typeof line !== "object" || line === null) return undefined;
  const { project, code } = line as Record<string, unknown>;
  if (typeof project !== "string" || project.length > 100) return undefined;
  if (code !== undefined && (typeof code !== "string" || code.length > 100)) return undefined;
  return { project, code };
};

/** The WebSocket as the server has it. */
export interface Caller {
  /** The next frames; throws once it is closed. */
  readonly pull: () => Promise<ReadonlyArray<string | Uint8Array>>;
  readonly write: (chunk: Uint8Array) => Promise<void>;
}

export interface DoorOptions {
  readonly paths: ComputerPaths;
  readonly project: string;
  /** Starts `computer attach` for this computer. */
  readonly attach: (
    hello: string,
  ) => NodeChildProcess.ChildProcessByStdio<NodeStream.Writable, NodeStream.Readable, null>;
  readonly said: (words: string) => void;
}

/** The frames as two pipes, neither of which holds more than its bound. */
const pipesOf = (caller: Caller) => {
  let sent = 0;
  let got = 0;
  let ended = false;
  let wake = () => {};
  const output = new NodeStream.Writable({
    highWaterMark: FRAME_BYTES,
    write: (chunk: Buffer, _encoding, done) => {
      const pass = async () => {
        while (!ended && sent - got > AHEAD) await new Promise<void>((resolve) => (wake = resolve));
        if (ended) throw new Error("The computer is gone.");
        sent += chunk.length;
        await caller.write(chunk);
      };
      pass().then(() => done(), done);
    },
  });
  const input = new NodeStream.PassThrough({ highWaterMark: FRAME_BYTES });
  const end = () => {
    ended = true;
    wake();
    input.destroy();
    output.destroy();
  };
  input.on("error", () => {});
  output.on("error", () => {});
  input.on("close", () => {
    ended = true;
    wake();
  });
  const read = async () => {
    while (!ended) {
      for (const frame of await caller.pull()) {
        if (typeof frame === "string") {
          const told: unknown = frame.length > TOLD_CHARS ? undefined : JSON.parse(frame);
          const now = (told as { got?: unknown } | undefined)?.got;
          // Only ever forward, and never past what was sent: nothing it says opens the bound.
          if (typeof now !== "number" || !(now >= got && now <= sent)) return;
          got = now;
          wake();
          continue;
        }
        if (frame.length > FRAME_BYTES) return;
        if (ended) return;
        if (!input.write(frame)) {
          await new Promise<void>((resolve) => {
            input.once("drain", resolve);
            input.once("close", resolve);
          });
        }
      }
    }
  };
  void read().then(end, end);
  return { input, output, end };
};

export const makeDoor = (options: DoorOptions) => {
  const { paths, project } = options;
  let strangers = 0;
  /** Of each computer its newest link, which is the only one. */
  const links = new Map<string, { readonly end: () => Promise<void> }>();

  const greet = async (caller: Caller, signal: AbortSignal): Promise<void> => {
    if (strangers >= STRANGERS) return;
    strangers += 1;
    let stranger = true;
    const known = () => {
      if (stranger) strangers -= 1;
      stranger = false;
    };
    const pipes = pipesOf(caller);
    const late = setTimeout(() => pipes.end(), PROVE_MS);
    signal.addEventListener("abort", pipes.end, { once: true });
    try {
      // A real socket under TLS: Node fails an assertion of its own, and with it the whole Mate,
      // when a stream that is none ends in the middle of a write.
      const raw = await socketOf(pipes.input, pipes.output);
      const socket = new NodeTls.TLSSocket(raw, {
        ...TLS_OPTIONS,
        // Also of a Mate that invited nobody: by it a computer sees that this is another one.
        ...mateIdentity(paths),
        isServer: true,
        requestCert: true,
      });
      socket.on("error", () => pipes.end());
      raw.on("close", () => socket.destroy());
      const line = await readLine(socket);
      const key = peerDigest(socket);
      const asking = askingOf(line);
      if (key === undefined || asking === undefined) return;
      const id = computerId(key);
      let answer = judge(paths, project, id, asking);
      if (answer === "linked" && !links.has(id) && links.size >= LINKS) answer = "busy";
      if (answer !== "linked") {
        options.said(`a computer was answered ${answer}`);
        await new Promise<void>((resolve) => socket.end(`${JSON.stringify(answer)}\n`, resolve));
        // Its last word is on the way: the computer closes once it has read it.
        await Promise.race([
          new Promise<void>((resolve) => pipes.input.once("close", resolve)),
          new Promise<void>((resolve) => setTimeout(resolve, 1_000)),
        ]);
        return;
      }
      clearTimeout(late);
      known();
      await link(id, socket, pipes);
    } catch {
      // It was cut, or was no computer.
    } finally {
      clearTimeout(late);
      known();
      signal.removeEventListener("abort", pipes.end);
      pipes.end();
    }
  };

  const link = async (
    id: string,
    socket: NodeTls.TLSSocket,
    pipes: { readonly end: () => void },
  ) => {
    const older = links.get(id);
    let over = () => {};
    const ended = new Promise<void>((resolve) => (over = resolve));
    let child: ReturnType<DoorOptions["attach"]> | undefined;
    let replaced = false;
    const mine = {
      end: () => {
        replaced = true;
        pipes.end();
        child?.kill("SIGKILL");
        return ended;
      },
    };
    links.set(id, mine);
    try {
      await older?.end();
      if (replaced || socket.destroyed) return;
      socket.write(`${JSON.stringify("linked" satisfies Answered)}\n`);
      // Without a record this is its first time here, or the first one was cut before it was written.
      const claim = !NodeFS.existsSync(paths.record(id));
      const started = options.attach(encodeHello({ project, id, claim, keyed: true }));
      child = started;
      const since = Date.now();
      options.said(`computer ${id.slice(0, 6)} linked, attach is ${started.pid}`);
      const code = await new Promise<number | null>((resolve) => {
        started.on("error", () => resolve(null));
        started.on("close", resolve);
        started.stdin.on("error", () => {});
        socket.on("close", () => {
          started.stdin.destroy();
          // It ends with its input; one that does not is no computer's any more.
          setTimeout(() => started.kill("SIGKILL"), PROVE_MS).unref();
        });
        socket.pipe(started.stdin);
        started.stdout.pipe(socket);
      });
      if (code === ATTACH_FORGOTTEN) shutOut(paths, id);
      options.said(
        `computer ${id.slice(0, 6)} ${replaced ? "came again" : "is gone"} after ${Math.round((Date.now() - since) / 1000)} s, attach ${code}`,
      );
    } finally {
      if (links.get(id) === mine) links.delete(id);
      over();
    }
  };

  return { greet };
};

const doors = new Map<string, ReturnType<typeof makeDoor>>();
/** This server's door: one, so a computer's newest link finds its older one. */
export const computerDoor = (baseDir: string, project: string) => {
  const kept = doors.get(baseDir);
  if (kept !== undefined) return kept;
  const door = makeDoor({
    paths: computerPaths(baseDir),
    project,
    attach: (hello) =>
      NodeChildProcess.spawn(
        process.execPath,
        [process.argv[1] ?? "", "computer", "--", "attach", hello],
        { stdio: ["pipe", "pipe", "ignore"] },
      ),
    said: (words) => console.log(`[computer door] ${words}`),
  });
  doors.set(baseDir, door);
  return door;
};

/** What a computer is told of its Mate when it is set up over the public address. */
export const wayTo = (paths: ComputerPaths, address: string) => ({
  address,
  mate: digestOf(mateIdentity(paths)),
});
