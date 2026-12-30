// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * The Mate's end of a computer's link: `computer attach`, run by the computer over ssh. Its stdin and
 * stdout are the link; the Mate's own service reaches the computer through the socket it serves, for as
 * long as the link holds, and nothing else in the container does (`ownWork.ts`).
 *
 * @module computer/attach
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import type * as NodeStream from "node:stream";

import { isComputerKey } from "@t3tools/shared/computerKey";

import { askJson, endComputer, sendAway } from "./client.ts";
import { decidedKeys, decidedOn, endKey, endYesOf, isLetIn } from "./entry.ts";
import { readWork, isOwnWork, refusedWork } from "./ownWork.ts";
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
  NOT_THEIR_WORK,
  refusalWords,
  NOT_OWN_WORK,
  NOT_OWN_WORK_WORDS,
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

/** One of them by its id, which may be anything a caller sent: never a path out of the folder. */
export const keptComputer = (paths: ComputerPaths, id: string): KeptComputer => {
  if (NodePath.basename(id) !== id) return undefined;
  let names: ReadonlyArray<string>;
  try {
    names = NodeFS.readdirSync(paths.dir);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "unreadable";
  }
  return names.includes(`${id}.json`) ? readComputerRecord(paths.record(id)) : undefined;
};

/** Reads them all each time; one whose record can't be read any more stays as it was last read. */
export const makeKeptReader = (paths: ComputerPaths): (() => KeptComputers) => {
  let last: ReadonlyArray<ComputerRecord> = [];
  return () => {
    const read = readComputerRecords(paths);
    const unread = read.unreadable
      ? last.filter(({ id }) => keptComputer(paths, id) === "unreadable")
      : [];
    last = keptComputers([...read.computers, ...unread]).computers;
    return { ...read, computers: last };
  };
};

/** Whose each of the Mate's computers is, and whose each key let in, which may have no computer yet. */
export const computersOfPeople = (
  paths: ComputerPaths,
): ReadonlyArray<Pick<ComputerRecord, "id" | "person">> => [
  ...readComputerRecords(paths).computers,
  ...decidedKeys(paths).flatMap(({ key, decided }) =>
    isLetIn(decided) ? [{ id: key, person: decided.person }] : [],
  ),
];

/** The person of one of `computersOfPeople` is no longer the Mate's: it ends with them, and no other person's yes does. */
export const leaveWithPerson = async (
  paths: ComputerPaths,
  { id, person }: Pick<ComputerRecord, "id" | "person">,
): Promise<void> => {
  if (isComputerKey(id)) endYesOf(paths, id, person);
  else await sendAway(paths, id);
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

/** Whether the person took this computer away after they let its key in: the later word holds. */
export const endedSince = (paths: ComputerPaths, id: string, at: number): boolean => {
  try {
    return NodeFS.statSync(paths.ended(id)).mtimeMs > at;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== "ENOENT";
  }
};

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

export function computerPerson(record: KeptComputer) {
  if (!record || record === "unreadable") return null;
  return record.person ?? null;
}

/**
 * What to keep of a computer that is here now. With a key of its own it is `person`'s, who let that key
 * in. Over a VPN, claimed it is `person`'s, who owns the Mate; come back, still the one's it was.
 * Nothing to write over a file that cannot be read just now: it may name its person.
 */
export const arrived = (
  hello: Hello,
  computer: ComputerRecord["computer"],
  before: KeptComputer,
  person: string | null | undefined,
  entry?: HostState["entry"],
): ComputerRecord | undefined => {
  const key = entry === undefined ? {} : entry.waiting ? { offers: entry.key } : { key: entry.key };
  const whose = person === undefined ? {} : { person };
  if (hello.claim) return { id: hello.id, computer, ...whose, ...key };
  if (before === undefined || before === "unreadable") return undefined;
  if (!("key" in key)) return { ...before, computer, ...key };
  const { offers: _, ...kept } = before;
  return { ...kept, computer, ...whose, ...key };
};

/**
 * Where the link's bytes go out. Node writes to a piped `process.stdout` until it is all taken, and
 * reads nothing meanwhile: with a big file on its way in each direction both ends would wait for the
 * other for good.
 */
export const linkOut = (): NodeStream.Writable => new NodeNet.Socket({ fd: 1, readable: false });

/**
 * Serves the link until it ends; resolves with how to exit. A computer is the person's who let its key
 * in, and one over a VPN `owner`'s, as HQ named them when it was claimed. Once somebody else is named, it
 * leaves; so does one whose key nobody let in, or was taken back. `who` says who opened a
 * connection to the socket.
 */
export const attach = async (
  hello: Hello,
  paths: ComputerPaths,
  owner: () => string | null | undefined,
  input: NodeStream.Readable,
  output: NodeStream.Writable,
  who = readWork,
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
    const refuse = (body: unknown) => {
      if (stream.closed || stream.destroyed) return;
      stream.resume();
      stream.respond({ ":status": NOT_OWN_WORK });
      stream.end(JSON.stringify(body));
    };
    const connection = stream.session?.socket;
    if (!connection) return refuse(NOT_OWN_WORK_WORDS);
    void who(paths.stateDir, connection).then(
      (work) => {
        if (stream.closed || stream.destroyed) return;
        if (!work || !isOwnWork(work.cgroup)) return refuse(NOT_OWN_WORK_WORDS);
        const kept = readComputerRecord(paths.record(hello.id));
        const denied = refusedWork(paths.stateDir, work, computerPerson(kept));
        if (denied)
          return refuse({
            error: NOT_THEIR_WORK,
            why: denied.why,
            message: refusalWords(computer.name, denied.why, denied.active),
          });
        forward(session, stream, headers);
      },
      () => refuse(NOT_OWN_WORK_WORDS),
    );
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
  const own = entry === undefined || entry.waiting ? undefined : entry.key;
  const yes = own === undefined ? undefined : decidedOn(paths, own);
  // Only a key somebody took back sends it away for good.
  if (yes === "ended") endComputer(paths, hello.id);
  if (own !== undefined && !isLetIn(yes)) return leave();
  if (own !== undefined && isLetIn(yes) && endedSince(paths, hello.id, yes.at)) {
    // It was away then, and nobody could know that the key let in just before is its own.
    endKey(paths, own);
    return leave();
  }
  // Before the record is there: from then on an end is a new one.
  if (hello.claim) NodeFS.rmSync(paths.ended(hello.id), { force: true });
  const record = arrived(hello, computer, before, isLetIn(yes) ? yes.person : claimedFor, entry);
  if (record !== undefined) writeComputerRecord(paths, record);
  const person = record?.person;
  // Read after the record is there: a hand-over from now on finds it, one before shows here.
  const owns = owner();
  if (person !== undefined && owns !== undefined && owns !== person) {
    if (own !== undefined) endYesOf(paths, own, person);
    endComputer(paths, hello.id);
    return leave();
  }
  const still = own === undefined ? undefined : decidedOn(paths, own);
  // Taken back while the record was written, and whoever did found no record to end.
  if (still === "ended") endComputer(paths, hello.id);
  if (own !== undefined && !isLetIn(still)) return leave();
  // Ended while the record was written: it is not back.
  if (!hello.claim && wasEnded(paths, hello.id)) {
    NodeFS.rmSync(paths.record(hello.id), { force: true });
    return leave();
  }

  // The first question tells the computer that it was kept; the next ones come later.
  if (!session.destroyed) session.ping(() => {});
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
