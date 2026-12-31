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

import { endKey } from "./entry.ts";
import { type ComputerPaths, decodeComputerRecord } from "./record.ts";
import type { HostState } from "./wire.ts";
import { NOT_THEIR_WORK, NOT_OWN_WORK, WINDOW } from "./wire.ts";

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

/**
 * Whether the computer takes its program from this Mate: one connected before levels does, until it runs
 * a published one. Every other one gets it from our own address, so a Mate that may only exchange files
 * never has it run anything.
 */
const takesOurs = ({ computer: { level = "before" }, release }: HostState): boolean =>
  level === "before" && release === undefined;

/** Whether a newer connector waits there for what runs to end; `newest` is this release's program. */
export const updateWaits = (state: HostState, newest: string | undefined): boolean =>
  state.appWaits === true ||
  (takesOurs(state) && newest !== undefined && state.program !== newest && state.runs.length > 0);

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

/** Whether the computer's socket refused whoever asked, which says nothing about the computer. */
export const isRefused = (error: unknown): boolean =>
  error instanceof ComputerAnswer && error.status === NOT_OWN_WORK;

/** The computer says why as a JSON string; the Mate reads the sentence, not its quotes. */
export const saidWhy = (body: string): string => {
  try {
    const why: unknown = JSON.parse(body);
    if (
      typeof why === "object" &&
      why !== null &&
      "error" in why &&
      why.error === NOT_THEIR_WORK &&
      "message" in why &&
      typeof why.message === "string"
    )
      return why.message;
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
 * Its key is decided about apart (`entry.ts`): another person may have let that in since.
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

/** What this computer enters the project with, or offers to: it leaves Zerops, which the server sees to. */
const endKeysOf = (paths: ComputerPaths, id: string, at: number) => {
  try {
    const record = decodeComputerRecord(NodeFS.readFileSync(paths.record(id), "utf8"));
    const { key, offers } = record ?? {};
    if (key !== undefined) endKey(paths, key, at);
    if (offers !== undefined) endKey(paths, offers, at);
  } catch {
    // No record to read a key from, or no room to write one down.
  }
};

/**
 * Ends a computer's connection from both sides: on this one first, so whatever comes after finds
 * it no longer this Mate's; one that is here removes its connector now. Says whether it was here.
 */
export const sendAway = async (paths: ComputerPaths, id: string): Promise<boolean> => {
  endComputer(paths, id);
  return askForget(paths, id).catch(() => false);
};

const askForget = async (paths: ComputerPaths, id: string) => {
  const session = await openLink(paths.socket(id));
  if (session === undefined) return false;
  const late = setTimeout(() => session.destroy(), FORGET_WAIT_MS);
  try {
    await askJson(session, "POST", "/forget");
    return true;
  } catch (error) {
    if (isRefused(error)) throw error;
    return false;
  } finally {
    clearTimeout(late);
    session.close();
  }
};

/** A command waits for the socket to refuse before it changes anything here. */
export const forgetFromCommand = async (paths: ComputerPaths, id: string) => {
  const at = Date.now();
  const here = await askForget(paths, id);
  endKeysOf(paths, id, at);
  endComputer(paths, id);
  return here;
};

/** The person forgets this computer, wherever they press it: its key ends with it. */
export const forgetComputer = (
  paths: ComputerPaths,
  id: string,
  at = Date.now(),
): Promise<boolean> => {
  endKeysOf(paths, id, at);
  return sendAway(paths, id);
};

const UPDATE_WAIT_MS = 20_000;

export interface CurrentLink {
  readonly session: Session;
  readonly state: HostState;
}

/**
 * A session with what the computer says of itself now; a link that dropped says nothing. A refusal
 * throws, because the computer is here.
 */
const openStated = async (socket: string): Promise<CurrentLink | undefined> => {
  const session = await openLink(socket);
  if (session === undefined) return undefined;
  try {
    return { session, state: await askJson<HostState>(session, "GET", "/state") };
  } catch (error) {
    session.close();
    if (isRefused(error)) throw error;
    return undefined;
  }
};

/**
 * The link with a program that is current behind it. One from before levels that runs another than
 * this release's is handed this one, unless it is busy: what runs there, or a file on its way, is worth
 * more than the newest program, and the next call asks again.
 */
export const openCurrentLink = async (socket: string): Promise<CurrentLink | undefined> => {
  const link = await openStated(socket);
  const program = readProgram();
  if (link === undefined || program === undefined || !takesOurs(link.state)) return link;
  const digest = digestOf(program);
  if (link.state.program === digest || updateWaits(link.state, digest)) return link;
  // It ends to start again as the new one, and may take the link with it before it answers.
  await ask(link.session, "PUT", "/program", (stream) => stream.end(program)).catch(
    (error: unknown) => {
      if (isRefused(error)) {
        link.session.close();
        throw error;
      }
    },
  );
  link.session.close();
  for (const since = Date.now(); Date.now() - since < UPDATE_WAIT_MS;) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const next = await openStated(socket);
    if (next !== undefined && (next.state.program === digest || updateWaits(next.state, digest))) {
      return next;
    }
    next?.session.close();
  }
  return undefined;
};

/**
 * Leaves the Mate only its folder there and ends what it runs; nothing where that is not known to have
 * happened, `"too old"` where the connector has no such level.
 */
export const filesOnly = async (socket: string): Promise<Stopped | "too old" | undefined> => {
  const session = await openLink(socket);
  if (session === undefined) return undefined;
  const late = setTimeout(() => session.destroy(), STOP_WAIT_MS);
  try {
    return await askJson<Stopped>(session, "POST", "/files-only", {});
  } catch (error) {
    return error instanceof ComputerAnswer && error.status === 404 ? "too old" : undefined;
  } finally {
    clearTimeout(late);
    session.close();
  }
};

/** Turns always into this work only there, or ends that it stays open for whoever comes in; answered as `filesOnly` is. */
export const lendLess = async (
  socket: string,
  what: "lend-less" | "ask-on-entry" | "forget-devices" = "lend-less",
): Promise<Pick<Stopped, "kept"> | "too old" | undefined> => {
  const session = await openLink(socket);
  if (session === undefined) return undefined;
  const late = setTimeout(() => session.destroy(), STOP_WAIT_MS);
  try {
    return await askJson<Pick<Stopped, "kept">>(session, "POST", `/${what}`, {});
  } catch (error) {
    return error instanceof ComputerAnswer && error.status === 404 ? "too old" : undefined;
  } finally {
    clearTimeout(late);
    session.close();
  }
};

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
    session = (await openCurrentLink(socket))?.session;
    const second = await press();
    return second === "too old" ? undefined : second;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    session?.close();
  }
};
