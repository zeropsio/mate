// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off
/**
 * Asks the connected computer, from anywhere in the container: over the socket `attach` serves its
 * link on. Plain Node, since the `computer` command and the server share it.
 *
 * @module computer/client
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeNet from "node:net";

import type { ComputerPaths } from "./record.ts";
import type { HostState } from "./wire.ts";
import { WINDOW } from "./wire.ts";

/** The program this release runs on the computer, packed beside the server's own bundle. */
const PROGRAM = new URL("./computer-program.mjs", import.meta.url);
/** The same, for a server that runs from its sources and was packed once. */
const PACKED_PROGRAM = new URL("../../../dist/computer-program.mjs", import.meta.url);
/** The program's bytes; nothing for sources that were never packed. */
export const readProgram = (): Buffer | undefined => {
  const file = [PROGRAM, PACKED_PROGRAM].find((candidate) => NodeFS.existsSync(candidate));
  return file === undefined ? undefined : NodeFS.readFileSync(file);
};

const digestOf = (program: Uint8Array) =>
  NodeCrypto.createHash("sha256").update(program).digest("hex");

let packed: { readonly digest: string | undefined } | undefined;
/** The digest of this release's program, which stays what it was for as long as the server runs. */
export const packedDigest = (): string | undefined => {
  if (packed === undefined) {
    const program = readProgram();
    packed = { digest: program && digestOf(program) };
  }
  return packed.digest;
};

const commandsRun = (state: HostState): boolean => state.runs.length > 0;
/** What a newer connector waits for: a command there, or the Mate's work in an app. */
const busy = (state: HostState): boolean => commandsRun(state) || state.app !== undefined;

/** Whether a newer connector waits there; `newest` is this release's program. */
export const updateWaits = (state: HostState, newest: string | undefined): boolean =>
  state.appWaits === true || (newest !== undefined && state.program !== newest && busy(state));

/** Whether what kept it waiting has ended, so it goes there now. */
export const updateDue = (state: HostState, newest: string | undefined): boolean =>
  newest !== undefined && state.program !== newest && !busy(state);

export type Session = NodeHttp2.ClientHttp2Session;

/** A session on the link, or nothing while no computer is connected. */
export const openLink = (socket: string): Promise<Session | undefined> =>
  new Promise((resolve) => {
    const connection = NodeNet.connect(socket);
    connection.once("error", () => resolve(undefined));
    connection.once("connect", () => {
      const session = NodeHttp2.connect("http://computer", {
        createConnection: () => connection,
        settings: { initialWindowSize: WINDOW },
      });
      session.on("error", () => {});
      resolve(session);
    });
  });

export class ComputerAnswer extends Error {
  readonly status: number;
  constructor(status: number, words: string) {
    super(words);
    this.status = status;
  }
}

/** The computer says why as a JSON string; the Mate reads the sentence, not its quotes. */
export const saidWhy = (body: string): string => {
  try {
    const why: unknown = JSON.parse(body);
    return typeof why === "string" ? why : body;
  } catch {
    return body;
  }
};

export type Asked = NodeHttp2.ClientHttp2Stream;

/** Asks and resolves with the answer's stream once it is a good one; the rest is thrown as said. */
export const ask = (
  session: Session,
  method: string,
  path: string,
  send?: (asked: Asked) => void,
): Promise<Asked> =>
  new Promise((resolve, reject) => {
    if (session.destroyed) {
      reject(new ComputerAnswer(503, "The computer is not here now."));
      return;
    }
    const asked = session.request({ ":method": method, ":path": path });
    asked.once("error", reject);
    let status = 0;
    asked.once("close", () => {
      if (status === 0) reject(new ComputerAnswer(503, "The computer is not here now."));
    });
    asked.once("response", (headers) => {
      status = Number(headers[":status"] ?? 502);
      if (status === 200) {
        asked.on("error", () => {});
        resolve(asked);
        return;
      }
      readAll(asked).then(
        (words) =>
          reject(
            new ComputerAnswer(status, saidWhy(words.toString("utf8")) || "It did not answer."),
          ),
        // Cut off after its status, which is an answer already.
        () => reject(new ComputerAnswer(status, "It did not answer.")),
      );
    });
    if (send === undefined) asked.end();
    else send(asked);
  });

export const readAll = async (source: AsyncIterable<Uint8Array>): Promise<Buffer> => {
  const chunks: Uint8Array[] = [];
  for await (const chunk of source) chunks.push(chunk);
  return Buffer.concat(chunks);
};

export const askJson = async <A>(
  session: Session,
  method: string,
  path: string,
  body?: unknown,
): Promise<A> => {
  const asked = await ask(session, method, path, (stream) =>
    body === undefined ? stream.end() : stream.end(JSON.stringify(body)),
  );
  return JSON.parse((await readAll(asked)).toString("utf8")) as A;
};

/** A computer that does not answer by then leaves when it next reaches the Mate. */
const FORGET_WAIT_MS = 10_000;

/**
 * It is no longer this Mate's: said first, so that no moment has its record gone and no word why.
 * Its record goes even when that word cannot be written: it is shut out then, and waits for a new line.
 */
export const endComputer = (paths: ComputerPaths, id: string) => {
  try {
    NodeFS.mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
    NodeFS.writeFileSync(paths.ended(id), "", { mode: 0o600 });
  } catch {
    // A full disk: whoever takes the computer away must not wait for room.
  }
  NodeFS.rmSync(paths.record(id), { force: true });
};

/**
 * Ends a computer's connection from both sides: on this one first, so whatever comes after finds
 * it no longer this Mate's; one that is here removes its connector now. Says whether it was here.
 */
export const forgetComputer = async (paths: ComputerPaths, id: string): Promise<boolean> => {
  endComputer(paths, id);
  const session = await openLink(paths.socket(id));
  if (session === undefined) return false;
  const late = setTimeout(() => session.destroy(), FORGET_WAIT_MS);
  try {
    await askJson(session, "POST", "/forget");
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(late);
    session.close();
  }
};

const UPDATE_WAIT_MS = 20_000;

export interface CurrentLink {
  readonly session: Session;
  readonly state: HostState;
}

/** A session with what the computer says of itself now; a link that dropped says nothing. */
const openStated = async (socket: string): Promise<CurrentLink | undefined> => {
  const session = await openLink(socket);
  if (session === undefined) return undefined;
  try {
    return { session, state: await askJson<HostState>(session, "GET", "/state") };
  } catch {
    session.close();
    return undefined;
  }
};

/**
 * The link with the program of this release behind it. One that runs another is handed this one,
 * unless it is busy: what runs there is worth more than the newest program, and the next call asks
 * again. The person's own act there does not wait for the Mate's work in an app (`openForPerson`).
 */
export const openCurrentLink = async (
  socket: string,
  waitsFor = busy,
): Promise<CurrentLink | undefined> => {
  const link = await openStated(socket);
  const program = readProgram();
  if (link === undefined || program === undefined) return link;
  const digest = digestOf(program);
  if (link.state.program === digest || waitsFor(link.state)) return link;
  // It ends to start again as the new one, and may take the link with it before it answers.
  await ask(link.session, "PUT", "/program", (stream) => stream.end(program)).catch(() => {});
  link.session.close();
  for (const since = Date.now(); Date.now() - since < UPDATE_WAIT_MS;) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const next = await openStated(socket);
    if (next?.state.program === digest) return next;
    next?.session.close();
  }
  return undefined;
};

/** The same for what the person presses that the program there is too old to know. */
export const openForPerson = (socket: string) => openCurrentLink(socket, commandsRun);

/** Longer than the computer itself waits for what it ends, and than an update takes. */
const STOP_WAIT_MS = 45_000;
const OLD_ENDS_MS = 8_000;

/** What came of a Stop: how much had not ended yet, and whether a restart of the computer knows it. */
export interface Stopped {
  readonly left: number;
  readonly kept: boolean;
}

/**
 * Stops the Mate on a computer until the person lets it go on; nothing where that is not known to
 * have happened. A connector from before Stop has its runs ended one by one, which lets it take the
 * program of this release, and that one is told.
 */
export const stopComputer = async (socket: string): Promise<Stopped | undefined> => {
  let session: Session | undefined;
  const late = { is: false };
  const timer = setTimeout(() => {
    late.is = true;
    session?.destroy();
  }, STOP_WAIT_MS);
  const press = async (): Promise<Stopped | "too old" | undefined> => {
    if (session === undefined) return undefined;
    return askJson<Stopped>(session, "POST", "/stop", {}).catch((error: unknown) =>
      error instanceof ComputerAnswer && error.status === 404 ? "too old" : undefined,
    );
  };
  try {
    session = await openLink(socket);
    const first = await press();
    if (first !== "too old" || session === undefined)
      return first === "too old" ? undefined : first;
    for (const since = Date.now(); Date.now() - since < OLD_ENDS_MS && !late.is;) {
      const { runs } = await askJson<HostState>(session, "GET", "/state");
      if (runs.length === 0) break;
      for (const { id } of runs) await askJson(session, "DELETE", `/runs/${id}`).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    session.close();
    session = (await openForPerson(socket))?.session;
    const second = await press();
    return second === "too old" ? undefined : second;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    session?.close();
  }
};
