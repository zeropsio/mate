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

import { watchDoor } from "./watch.ts";
import { ask, askJson, ComputerAnswer, endComputer, sendAway, type Session } from "./client.ts";
import { decidedKeys, decidedOn, endKey, endYesOf, isLetIn, savedAddresses } from "./entry.ts";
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
  type DoorClosing,
  type DoorHere,
  type Hello,
  type HostState,
  NOT_THEIR_WORK,
  refusalWords,
  NOT_OWN_WORK,
  CANNOT_CHECK_WORDS,
  DOOR_WORDS,
  NOT_OWN_WORK_WORDS,
  SESSION_WINDOW,
  socketOf,
  UPDATE_WORDS,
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
  watchPath?: string,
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
        void door
          .pass(stream, headers)
          .catch(() => stream.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR));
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
  const door = followDoor(session, paths, hello.id, own, watchPath);
  const unwatch = watchLink(session, link, () => session.destroy());
  const look = setInterval(() => {
    // It was forgotten while it did not answer; it leaves now that it does.
    if (wasEnded(paths, hello.id)) askJson(session, "POST", "/forget").catch(() => {});
    door.look();
  }, ENDED_LOOK_MS);
  await ended;
  door.stop();
  unwatch();
  clearInterval(look);
  if (NodeFS.existsSync(socket) && NodeFS.statSync(socket).ino === mine) {
    NodeFS.rmSync(socket, { force: true });
  }
  return 0;
};

export const closingPath = (event: DoorClosing) =>
  "/door/closing?said=" + Buffer.from(JSON.stringify(event)).toString("base64url");

export async function* doorStates(session: Session, path: string) {
  const stream = await ask(session, "GET", path);
  stream.setEncoding("utf8");
  let rest = "";
  for await (const chunk of stream) {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line) as DoorHere;
  }
}

/** What this end answers for a connector from before the door: it holds that computer back itself. */
export const HELD_BACK = "held back";
/** How often the Mate asks whether the door is in force while only such connectors are here. */
export const FORCE_ASKED_MS = 5 * 60_000;
/** The Mate may hear that much later that it is. */
const FORCE_HEARD_MS = FORCE_ASKED_MS + 60_000;

export const markTooOld = (paths: ComputerPaths, id: string, tooOld: boolean) => {
  const kept = readComputerRecord(paths.record(id));
  if (!kept || kept === "unreadable" || (kept.tooOld === true) === tooOld) return;
  const { tooOld: _, ...record } = kept;
  writeComputerRecord(paths, tooOld ? { ...record, tooOld } : record);
};

const COUNTING_MS = 250;
const READ_MS = 500;
/** As long as the computer itself holds a begin while it asks who came in. */
const ASKS_MS = 20_000;
/** How long the watcher may take to answer whoever guards the door by it, and how often it is asked. */
const GUARD_READ_MS = 5_000;
const GUARD_LOOK_MS = 10_000;

/** The ping follows the bytes whose writes completed. All uploads share what the line can take in a second. */
const pace = (session: Session) => {
  let allowance = 256 * 1024;
  let outstanding = 0;
  let written = 0;
  let pinging = false;
  let started = 0;
  let delivered = 0;
  let room = Promise.withResolvers<void>();
  const measure = () => {
    if (pinging || !written || session.destroyed || session.closed) return;
    const bytes = written;
    written = 0;
    pinging = true;
    session.ping((error) => {
      if (error) return session.destroy();
      outstanding -= bytes;
      delivered += bytes;
      if (delivered >= allowance || !outstanding) {
        const now = performance.now();
        allowance = Math.max(
          64 * 1024,
          Math.min(WINDOW, Math.floor((delivered * 1000) / Math.max(now - started, 1))),
        );
        started = now;
        delivered = 0;
      }
      pinging = false;
      room.resolve();
      room = Promise.withResolvers<void>();
      measure();
    });
  };
  session.once("close", () => room.resolve());
  return {
    get room() {
      return outstanding >= allowance ? room.promise : undefined;
    },
    write(to: NodeHttp2.ClientHttp2Stream, bytes: Buffer) {
      const part = bytes.subarray(0, allowance - outstanding);
      if (!outstanding) started = performance.now();
      outstanding += part.length;
      to.write(part, () => {
        written += part.length;
        measure();
      });
      return part.length;
    },
  };
};

const followDoor = (
  session: Session,
  paths: ComputerPaths,
  id: string,
  key: string | undefined,
  path?: string,
) => {
  const uploads = pace(session);
  const known = Promise.withResolvers<void>();
  let old = false;
  let starting: DoorClosing[] | undefined = [];
  let waits = true;
  let last: DoorHere | undefined;
  let paused: Promise<void> | undefined;
  /** Since when the Mate knows that the door is in force. */
  const inForce = () => NodeFS.statSync(paths.inForce, { throwIfNoEntry: false })?.mtimeMs;
  let entered: number | undefined;
  /** Whether somebody may have come in since it is in force: a connector from before the door can't be told. */
  const judge = () => {
    const since = inForce();
    const tooOld =
      since !== undefined && entered !== undefined && entered >= since - FORCE_HEARD_MS;
    markTooOld(paths, id, tooOld);
    return tooOld;
  };
  const cameIn = () => {
    if (!old) return;
    entered = Date.now();
    judge();
  };
  const close = (path: string) => {
    const reply = askJson<DoorHere>(session, "POST", path);
    if (waits) {
      const before = paused;
      const until = Promise.all([before, reply]).then(() => {
        if (paused === until) paused = undefined;
      });
      paused = until;
      void until.catch(() => session.destroy());
    }
    return reply;
  };
  const send = (event: DoorClosing) => {
    if (old) {
      if (!event.computer) cameIn();
      return;
    }
    if (starting) starting.push(event);
    else void close(closingPath(event)).catch(() => session.destroy());
  };
  const addresses = key ? savedAddresses(paths.addresses)?.byKey?.[key] : undefined;
  /** Open while this end hears the watcher: the computer's door opens by itself only then (`door.guarded`). */
  let guard: NodeHttp2.ClientHttp2Stream | undefined;
  const leaveGuard = () => {
    guard?.close(NodeHttp2.constants.NGHTTP2_CANCEL);
    guard = undefined;
  };
  const keepGuard = () => {
    if (guard || session.destroyed || session.closed) return;
    const stream = session.request({ ":path": "/door?guard" });
    guard = stream;
    stream.on("error", () => {});
    stream.on("close", () => {
      if (guard === stream) guard = undefined;
    });
    stream.resume();
  };
  let stopped = false;
  let wake = Promise.withResolvers<void>();
  const watcher = watchDoor(path, send, (hello) => {
    if (hello) for (const address of addresses ?? []) watcher.mine(address);
    else {
      leaveGuard();
      cameIn();
    }
    wake.resolve();
  });
  const stands = async () => {
    await known.promise;
    while (!old && !stopped && !session.destroyed) {
      wake = Promise.withResolvers();
      const { hello } = watcher;
      const read = hello && (await watcher.read(GUARD_READ_MS));
      if (typeof read === "number" && hello === watcher.hello) keepGuard();
      else leaveGuard();
      const timer = setTimeout(wake.resolve, guard ? GUARD_LOOK_MS : 1_000);
      await wake.promise;
      clearTimeout(timer);
    }
  };
  void stands();
  const follow = async () => {
    try {
      for await (const here of doorStates(session, "/door")) {
        waits = here.waits;
        last = here;
        if (starting) {
          const queued = starting;
          starting = undefined;
          for (const event of queued) send(event);
          markTooOld(paths, id, false);
          known.resolve();
        }
      }
      session.destroy();
    } catch (error) {
      if (error instanceof ComputerAnswer && error.status === 404) {
        old = true;
        // Nobody can tell who came in before this link.
        if (inForce() !== undefined || starting?.some((event) => !event.computer)) cameIn();
      } else session.destroy();
    } finally {
      starting = undefined;
      known.resolve();
    }
  };
  void follow();

  return {
    stop: () => {
      stopped = true;
      watcher.stop();
      wake.resolve();
    },
    look: () => {
      if (old) judge();
    },
    pass: async (asked: NodeHttp2.ServerHttp2Stream, headers: NodeHttp2.IncomingHttpHeaders) => {
      const method = headers[":method"] ?? "GET";
      const path = headers[":path"] ?? "/";
      const url = new URL(path, "http://computer");
      const first = url.pathname.split("/")[1]!;
      if (url.pathname === "/door" && method === "GET") {
        await known.promise;
        if (old) {
          asked.resume();
          asked.respond({ ":status": 404 });
          asked.end(JSON.stringify(HELD_BACK));
          return;
        }
      }
      if (url.pathname === "/door/closing" && method === "POST") {
        await known.promise;
        if (old) {
          cameIn();
          asked.respond({ ":status": 404 }, { endStream: true });
          return;
        }
        asked.resume();
        const reply = await close(path);
        if (!asked.closed) asked.end(JSON.stringify(reply));
        return;
      }
      let lent =
        ["copy", "get", "list", "open", "device", "press", "window", "hands"].includes(first) ||
        (first === "runs" && method !== "DELETE");

      const began = Date.now();
      let body: Buffer | undefined;
      if (first === "hands" || (first === "apps" && method === "POST")) {
        const parts: Buffer[] = [];
        let size = 0;
        for await (const part of asked.iterator({
          destroyOnReturn: false,
        }) as AsyncIterable<Buffer>) {
          parts.push(part);
          size += part.length;
          if (size > 4096) break;
        }
        body = Buffer.concat(parts);
      }
      const says = body && body.length <= 4096 ? JSON.parse(body.toString()) : undefined;
      const ends = first === "hands" && says?.seconds === 0;
      // To turn apps on is a begin, to turn them off is not.
      if (first === "apps" && method === "POST") lent = says?.on !== false;
      if (lent && !ends) {
        await known.promise;
        const refuse = (words: string) => {
          asked.resume();
          asked.respond({ ":status": 409 });
          asked.end(JSON.stringify(words));
        };
        if (old && inForce() !== undefined) {
          // What it told before its answer is judged by here.
          if (typeof (await watcher.read(READ_MS)) !== "number") cameIn();
          if (judge() && !asked.closed) return refuse(UPDATE_WORDS);
        }
        while (!old && !asked.closed && !session.destroyed) {
          const attempt = Date.now();
          const left = waits ? READ_MS : COUNTING_MS - (attempt - began);
          if (left <= 0) break;
          const hello = watcher.hello;
          const read = await watcher.read(left);
          if (typeof read === "number" && hello === watcher.hello) {
            // Before the begin on the same link: the computer knows by then who guards it.
            keepGuard();
            break;
          }
          if (read === "unknown") leaveGuard();
          if (asked.closed) return;
          // Closed there already: who watches changes nothing of the answer.
          if (last?.cuts && last.closedFor.length) return refuse(DOOR_WORDS);
          if (waits && Date.now() - began >= ASKS_MS) return refuse(CANNOT_CHECK_WORDS);
          await new Promise((resolve) =>
            setTimeout(resolve, Math.max(0, left - (Date.now() - attempt))),
          );
          if (!waits) break;
        }
      }
      if (asked.closed || asked.destroyed) return;
      if (session.destroyed || session.closed) {
        asked.respond({ ":status": 503 }, { endStream: true });
        return;
      }
      const paced = lent && !old && !ends;
      const passed = session.request({ ":method": method, ":path": path });
      asked.once("close", () => passed.close(NodeHttp2.constants.NGHTTP2_CANCEL));
      const cut = () => asked.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR);
      passed.on("error", cut);
      passed.on("close", () => {
        if (!asked.headersSent && !asked.closed)
          asked.respond({ ":status": 503 }, { endStream: true });
      });
      const pass = async (upload: boolean) => {
        const from = upload ? asked : passed;
        const to = upload ? passed : asked;
        const chunks = async function* () {
          if (upload && body) yield body;
          yield* from as AsyncIterable<Buffer>;
        };
        for await (const chunk of chunks()) {
          let bytes = chunk;
          while (bytes.length > 0) {
            if (asked.destroyed || to.destroyed || session.destroyed) return;
            const wait = paced && (paused ?? (upload ? uploads.room : undefined));
            if (wait) {
              await wait;
              continue;
            }
            if (upload && paced) bytes = bytes.subarray(uploads.write(passed, bytes));
            else {
              await new Promise<void>((resolve) => to.write(bytes, () => resolve()));
              break;
            }
          }
        }
        if (!to.closed) to.end();
      };
      passed.once("response", (answer) => {
        if (asked.closed) return;
        asked.respond({ ":status": answer[":status"] ?? 502 });
        void pass(false).catch(cut);
      });
      if (!passed.writableEnded) void pass(true).catch(cut);
    },
  };
};
