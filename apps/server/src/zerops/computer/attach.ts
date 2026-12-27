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
import * as NodeNet from "node:net";
import type * as NodeStream from "node:stream";

import { askJson, endComputer } from "./client.ts";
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
  watchLink,
  WINDOW,
} from "./wire.ts";

const ENDED_LOOK_MS = 20_000;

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
 * project's Mate never judges it, and one whose record is gone or cannot be read leaves for good only
 * when its connection was `ended`: a Mate in a new container has lost its records, not its computers.
 */
export const admit = (
  hello: Hello,
  project: string,
  kept: KeptComputer,
  ended: boolean,
): number => {
  if (hello.project !== project) return ATTACH_ELSEWHERE;
  if (hello.claim) return 0;
  if (kept === undefined && ended) return ATTACH_FORGOTTEN;
  return kept === undefined || kept === "unreadable" ? ATTACH_ELSEWHERE : 0;
};

/** Whether this computer's connection was ended here, which is kept beside the records. */
export const wasEnded = (paths: ComputerPaths, id: string): boolean =>
  NodeFS.existsSync(paths.ended(id));

export const writeComputerRecord = (paths: ComputerPaths, record: ComputerRecord) => {
  const file = paths.record(record.id);
  NodeFS.writeFileSync(`${file}.new`, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
  NodeFS.renameSync(`${file}.new`, file);
};

/** Whom HQ last named this Mate's owner, from what the Mate keeps of it: `null` for nobody. */
export const ownerKept = (stateDir: string): string | null | undefined => {
  try {
    const kept = JSON.parse(NodeFS.readFileSync(`${stateDir}/link-values.json`, "utf8")) as {
      readonly owner?: { readonly userId?: string | null };
    };
    return kept.owner?.userId;
  } catch {
    return undefined;
  }
};

/**
 * What to keep of a computer that is here now: claimed, it is `owner`'s; come back, still its person's.
 * Nothing to write over a file that cannot be read just now: it may name its person.
 */
export const arrived = (
  hello: Hello,
  computer: ComputerRecord["computer"],
  before: KeptComputer,
  owner: string | null | undefined,
  entry?: HostState["entry"],
): ComputerRecord | undefined => {
  const key = entry === undefined || entry.waiting ? {} : { key: entry.key };
  if (hello.claim) {
    return { id: hello.id, computer, ...(owner === undefined ? {} : { person: owner }), ...key };
  }
  return before === undefined || before === "unreadable"
    ? undefined
    : { ...before, computer, ...key };
};

/**
 * Where the link's bytes go out. Node writes to a piped `process.stdout` until it is all taken, and
 * reads nothing meanwhile: with a big file on its way in each direction both ends would wait for the
 * other for good.
 */
export const linkOut = (): NodeStream.Writable => new NodeNet.Socket({ fd: 1, readable: false });

/**
 * Serves the link until it ends; resolves with how to exit. A claimed computer is `owner`'s, as HQ
 * named them when it came; one that comes back is still its person's. Once somebody else is named, it leaves.
 */
export const attach = async (
  hello: Hello,
  paths: ComputerPaths,
  owner: () => string | null | undefined,
  input: NodeStream.Readable,
  output: NodeStream.Writable,
): Promise<number> => {
  const claimedFor = hello.claim ? owner() : undefined;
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
  const { computer, entry } = await askJson<HostState>(session, "GET", "/state");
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
  const before = readComputerRecord(paths.record(hello.id));
  const leave = () => {
    session.destroy();
    NodeFS.rmSync(socket, { force: true });
    return wasEnded(paths, hello.id) ? ATTACH_FORGOTTEN : ATTACH_ELSEWHERE;
  };
  // Forgotten while its link came up: it stays forgotten.
  if (!hello.claim && before === undefined) return leave();
  // Before the record is there: from then on an end is a new one.
  if (hello.claim) NodeFS.rmSync(paths.ended(hello.id), { force: true });
  const record = arrived(hello, computer, before, claimedFor, entry);
  if (record !== undefined) writeComputerRecord(paths, record);
  const person = record?.person;
  // Read after the record is there: a hand-over from now on finds it, one before shows here.
  const owns = owner();
  if (person !== undefined && owns !== undefined && owns !== person) {
    endComputer(paths, hello.id);
    return leave();
  }
  // Ended while the record was written: it is not back.
  if (!hello.claim && wasEnded(paths, hello.id)) {
    NodeFS.rmSync(paths.record(hello.id), { force: true });
    return leave();
  }

  const unwatch = watchLink(session, link, () => session.destroy());
  const look = setInterval(() => {
    // It was forgotten while it did not answer; it leaves now that it does.
    if (wasEnded(paths, hello.id)) askJson(session, "POST", "/forget").catch(() => {});
  }, ENDED_LOOK_MS);
  await ended;
  unwatch();
  clearInterval(look);
  if (NodeFS.existsSync(socket) && NodeFS.statSync(socket).ino === mine) {
    NodeFS.rmSync(socket, { force: true });
  }
  return 0;
};
