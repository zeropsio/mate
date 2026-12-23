// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The Mate's end of a computer's link: `computer attach`, run by the computer over ssh. Its stdin and
 * stdout are the link; everything else in the container reaches the computer through the socket it
 * serves, for as long as the link holds.
 *
 * @module computer/attach
 */
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import type * as NodeStream from "node:stream";

import { askJson } from "./client.ts";
import {
  type ComputerPaths,
  type ComputerRecord,
  decodeComputerRecord,
  type KeptComputer,
  keptComputers,
  type KeptComputers,
} from "./record.ts";
import {
  ATTACH_ELSEWHERE,
  ATTACH_FORGOTTEN,
  forward,
  type Hello,
  type HostState,
  SESSION_WINDOW,
  socketOf,
  WINDOW,
} from "./wire.ts";

const PING_EVERY_MS = 20_000;
const PING_ANSWER_MS = 15_000;

export const readComputerRecord = (file: string): KeptComputer => {
  try {
    return decodeComputerRecord(NodeFS.readFileSync(file, "utf8")) ?? "unreadable";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "unreadable";
  }
};

/** Every computer this Mate keeps. */
export const readComputerRecords = (paths: ComputerPaths): KeptComputers => {
  let names: ReadonlyArray<string>;
  try {
    names = NodeFS.readdirSync(paths.dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      return { computers: [], unreadable: true };
    }
    names = [];
  }
  return keptComputers(
    names
      .filter((name) => name.endsWith(".json"))
      .map((name) => readComputerRecord(paths.record(name.slice(0, -".json".length)))),
  );
};

/**
 * Whether this computer is let in, by what is kept under its id: 0, or how `attach` ends. Another
 * project's Mate never judges it, and a record that cannot be read is no reason to send it away for
 * good.
 */
export const admit = (hello: Hello, project: string, kept: KeptComputer): number => {
  if (hello.project !== project) return ATTACH_ELSEWHERE;
  if (hello.claim) return 0;
  if (kept === "unreadable") return ATTACH_ELSEWHERE;
  return kept === undefined ? ATTACH_FORGOTTEN : 0;
};

export const writeComputerRecord = (paths: ComputerPaths, record: ComputerRecord) => {
  const file = paths.record(record.id);
  NodeFS.writeFileSync(`${file}.new`, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  NodeFS.renameSync(`${file}.new`, file);
};

/** Serves the link until it ends; resolves with how to exit. */
export const attach = async (
  hello: Hello,
  paths: ComputerPaths,
  input: NodeStream.Readable,
  output: NodeStream.Writable,
): Promise<number> => {
  const link = await socketOf(input, output);
  const session = NodeHttp2.connect("http://computer", {
    createConnection: () => link,
    settings: { initialWindowSize: WINDOW },
  });
  const ended = new Promise<void>((resolve) => {
    session.on("error", () => resolve());
    session.on("close", resolve);
  });
  session.once("connect", () => session.setLocalWindowSize(SESSION_WINDOW));
  const { computer } = await askJson<HostState>(session, "GET", "/state");
  NodeFS.mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
  const socket = paths.socket(hello.id);

  const server = NodeHttp2.createServer({ settings: { initialWindowSize: WINDOW } });
  server.on("stream", (stream, headers) => {
    stream.on("error", () => {});
    forward(session, stream, headers);
  });
  server.on("sessionError", () => {});
  // The newest link is the computer's: an older one that has not noticed its end yet loses its name.
  NodeFS.rmSync(socket, { force: true });
  await new Promise<void>((resolve) => server.listen(socket, resolve));
  NodeFS.chmodSync(socket, 0o600);
  const mine = NodeFS.statSync(socket).ino;
  // After the socket is there: whoever waits for this computer wakes at the record and finds the link.
  writeComputerRecord(paths, { id: hello.id, computer });

  const ping = setInterval(() => {
    const silent = setTimeout(() => session.destroy(), PING_ANSWER_MS);
    if (session.destroyed) return;
    session.ping((error) => {
      clearTimeout(silent);
      if (error !== null) session.destroy();
    });
  }, PING_EVERY_MS);
  await ended;
  clearInterval(ping);
  if (NodeFS.existsSync(socket) && NodeFS.statSync(socket).ino === mine) {
    NodeFS.rmSync(socket, { force: true });
  }
  return 0;
};
