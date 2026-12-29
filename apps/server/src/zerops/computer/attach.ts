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

import { isComputerKey } from "@t3tools/shared/computerKey";

import { askJson, endComputer, sendAway } from "./client.ts";
import { decidedKeys, decidedOn, endKey, endYesOf, isLetIn } from "./entry.ts";
import {
  addressesKept,
  claimConnection,
  claimsKept,
  isOwnKeyAddress,
  entriesKept,
  type Entry,
  type EntryWay,
  keepAddress,
  noteEntry,
  watchEntries,
} from "./entries.ts";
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
  ATTACH_ENTERED,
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
const LOOK_FOR_ENTRIES_MS = 5;
/** A connector may still end one connection as it makes the next. */
const STANDING_WAIT_MS = 3_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Says at the computer who came, and how `attach` ends then. */
const entered = (paths: ComputerPaths, id: string, entry: Entry, now: boolean): number => {
  NodeFS.writeFileSync(paths.closed(id), JSON.stringify(entry));
  const { at, way } = entry;
  NodeFS.writeSync(2, `${JSON.stringify({ entered: { at, way, ...(now ? { now } : {}) } })}\n`);
  return ATTACH_ENTERED;
};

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
 * leaves; so does one whose key nobody let in, or was taken back.
 */
export const attach = async (
  hello: Hello,
  paths: ComputerPaths,
  owner: () => string | null | undefined,
  input: NodeStream.Readable,
  output: NodeStream.Writable,
): Promise<number> => {
  const claimedFor = hello.claim ? owner() : undefined;
  NodeFS.mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
  let came: Entry | undefined;
  let close = () => {};
  const comes = (entry: Entry) => {
    if (came !== undefined) return;
    came = entry;
    close();
  };
  const watcher = await watchEntries({
    everyMs: LOOK_FOR_ENTRIES_MS,
    computers: () => addressesKept(paths),
    onlyComputers: (address) => isOwnKeyAddress(paths, address),
    entered: comes,
    // Nobody hears who comes: the computer dials again, and is heard by the next watcher.
    deaf: () => process.exit(1),
  });
  // Exactly one connection is nobody else's: the one this link came by. From the connector's own key
  // there may be more, left standing by links that lost their network.
  const strangers = () => {
    const all = watcher.standing(claimsKept(paths));
    const rest = all.filter(({ from }) => !isOwnKeyAddress(paths, from));
    return rest.length < all.length
      ? { rest, own: undefined }
      : { rest: rest.slice(1), own: rest[0] };
  };
  // Since the computer's person last read who was here.
  const { last } = entriesKept(paths);
  if (last !== undefined && last.at !== hello.knows) {
    // The connector may leave this connection standing for minutes: it is nobody inside.
    const { rest, own } = strangers();
    if (own !== undefined && rest.length === 0) claimConnection(paths, own.key);
    watcher.stop();
    return entered(paths, hello.id, last, false);
  }
  let { rest: others, own: own1 } = strangers();
  for (const since = Date.now(); others.length > 0 && Date.now() - since < STANDING_WAIT_MS;) {
    await pause(200);
    ({ rest: others, own: own1 } = strangers());
  }
  const stands: EntryWay | undefined =
    others.length > 0
      ? others.some(({ web }) => web)
        ? "web"
        : "ssh"
      : entriesKept(paths).open > 0
        ? "mate-terminal"
        : watcher.editing()
          ? "vscode"
          : undefined;
  if (stands !== undefined) {
    watcher.stop();
    return entered(
      paths,
      hello.id,
      { ...(last ?? noteEntry(paths, { at: Date.now(), way: stands })), way: stands },
      true,
    );
  }
  if (own1 !== undefined) {
    claimConnection(paths, own1.key);
    keepAddress(paths, own1.from);
  }
  /** After the cut, which waits for nothing. */
  const cutBy = async (entry: Entry): Promise<number> => {
    noteEntry(paths, entry);
    // The server notes the same visit by its own watcher: one of the two times stays.
    await pause(100);
    return entered(paths, hello.id, entriesKept(paths).last ?? entry, false);
  };
  if (came !== undefined) return cutBy(came);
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
  const socket = paths.socket(hello.id);
  const callers = new Set<NodeHttp2.ServerHttp2Session>();
  close = () => {
    link.destroy();
    session.destroy();
    NodeFS.rmSync(socket, { force: true });
    for (const caller of callers) caller.destroy();
    if (process.env["MATE_ENTRIES_LOG"] !== undefined || NodeFS.existsSync("/tmp/b23-log")) {
      NodeFS.appendFileSync("/tmp/b23-cuts.log", `${String(Date.now())} ${JSON.stringify(came)}\n`);
    }
  };
  const { computer, entry } = await askJson<HostState>(session, "GET", "/state").catch((error) => {
    if (came === undefined) throw error;
    return {} as HostState;
  });
  if (came !== undefined) return cutBy(came);

  const server = NodeHttp2.createServer({ settings: { initialWindowSize: WINDOW } });
  server.on("session", (caller) => {
    callers.add(caller);
    caller.on("close", () => callers.delete(caller));
  });
  server.on("stream", (stream, headers) => {
    stream.on("error", () => {});
    // The Mate's own server, before it opens a terminal: it waits until the computer is out of reach.
    if (headers[":path"]?.startsWith("/entered/") === true) {
      came ??= { at: Date.now(), way: headers[":path"].slice("/entered/".length) as EntryWay };
      link.destroy();
      session.destroy();
      stream.respond({ ":status": 200 });
      stream.end("true", () => setTimeout(close, 20));
      return;
    }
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
    watcher.stop();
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
  if (own !== undefined && own1 !== undefined) keepAddress(paths, own1.from, true);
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

  NodeFS.rmSync(paths.closed(hello.id), { force: true });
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
  if (came !== undefined) return cutBy(came);
  watcher.stop();
  return 0;
};
