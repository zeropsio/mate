// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * What the Mate and the program on the person's computer say to each other.
 *
 * The program dials out: it runs `ssh zerops@zcp.zerops computer attach` over the project VPN, and
 * that process's stdin and stdout are one HTTP/2 connection on which the *computer* serves and the
 * Mate asks. So nothing listens on the computer, a command and a copy share the link without holding
 * each other up, and each is cancelled by itself. `attach` hands the same service to everything else
 * in the container on a socket (`<id>.sock`), stream by stream (`forward`).
 *
 * Both ends are always one release: at every attach the Mate sends its own copy of the program when
 * the computer runs another (`PUT /program`), so only that route and `GET /state` outlive a release.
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
  /** The digest of the program that runs there. */
  readonly program: string;
}

/** What the program says of itself when it attaches, as one base64url word on the command line. */
export interface Hello {
  readonly project: string;
  /** This computer's own id, made when it was set up. */
  readonly id: string;
  /** The person just pasted the line there: it becomes one of this Mate's computers. */
  readonly claim: boolean;
  /** It came over the public address: its key says whether it is let in (`door.ts`). */
  readonly keyed?: boolean;
}

export const encodeHello = (hello: Hello): string =>
  Buffer.from(JSON.stringify(hello), "utf8").toString("base64url");

export const decodeHello = (word: string | undefined): Hello | undefined => {
  try {
    const value: unknown = JSON.parse(Buffer.from(word ?? "", "base64url").toString("utf8"));
    if (typeof value !== "object" || value === null) return undefined;
    const { project, id, claim, keyed } = value as Record<string, unknown>;
    return typeof project === "string" && typeof id === "string" && /^[\w-]{8,64}$/.test(id)
      ? { project, id, claim: claim === true, ...(keyed === true ? { keyed } : {}) }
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
/** Over the public address: a Mate that proved its key has never seen this computer's. */
export const WAY_UNKNOWN = 69;

/** The pieces a run's output is told in: a byte that says what it is, its length, its bytes. */
export const OUT = 1;
export const ERR = 2;
/** The last piece: `{"code": number, "stopped"?: true}`. */
export const END = 3;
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
  /** Milliseconds, whole seconds as rsync compares them. */
  readonly at: number;
  readonly mode: number;
  readonly link?: string | undefined;
  /** So much of it came before a cut: only the bytes from here on follow. */
  readonly from?: number | undefined;
}
/** A file of a copy the computer has not, and how much of it came before a cut. */
export interface Missing {
  readonly to: string;
  readonly from: number;
}
interface FilesEnd {
  readonly last: true;
  readonly error?: string | undefined;
}

export const headLine = (head: FileHead | FilesEnd): Buffer =>
  Buffer.from(`${JSON.stringify(head)}\n`, "utf8");

/** Files that did not all arrive, with why; `cut` when that is the connection, so they go on. */
export class FilesCut extends Error {
  readonly cut: boolean;
  constructor(message: string, cut = false) {
    super(message);
    this.cut = cut;
  }
}

/** Reads the files; `onFile` answers where a file's bytes go. Throws unless their last line came. */
export const readFiles = async (
  source: AsyncIterable<Uint8Array>,
  onFile: (head: FileHead) => Promise<{
    readonly write: (bytes: Buffer) => Promise<void>;
    readonly end: () => Promise<void>;
    /** Its bytes stopped in the middle; what came is kept. */
    readonly cut?: () => Promise<void>;
  }>,
): Promise<void> => {
  let buffer: Buffer = Buffer.alloc(0);
  let open: Awaited<ReturnType<typeof onFile>> | undefined;
  let left = 0;
  try {
    for await (const chunk of source) {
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
          return;
        }
        open = await onFile(head);
        left = head.size - (head.from ?? 0);
      }
    }
  } finally {
    await open?.cut?.();
  }
  throw new FilesCut("The files did not all arrive: the connection was cut.", true);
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
      far.pipe(writable);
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

const PING_EVERY_MS = 20_000;
const SILENT_MS = 35_000;
const LOOK_EVERY_MS = 5_000;

/**
 * Tells when a link is dead: nothing at all came from the other end for a while, though it was asked.
 * An answer alone would not do: on a slow line it waits behind megabytes of a copy.
 */
export const watchLink = (
  session: NodeHttp2.Http2Session,
  link: NodeNet.Socket,
  dead: () => void,
): (() => void) => {
  let bytes = link.bytesRead;
  let heard = Date.now();
  let asked = Date.now();
  let waiting = false;
  const look = setInterval(() => {
    const now = Date.now();
    if (link.bytesRead !== bytes) {
      bytes = link.bytesRead;
      heard = now;
    }
    if (session.destroyed || now - heard > SILENT_MS) return dead();
    if (waiting || now - asked < PING_EVERY_MS) return;
    waiting = true;
    asked = now;
    session.ping((error) => {
      waiting = false;
      if (error !== null) dead();
    });
  }, LOOK_EVERY_MS);
  return () => clearInterval(look);
};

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
    if (!asked.destroyed) asked.respond({ ":status": answer[":status"] ?? 502 });
  });
  passed.pipe(asked);
  // A cut is no end: whoever asked must not take what came for all there was.
  passed.on("error", () => asked.close(INTERNAL_ERROR));
  asked.on("error", () => passed.close(CANCEL));
  asked.on("close", () => passed.close(CANCEL));
  passed.on("close", () => {
    if (!asked.headersSent && !asked.destroyed)
      asked.respond({ ":status": 503 }, { endStream: true });
  });
};
