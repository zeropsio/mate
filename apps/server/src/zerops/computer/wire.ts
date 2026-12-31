// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
/**
 * What the Mate and the program on the person's computer say to each other.
 *
 * The program dials out: it runs `ssh zerops@zcp.zerops computer attach` over the project VPN, and
 * that process's stdin and stdout are one HTTP/2 connection on which the *computer* serves and the
 * Mate asks. So nothing listens on the computer, a command and a copy share the link without holding
 * each other up, and each is cancelled by itself. `attach` hands the same service to everything else
 * in the container on a socket (`<id>.sock`), stream by stream (`forward`).
 *
 * The two ends may be of different releases, either of them the older one, so what they say only grows:
 * a field or a route is added, never given another meaning. A computer connected before levels
 * (`host/allowed.ts`) takes the program of its Mate (`PUT /program`); every other one gets it from our own
 * address (`host/update.ts`) and only says what the Mate offered, so that an older Mate is content.
 *
 * @module computer/wire
 */
import * as NodeCrypto from "node:crypto";
import type * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import type * as NodeStream from "node:stream";

import type { ZeropsComputer, ZeropsComputerMade, ZeropsComputerRun } from "@t3tools/contracts";

export interface HostMade extends Omit<ZeropsComputerMade, "preview"> {}

/** What the computer says about itself, whole, on `GET /state` and at each change on `GET /events`. */
export interface HostState {
  readonly computer: ZeropsComputer;
  readonly runs: ReadonlyArray<ZeropsComputerRun>;
  readonly made: ReadonlyArray<HostMade>;
  readonly inUse: boolean;
  /** The app the Mate opened last; `GET /window` follows it. */
  readonly app?: string | undefined;
  /** It takes several steps in one command, makes pictures among them, and hears the go-ahead (`/hands`). */
  readonly hands?: true | undefined;
  /** A newer connector is there and waits for what runs on that computer to end. */
  readonly appWaits?: true | undefined;
  /** The digest of the program that runs there, or of the one the Mate offered it and it did not take. */
  readonly program: string;
  /** The version of the published connector that runs there: it takes no program from a Mate any more. */
  readonly release?: string | undefined;
  /**
   * The public half of the key it enters the project's network with; `waiting` while it still comes
   * over the computer's own VPN and the key only waits to be let in.
   */
  readonly entry?: { readonly key: string; readonly waiting?: true } | undefined;
}

/**
 * What `POST /hands` takes: the person's word that the Mate may click and type while they use the
 * computer, at its start and each time it is said again.
 */
export interface HandsAsked {
  /** The go-ahead's own id. */
  readonly id: string;
  /** Seconds it holds without another word; 0 ends it. */
  readonly seconds: number;
  /** Milliseconds since the person said it. */
  readonly ago: number;
  /** The conversation it was said in, as `/device` names who asks; none where it is for all. */
  readonly conversation?: string | undefined;
}
/** Answered only once the hands there go by it. */
export interface HandsAnswer {
  /** Why the computer refused it, in its own words to the Mate. */
  readonly why?: string;
  /** Whether it holds now: never where the person stopped the Mate after they said it. */
  readonly held: boolean;
  /** How long the Mate has left the apps there alone since. */
  readonly quietMs?: number | undefined;
}

/**
 * What closed the door (`host/door.ts`), in the order it happened, as the query `said` of `POST /door/closing`:
 * base64url of this in JSON. It stands in the path, so that the computer has it before it reads any later
 * request. Answered at once with `DoorHere`.
 */
export interface DoorClosing {
  /** The watcher's number of it; 0 where nobody watched. */
  readonly number: number;
  /** The watcher's own kinds, and `browser`: HQ says that a browser it does not know begins work. */
  readonly kind: string;
  readonly at: number | string;
  /** `<container>:<the visit's first number>`. */
  readonly visit?: string | undefined;
  readonly way?: string | undefined;
  readonly address?: string | undefined;
  /** It came from an address of a computer that was let in. */
  readonly computer?: boolean | undefined;
}

/** A line of `GET /door?port=<where the Mate's server tells the time>`, at its start and at each change. Whoever follows it can ask HQ. */
export interface DoorHere {
  readonly inForce: boolean;
  /** What begins work there waits at the Mate until the watcher has read everything. */
  readonly waits: boolean;
  /** Not open, so what goes there now is cut there. */
  readonly cuts: boolean;
  /** What the computer asks HQ (`POST /api/mate/word`). HQ's answer goes back as `PUT /door/word`, none as `POST /door/failed`. */
  readonly asks?: { readonly random: string; readonly since?: number | undefined } | undefined;
  /** The numbers it stays closed for; HQ tells their person (`POST /api/mate/computer-closed`). */
  readonly closedFor: ReadonlyArray<number>;
  /** While it only counts: how many of each kind it would have asked about, over how many days. */
  readonly counted?:
    | { readonly days: number; readonly byKind: Readonly<Record<string, number>> }
    | undefined;
}
/** `POST /door/yes` takes it: the browser's signature under `computerDoorYesText`. Answers `{refused?}`. */
export interface DoorYes {
  readonly random: string;
  readonly key: string;
  readonly signature: string;
  /** Signed as a word on the device it came from, too. */
  readonly device?: true | undefined;
}

/** What the program says of itself when it attaches, as one base64url word on the command line. */
export interface Hello {
  readonly project: string;
  /** This computer's own id, made when it was set up. */
  readonly id: string;
  /** The person just pasted the line there: it becomes one of this Mate's computers. */
  readonly claim: boolean;
}

export const encodeHello = (hello: Hello): string =>
  Buffer.from(JSON.stringify(hello), "utf8").toString("base64url");

export const decodeHello = (word: string | undefined): Hello | undefined => {
  try {
    const value: unknown = JSON.parse(Buffer.from(word ?? "", "base64url").toString("utf8"));
    if (typeof value !== "object" || value === null) return undefined;
    const { project, id, claim } = value as Record<string, unknown>;
    return typeof project === "string" && typeof id === "string" && /^[\w-]{8,64}$/.test(id)
      ? { project, id, claim: claim === true }
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * How `attach` ends when it refuses. Another project's Mate answers under the same name while the
 * VPN is on that project, so that is a wait; a computer this Mate no longer has leaves for good.
 */
export const ATTACH_ELSEWHERE = 75;
export const ATTACH_FORGOTTEN = 78;

/** The pieces a run's output is told in: a byte that says what it is, its length, its bytes. */
export const OUT = 1;
export const ERR = 2;
/** The last piece: `{"code": number, "stopped"?: true}`. */
export const END = 3;
/** A JPEG, only to who asked with `pictures`: one from before would print its bytes. */
export const PICTURE = 4;
const PIECE_HEADER = 5;

export const piece = (kind: number, bytes: Uint8Array): Buffer => {
  const header = Buffer.alloc(PIECE_HEADER);
  header.writeUInt8(kind, 0);
  header.writeUInt32BE(bytes.length, 1);
  return Buffer.concat([header, bytes]);
};

/**
 * Whether a run's output has its `END` piece. It is read from piece to piece, as what a program
 * prints may have the bytes of one. `read` gives that many bytes from a place, fewer at the end.
 */
export const hasEnd = (read: (at: number, length: number) => Buffer): boolean => {
  for (let at = 0; ;) {
    const header = read(at, PIECE_HEADER);
    if (header.length < PIECE_HEADER) return false;
    if (header.readUInt8(0) === END) return true;
    at += PIECE_HEADER + header.readUInt32BE(1);
  }
};

export interface RunEnd {
  readonly code: number;
  readonly stopped?: boolean;
}

export const parseEnd = (bytes: Uint8Array): RunEnd => {
  const value = JSON.parse(Buffer.from(bytes).toString("utf8")) as Partial<RunEnd>;
  return { code: Number(value.code ?? 1), ...(value.stopped ? { stopped: true } : {}) };
};

/** How a command ends that another Mate's screen, or the person working, keeps back. */
export const IN_USE_EXIT = 75;
/** How one ends that the person does not let the Mate do: worth asking them, not another try. */
export const NOT_ALLOWED_EXIT = 77;

/** How a computer's socket answers whoever is not the Mate's own service. */
export const NOT_OWN_WORK = 403;
export const NOT_OWN_WORK_WORDS = "not this Mate's own work";

/** How something the person stopped ends, whatever the program itself answered: never as a success. */
export const STOPPED_CODE = 130;
export const DOOR_WORDS =
  "The computer has asked its person to let you in. Do not try again. Go on without this computer.";
export const CHECKING_WORDS =
  "The computer is checking who came into your Mate's server. Try once more in a minute.";
export const CANNOT_CHECK_WORDS =
  "The computer can't find out who came into your Mate's server, so nothing starts there. Your person sees it too. Do not try again. Go on without this computer.";
/** A connector from before the door cannot close itself, so the Mate leaves that computer alone. */
export const UPDATE_WORDS =
  "The program on that computer is older than your Mate, and it can't close itself when somebody comes into your Mate's server. Somebody may have, so nothing starts there until it has updated itself, which it does once nothing runs there. Do not try again. Go on without this computer.";
/** What the Mate hears of a door that is not open, by its state. */
export const doorWords = (state: string) =>
  state === "judging" || state === "asking"
    ? CHECKING_WORDS
    : state === "cannot"
      ? CANNOT_CHECK_WORDS
      : DOOR_WORDS;
export const STOPPED_WORDS =
  "The person stopped your work on this computer. Do not try again: they let you go on in Your computers, in the side panel.";

/** How the Mate is told that the person lent this computer for a time, and that is over. */
export const OVER_WORDS =
  "The person lent you this computer for a time, and that is over. It stays connected and nothing was deleted; what you still run there goes on, and its result waits for you. Do not try again: ask them to lend it to you again, which they do at that computer.";

/** The first work of a loan whose hour the computer could not note: a restart would lend it for longer. */
export const UNNOTED_WORDS =
  "That computer couldn't save when your work there began, so nothing started. Its disk may be full: tell the person, and try again once there is room.";

/** How the Mate is told that the person ended one thing there, and nothing more. */
export const ENDED_HERE_WORDS =
  "The person ended this on their computer. Ask them before you start it there again.";

/** How the Mate is told that this computer lets it only exchange files. */
export const FILES_ONLY_WORDS =
  "The person lets you only exchange files with this computer: computer copy and computer get work, and nothing can run or open there. Do not try again. If the work needs more, ask them: Your computers, in the side panel, shows how they allow it at that computer.";

/** Said to the person's page where it asks for more than was allowed at that computer. */
export const MORE_THERE_WORDS =
  "More is allowed only at that computer: choose it here and paste the line there.";

/** Takes whole pieces out of a byte stream; `read` counts the bytes of those, to go on from there. */
export const makePieceReader = () => {
  let buffer: Buffer = Buffer.alloc(0);
  let read = 0;
  return {
    get read() {
      return read;
    },
    /** What was half read belongs to a connection that is gone. */
    restart: () => {
      buffer = Buffer.alloc(0);
    },
    push: (chunk: Uint8Array): ReadonlyArray<{ readonly kind: number; readonly bytes: Buffer }> => {
      buffer = buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([buffer, chunk]);
      const pieces: Array<{ kind: number; bytes: Buffer }> = [];
      while (buffer.length >= PIECE_HEADER) {
        const size = PIECE_HEADER + buffer.readUInt32BE(1);
        if (buffer.length < size) break;
        pieces.push({ kind: buffer.readUInt8(0), bytes: buffer.subarray(PIECE_HEADER, size) });
        buffer = buffer.subarray(size);
        read += size;
      }
      return pieces;
    },
  };
};

/**
 * What `POST /press` takes: a click or words for the pictured window of an app, with where it stood
 * then. It goes into that window or nowhere.
 */
export interface Press {
  readonly app: string;
  readonly bounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** Its number; left out by a page or a Mate from before pictures named it. */
    readonly window?: number;
  };
  readonly at?: { readonly x: number; readonly y: number };
  readonly text?: string;
}

/** Its answer: why it went nowhere, and `drop` when its words must not be sent again. */
export interface Pressed {
  readonly refused?: string;
  readonly drop?: true;
}

/**
 * Files on the wire: a JSON line for each, then the bytes it announces. `to` is relative with forward
 * slashes; a folder has no line of its own, a link names where it points. A last line ends them, with
 * the reason when they end early: a connection that is cut can look like one that ended well.
 */
export interface FileHead {
  readonly to: string;
  readonly size: number;
  /** Milliseconds, with what the disk keeps below one. A Mate or a connector from before sends whole seconds. */
  readonly at: number;
  readonly mode: number;
  readonly link?: string | undefined;
}
interface FilesEnd {
  readonly last: true;
  readonly error?: string | undefined;
  /** Of a copy: every file it has, also the ones not sent, so what it no longer has can go. */
  readonly all?: ReadonlyArray<FileHead> | undefined;
}

export const headLine = (head: FileHead | FilesEnd): Buffer =>
  Buffer.from(`${JSON.stringify(head)}\n`, "utf8");

/**
 * Where a file that came lands: what was asked for is the first part of each name, so nothing depends
 * on how its computer writes a path. `into` puts it in `place` under its own name. Nothing for a name
 * that leads out of `place`.
 */
export const landsAt = (place: string, into: boolean, to: string): string | undefined => {
  const path = NodePath.resolve(place, into ? to : to.split("/").slice(1).join("/"));
  if (path === place) return into ? undefined : path;
  return path.startsWith(place === "/" ? place : place + NodePath.sep) ? path : undefined;
};

/** Files that did not all arrive, with why. */
export class FilesCut extends Error {}

/** Reads the files to their last line; `onFile` answers where a file's bytes go. Throws when it never came. */
export const readFiles = async (
  source: AsyncIterable<Uint8Array>,
  onFile: (head: FileHead) => Promise<{
    readonly write: (bytes: Buffer) => Promise<void>;
    readonly end: () => Promise<void>;
  }>,
): Promise<FilesEnd> => {
  let buffer: Buffer = Buffer.alloc(0);
  let open: Awaited<ReturnType<typeof onFile>> | undefined;
  let left = 0;
  let name = "";
  let last: FilesEnd | undefined;
  for await (const chunk of source) {
    if (last !== undefined) continue;
    buffer = buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([buffer, chunk]);
    while (true) {
      if (open !== undefined) {
        const bytes = buffer.subarray(0, left);
        if (bytes.length > 0) await open.write(bytes);
        left -= bytes.length;
        buffer = buffer.subarray(bytes.length);
        if (left > 0) break;
        await open.end();
        open = undefined;
      }
      const end = buffer.indexOf(10);
      if (end < 0) break;
      const head = JSON.parse(buffer.subarray(0, end).toString("utf8")) as FileHead | FilesEnd;
      buffer = buffer.subarray(end + 1);
      if ("last" in head) {
        if (head.error !== undefined) throw new FilesCut(head.error);
        // Read to its end: left here, the stream would close under the answer.
        last = head;
        break;
      }
      open = await onFile(head);
      left = head.size;
      name = head.to;
    }
  }
  if (last !== undefined) return last;
  const why =
    open === undefined
      ? "The files did not all arrive: the connection was cut."
      : `${name} did not come whole: it is still being written there, or the connection was cut. Try again when it is done.`;
  throw new FilesCut(why);
};

const ASK_EVERY_MS = 15_000;

/**
 * Whether the other end is gone, asked at each question with every byte that came so far: when none
 * came since the last two. Over a slow line the answer stands behind a file still on its way.
 */
export const makeSilence = (): ((bytes: number) => boolean) => {
  let had = -1;
  let silent = 0;
  return (bytes) => {
    silent = bytes === had ? silent + 1 : 0;
    had = bytes;
    return silent >= 2;
  };
};

/** Asks the other end again and again whether it is there, and says when it is gone (`dead`). */
export const watchLink = (
  session: Pick<NodeHttp2.Http2Session, "destroyed" | "ping">,
  link: Pick<NodeNet.Socket, "bytesRead">,
  dead: () => void,
): (() => void) => {
  const silent = makeSilence();
  const timer = setInterval(() => {
    if (silent(link.bytesRead)) dead();
    else if (!session.destroyed) session.ping(() => {});
  }, ASK_EVERY_MS);
  return () => clearInterval(timer);
};

/** A window big enough that a slow round trip does not hold a copy back. */
export const WINDOW = 4 * 1024 * 1024;
export const SESSION_WINDOW = 16 * 1024 * 1024;

/**
 * Two pipes as one socket: a connection to ourselves, its other end joined to the pipes. Node's HTTP/2
 * over anything but a real socket fails an assertion of its own, and with it the process, when the
 * pipes end in the middle of a write, which is how a dropped VPN ends them.
 */
export const socketOf = (
  readable: NodeStream.Readable,
  writable: NodeStream.Writable,
): Promise<NodeNet.Socket> =>
  new Promise((resolve, reject) => {
    const name = `zm-${NodeCrypto.randomBytes(12).toString("hex")}`;
    const path =
      NodeProcess.platform === "win32"
        ? `\\\\.\\pipe\\${name}`
        : NodePath.join(NodeOS.tmpdir(), name);
    const server = NodeNet.createServer({ allowHalfOpen: true }, (far) => {
      // One caller, ourselves; then the name is gone.
      server.close();
      far.on("error", () => {});
      readable.on("error", () => far.destroy());
      writable.on("error", () => far.destroy());
      readable.pipe(far);
      // Always taken, never held back: Node's HTTP/2 reads nothing until what it writes is taken, so
      // with a file on its way in each direction both ends would wait for good. No more than the
      // other end's window (`SESSION_WINDOW`) ever waits here.
      far.on("data", (bytes: Buffer) => writable.write(bytes));
      far.on("end", () => writable.end());
      readable.on("close", () => far.destroy());
      writable.on("close", () => far.destroy());
      far.on("close", () => {
        readable.destroy();
        writable.destroy();
      });
    });
    server.on("error", reject);
    server.listen(path, () => {
      const near = NodeNet.connect(path);
      near.once("error", reject);
      near.once("connect", () => {
        near.off("error", reject);
        near.on("error", () => {});
        resolve(near);
      });
    });
  });

const CANCEL = 8;
const INTERNAL_ERROR = 2;

/** Passes one asked stream on to another connection, both ways, each side's end or cancel included. */
export const forward = (
  session: NodeHttp2.ClientHttp2Session,
  asked: NodeHttp2.ServerHttp2Stream,
  headers: NodeHttp2.IncomingHttpHeaders,
): void => {
  if (session.destroyed || session.closed) {
    asked.respond({ ":status": 503 }, { endStream: true });
    return;
  }
  const passed = session.request({
    ":method": headers[":method"] ?? "GET",
    ":path": headers[":path"] ?? "/",
  });
  asked.pipe(passed);
  passed.on("response", (answer) => {
    if (!asked.closed) asked.respond({ ":status": answer[":status"] ?? 502 });
  });
  passed.pipe(asked);
  // A cut is no end: whoever asked must not take what came for all there was.
  passed.on("error", () => asked.close(INTERNAL_ERROR));
  asked.on("error", () => passed.close(CANCEL));
  asked.on("close", () => passed.close(CANCEL));
  passed.on("close", () => {
    // One we cut is closed before it is destroyed, and answering it throws, which would end the link.
    if (!asked.headersSent && !asked.closed) asked.respond({ ":status": 503 }, { endStream: true });
  });
};

export const NOT_THEIR_WORK = "not what this computer's person asked for";
const reasons = {
  schedule: "a schedule woke you",
  task: "an automated task started it",
  mate: "another Mate or an assistant asked",
  notice: "a comment or a notice came in",
  merged: "a merge woke you",
  crew: "nobody who may use it asked for this crew's work",
  person: "somebody else wrote it, or wrote into it",
  unknown: "nobody is known to have asked for it",
  self: "nobody is known to have asked for it",
  other: "nobody is known to have asked for it",
};
export type Why = keyof typeof reasons | "unnamed" | "helper";
/** Whose they are is only not known now: connecting again would not help, another try may. */
export const RECORDS_UNREAD_WORDS =
  "Which computers are connected here could not be read just now, so nothing was done. Try once more. If it says the same, go on without them and say so in your answer.";
export const refusalWords = (name: string, why: Why, active: boolean) =>
  why === "helper"
    ? `You cannot use ${name} yet: a helper from work its person did not ask for still runs in this conversation, and what you do now cannot be told from what it does. Do not try again in this turn. Go on without it, and say it in one sentence of your answer, in their language: "I can use ${name} once the helper still working here from other work ends. To end it now, press Stop after I finish this answer."`
    : why === "unnamed"
      ? `You cannot use ${name} because it is not written down whose computer ${name} is. Ask its person to open Your computers, in the side panel, press Connect another there and paste the line it shows on ${name}; a Mate without an owner cannot use one. Do not try again before that. Say "I cannot use ${name} until it is connected again in Your computers." in their language.`
      : `${name} is only for what its person asks you directly, and this work is not: ${reasons[why]}. Do not try again in this turn. Go on without it, and say it in one sentence of your answer, in their language: "I can use <the person's name>'s ${name} only for what <the person's name> asks me directly."${why === "person" || active ? " What they write to you after this turn ends is their own ask again." : ""}`;
