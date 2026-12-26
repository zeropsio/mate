// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalTimers:off
/**
 * The way to the Mate over its public address, in place of ssh: a WebSocket as a browser has it, and
 * inside it TLS with this computer's own key (`pair.ts`). Its stdin and stdout are the link. It
 * tries once and ends; `keepLink` alone tries again.
 *
 * @module computer/host/way
 */
import * as NodeHttps from "node:https";
import * as NodeProcess from "node:process";
import * as NodeStream from "node:stream";
import * as NodeTls from "node:tls";

import { WebSocket } from "ws";

import {
  type Answered,
  type Asking,
  type Identity,
  KNOCK,
  peerDigest,
  readLine,
  TLS_OPTIONS,
  TOLD_EVERY,
} from "../pair.ts";
import { ATTACH_ELSEWHERE, ATTACH_FORGOTTEN, socketOf, WAY_UNKNOWN } from "../wire.ts";

export interface Way {
  readonly address: string;
  /** The digest of the Mate's key. */
  readonly mate: string;
  readonly identity: Identity;
  readonly code?: string | undefined;
  /** What the person's shell says of a proxy; a service is started without it. */
  readonly proxy?: Readonly<Record<string, string>> | undefined;
}

const OPEN_MS = 15_000;
const PROVE_MS = 10_000;

/** Why there is no way, in one sentence a person can act on. */
export const whyNot = (error: Error & { readonly code?: string }, address: string): string => {
  const host = new URL(address).host;
  const status = /Unexpected server response: (\d+)/.exec(error.message)?.[1];
  if (status === "429") return "The Mate had too many visits from this network; it tries again.";
  if (status === "502" || status === "503" || status === "504")
    return "The Mate does not answer at its address now: it may be starting.";
  if (status !== undefined) return `${host} answered ${status} instead of the Mate.`;
  switch (error.code) {
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return `This network does not know ${host}: check the internet connection.`;
    case "ENETUNREACH":
    case "EHOSTUNREACH":
      return "This network has no way to the Mate: check the internet connection.";
    case "ECONNREFUSED":
    case "ECONNRESET":
    case "ETIMEDOUT":
      return `The network does not let this computer reach ${host}.`;
    case "ERR_PROXY_TUNNEL":
      return "The network's proxy does not let this computer reach the Mate.";
    case "SELF_SIGNED_CERT_IN_CHAIN":
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "UNABLE_TO_GET_ISSUER_CERT_LOCALLY":
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
      return "This network opens encrypted connections with a certificate this computer does not trust.";
    default:
      return `The Mate cannot be reached: ${error.message}`;
  }
};

const authorities = (): ReadonlyArray<string> => [
  ...NodeTls.getCACertificates("default"),
  // A company that opens TLS puts its authority among the system's.
  ...NodeTls.getCACertificates("system"),
];

const EXITS: Readonly<Record<Answered, readonly [code: number, words: string]>> = {
  linked: [0, ""],
  forgotten: [ATTACH_FORGOTTEN, "The Mate forgot this computer."],
  unknown: [
    WAY_UNKNOWN,
    "The Mate does not know this computer. Connect it again from Your computers in Mate.",
  ],
  elsewhere: [ATTACH_ELSEWHERE, "Another project's Mate answers at this address."],
  busy: [1, "The Mate has as many computers connected as it can hold."],
};

/** Dials once; resolves with how to exit, its reason on stderr. */
export const dial = async (way: Way, project: string): Promise<number> => {
  const say = (code: number, words: string) => {
    if (words !== "") console.error(words);
    return code;
  };
  const socket = new WebSocket(`${way.address.replace(/^http/, "ws")}/mate/ws`, {
    perMessageDeflate: false,
    handshakeTimeout: OPEN_MS,
    maxPayload: 16 * 1024 * 1024,
    ca: [...authorities()],
    // One kind of address may lead nowhere: the other gets its turn, on a slow line too.
    autoSelectFamily: true,
    autoSelectFamilyAttemptTimeout: 1_000,
    ...(way.proxy === undefined
      ? {}
      : { agent: new NodeHttps.Agent({ proxyEnv: { ...way.proxy } } as NodeHttps.AgentOptions) }),
  } as ConstructorParameters<typeof WebSocket>[2]);
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
      // The handshake's own bound does not cover a name that is not answered.
      setTimeout(() => reject(new Error("no answer in time")), OPEN_MS + 5_000).unref();
    });
  } catch (error) {
    return say(1, whyNot(error as Error, way.address));
  }
  socket.on("error", () => {});
  let got = 0;
  let told = 0;
  const input = new NodeStream.Readable({ read: () => socket.resume() });
  socket.on("message", (data, binary) => {
    if (!binary) return;
    const bytes = data as Buffer;
    got += bytes.length;
    if (!input.push(bytes)) socket.pause();
    if (got - told >= TOLD_EVERY) {
      told = got;
      socket.send(JSON.stringify({ got }));
    }
  });
  const output = new NodeStream.Writable({
    write: (chunk: Buffer, _encoding, done) =>
      socket.send(chunk, { binary: true }, (error) => done(error ?? null)),
  });
  let closed = "The Mate closed the connection.";
  socket.on("close", (code) => {
    closed = `The connection to the Mate was cut (${code}).`;
    input.push(null);
    input.destroy();
    output.destroy();
  });
  output.on("close", () => socket.terminate());
  socket.send(KNOCK);

  const raw = await socketOf(input, output);
  const inner = NodeTls.connect({
    ...TLS_OPTIONS,
    socket: raw,
    key: way.identity.key,
    cert: way.identity.cert,
  });
  inner.on("error", () => {});
  const over = new Promise<void>((resolve) => inner.once("close", () => resolve()));
  raw.once("close", () => inner.destroy());
  const late = setTimeout(() => socket.terminate(), PROVE_MS);
  try {
    await Promise.race([
      new Promise<void>((resolve) => inner.once("secureConnect", resolve)),
      over.then(() => Promise.reject(new Error(closed))),
    ]);
    // Before a word is said: whoever has not the Mate's key learns nothing and is believed nothing.
    if (peerDigest(inner) !== way.mate) {
      return say(
        WAY_UNKNOWN,
        "The Mate at this address is not the one this computer was connected to. If its computer was replaced, connect this one again from Your computers in Mate.",
      );
    }
    inner.write(`${JSON.stringify({ project, code: way.code } satisfies Asking)}\n`);
    const answer = EXITS[(await readLine(inner)) as Answered];
    if (answer === undefined)
      return say(1, "The Mate said something this connector does not know.");
    if (answer[0] !== 0 || answer[1] !== "") return say(...answer);
  } catch {
    return say(1, closed);
  } finally {
    clearTimeout(late);
  }
  inner.pipe(NodeProcess.stdout);
  NodeProcess.stdin.pipe(inner);
  NodeProcess.stdout.on("error", () => inner.destroy());
  NodeProcess.stdin.on("end", () => inner.destroy());
  await over;
  return say(1, closed);
};

/** What of a proxy the shell the line was pasted in knows. */
export const proxyOf = (
  env: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> | undefined => {
  const named = ["HTTPS_PROXY", "https_proxy", "NO_PROXY", "no_proxy"].flatMap((name) => {
    const value = env[name];
    return value === undefined || value === "" ? [] : [[name, value] as const];
  });
  return named.some(([name]) => name.toLowerCase() === "https_proxy")
    ? Object.fromEntries(named)
    : undefined;
};
