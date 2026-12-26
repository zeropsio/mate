// @effect-diagnostics nodeBuiltinImport:off
/**
 * One computer and one Mate, each with a key of its own: the TLS both speak inside the WebSocket at
 * the Mate's public address. Each end knows the other by the digest of its key and by nothing else,
 * so whoever stands between them (a proxy that opens TLS, another server under the same address)
 * passes the bytes on and can neither read them nor speak for either.
 *
 * @module computer/pair
 */
import * as NodeCrypto from "node:crypto";
import type * as NodeTls from "node:tls";

/** A key, and the certificate TLS carries it in; nobody but its owner signs that. */
export interface Identity {
  readonly key: string;
  readonly cert: string;
}

const der = (tag: number, ...parts: ReadonlyArray<Uint8Array>): Buffer => {
  const body = Buffer.concat(parts);
  const length =
    body.length < 128
      ? Buffer.from([body.length])
      : body.length < 256
        ? Buffer.from([0x81, body.length])
        : Buffer.from([0x82, body.length >> 8, body.length & 0xff]);
  return Buffer.concat([Buffer.from([tag]), length, body]);
};
const SEQUENCE = 0x30;
const ED25519 = der(SEQUENCE, Buffer.from([0x06, 0x03, 0x2b, 0x65, 0x70]));
const NAME = der(
  SEQUENCE,
  der(
    0x31,
    der(
      SEQUENCE,
      Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]),
      der(0x0c, Buffer.from("zerops-mate")),
    ),
  ),
);
/** No end: what ends a pair is the Mate that forgets it, not a date. */
const ALWAYS = der(
  SEQUENCE,
  der(0x17, Buffer.from("250101000000Z")),
  der(0x18, Buffer.from("99991231235959Z")),
);

const pem = (kind: string, bytes: Buffer): string =>
  `-----BEGIN ${kind}-----\n${bytes.toString("base64").replaceAll(/.{1,64}/g, "$&\n")}-----END ${kind}-----\n`;

export const makeIdentity = (): Identity => {
  const { publicKey, privateKey } = NodeCrypto.generateKeyPairSync("ed25519");
  const body = der(
    SEQUENCE,
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.concat([Buffer.from([1]), NodeCrypto.randomBytes(15)])),
    ED25519,
    NAME,
    ALWAYS,
    NAME,
    publicKey.export({ type: "spki", format: "der" }),
  );
  const signature = NodeCrypto.sign(null, body, privateKey);
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    cert: pem("CERTIFICATE", der(SEQUENCE, body, ED25519, der(0x03, Buffer.from([0]), signature))),
  };
};

const digest = (certificate: NodeCrypto.X509Certificate): string =>
  NodeCrypto.createHash("sha256")
    .update(certificate.publicKey.export({ type: "spki", format: "der" }))
    .digest("hex");

/** What the other end knows this one by. */
export const digestOf = (identity: Identity): string =>
  digest(new NodeCrypto.X509Certificate(identity.cert));

/** The key the other end proved to have; read it once the handshake is over. */
export const peerDigest = (socket: NodeTls.TLSSocket): string | undefined => {
  const certificate = socket.getPeerX509Certificate();
  return certificate === undefined ? undefined : digest(certificate);
};

/** A computer's name at its Mate: nobody without its key can take it. */
export const computerId = (keyDigest: string): string => keyDigest.slice(0, 24);

/** Both ends are ours and of one age: the newest TLS, and no authority but the digest. */
export const TLS_OPTIONS = {
  minVersion: "TLSv1.3",
  rejectUnauthorized: false,
} as const satisfies NodeTls.SecureContextOptions & { readonly rejectUnauthorized: boolean };

/** The first frame at the Mate's address, in the clear: a computer comes, and nothing about which. */
export const KNOCK = JSON.stringify({ computer: 1 });
export const isKnock = (frame: unknown): boolean =>
  typeof frame === "object" && frame !== null && (frame as { computer?: unknown }).computer === 1;

/** The computer's first line inside TLS. */
export interface Asking {
  readonly project: string;
  /** From the line the person pasted: good once, for ten minutes, and for the key that used it. */
  readonly code?: string | undefined;
}
/**
 * The Mate's answer, one line. Only a Mate that proved its key says any of it, so only then does a
 * computer believe that it was forgotten; a cut, a closed socket and a stranger's word say nothing.
 */
export type Answered = "linked" | "forgotten" | "unknown" | "elsewhere" | "busy";

const LINE_BYTES = 4 * 1024;

/** Reads one JSON line and leaves what came after it in the stream. */
export const readLine = (socket: NodeTls.TLSSocket): Promise<unknown> =>
  new Promise((resolve, reject) => {
    let had = Buffer.alloc(0);
    const done = () => {
      socket.off("readable", look);
      socket.off("close", gone);
      socket.off("end", gone);
    };
    const gone = () => {
      done();
      reject(new Error("The connection ended before it began."));
    };
    const look = () => {
      for (let chunk: Buffer | null; (chunk = socket.read() as Buffer | null) !== null;) {
        had = Buffer.concat([had, chunk]);
        const end = had.indexOf(10);
        if (end < 0 && had.length <= LINE_BYTES) continue;
        done();
        if (end < 0 || end > LINE_BYTES) return reject(new Error("Not a line."));
        if (had.length > end + 1) socket.unshift(had.subarray(end + 1));
        try {
          resolve(JSON.parse(had.subarray(0, end).toString("utf8")));
        } catch {
          reject(new Error("Not a line."));
        }
        return;
      }
    };
    socket.on("readable", look);
    socket.once("close", gone);
    socket.once("end", gone);
    look();
  });

/** After how many bytes the computer says how far it is: the Mate's end of a WebSocket cannot feel it. */
export const TOLD_EVERY = 256 * 1024;
/** How far ahead of that the Mate sends: what may wait in its memory, in nginx and on the way. */
export const AHEAD = 2 * 1024 * 1024;
