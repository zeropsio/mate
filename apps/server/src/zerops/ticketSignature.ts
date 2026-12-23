// @effect-diagnostics nodeBuiltinImport:off
/**
 * ticketSignature — whether a presented ticket may cost one of the Mate's redeem slots. HQ signs
 * every ticket it issues (mate-hq `spec/mate-link.md`, Ticket signature): `m1.` + base64url of
 * 21 bytes (`kid`, expiry in Unix seconds big-endian, 16 random) + `.` + base64url of an Ed25519
 * signature over `mate-ticket-v1|` + the Mate's own project id + `|` + those bytes. A Mate that
 * holds HQ's key refuses unasked a signed ticket it cannot verify, and an unsigned one once HQ
 * says it issues none; one that holds no key asks HQ about every ticket, as before.
 *
 * The same keys sign the proof of a key HQ hands a new Mate (Key hand-over): `k1.` + the same two
 * parts, the signature over `mate-key-v1|` + the Mate's project id + `|` + the 21 bytes + the
 * key's SHA-256. The Mate judges its expiry itself, by its own clock.
 *
 * @module ticketSignature
 */
import * as NodeCrypto from "node:crypto";

/** What `GET /api/mate/ticket-keys` answered last: HQ's keys, and whether it issues unsigned tickets. */
export interface TicketKeys {
  readonly keys: ReadonlyArray<{ readonly kid: number; readonly publicKey: string }>;
  readonly refuseUnsigned: boolean;
}
export const NO_TICKET_KEYS: TicketKeys = { keys: [], refuseUnsigned: false };

const PAYLOAD_BYTES = 21;
const SIGNATURE_BYTES = 64;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

const decode = (part: string | undefined): Buffer | undefined =>
  part !== undefined && BASE64URL.test(part) ? Buffer.from(part, "base64url") : undefined;

const publicKeyOf = (publicKey: string) => {
  const raw = decode(publicKey);
  if (raw?.length !== 32) return undefined;
  try {
    return NodeCrypto.createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: raw.toString("base64url") },
      format: "jwk",
    });
  } catch {
    return undefined;
  }
};

/** The payload and signature of `prefix` + base64url + `.` + base64url; none for any other form. */
const signedParts = (signed: string, prefix: string) => {
  const parts = signed.split(".");
  if (parts.length !== 3 || parts[0] !== prefix) return undefined;
  const payload = decode(parts[1]);
  const signature = decode(parts[2]);
  return payload?.length === PAYLOAD_BYTES && signature?.length === SIGNATURE_BYTES
    ? { payload, signature }
    : undefined;
};

/** Whether the key named by the payload's first byte signed `message`. */
const signatureVerdict = (
  { payload, signature }: { readonly payload: Buffer; readonly signature: Buffer },
  message: ReadonlyArray<Uint8Array>,
  held: TicketKeys,
): "signed" | "refuse" | "unknownKey" => {
  const key = held.keys.find(({ kid }) => kid === payload[0]);
  if (key === undefined) return "unknownKey";
  const publicKey = publicKeyOf(key.publicKey);
  if (publicKey === undefined) return "refuse";
  try {
    return NodeCrypto.verify(null, Buffer.concat(message), publicKey, signature)
      ? "signed"
      : "refuse";
  } catch {
    return "refuse";
  }
};

/**
 * Whether the Mate asks HQ about `ticket` (`ask`), refuses it unasked (`refuse`), or holds no key
 * of the ticket's `kid` (`unknownKey`: HQ may have a new key the Mate has not read yet).
 *
 * The Mate does not check a ticket's expiry, because its clock may be off. An old ticket opens no
 * connection: HQ's redeem refuses one that is expired, already redeemed or of an ended session.
 * Each time an old ticket is presented, it still costs one ask. For HTTP requests a ticket counts
 * only while the connection it opened is open (`EnvironmentAuth.zeropsLayer`).
 */
export const ticketVerdict = (
  ticket: string,
  input: {
    readonly projectId: string | undefined;
    readonly held: TicketKeys;
  },
): "ask" | "refuse" | "unknownKey" => {
  if (input.held.keys.length === 0 || input.projectId === undefined) return "ask";
  if (!ticket.startsWith("m1.")) return input.held.refuseUnsigned ? "refuse" : "ask";
  const parts = signedParts(ticket, "m1");
  if (parts === undefined) return "refuse";
  const signed = [Buffer.from(`mate-ticket-v1|${input.projectId}|`), parts.payload];
  const verdict = signatureVerdict(parts, signed, input.held);
  return verdict === "signed" ? "ask" : verdict;
};

/**
 * Whether `proof` shows that HQ hands `key` to the Mate of `projectId` now (`holds`), or names a
 * key of HQ's that the Mate does not hold (`unknownKey`).
 */
export const keyProofVerdict = (
  { key, proof }: { readonly key: string; readonly proof: string },
  input: {
    readonly projectId: string | undefined;
    readonly held: TicketKeys;
    readonly nowMs: number;
  },
): "holds" | "refuse" | "unknownKey" => {
  const parts = signedParts(proof, "k1");
  if (input.projectId === undefined || parts === undefined) return "refuse";
  if (input.nowMs >= parts.payload.readUInt32BE(1) * 1_000) return "refuse";
  const keyHash = NodeCrypto.createHash("sha256").update(key).digest();
  const signed = [Buffer.from(`mate-key-v1|${input.projectId}|`), parts.payload, keyHash];
  const verdict = signatureVerdict(parts, signed, input.held);
  return verdict === "signed" ? "holds" : verdict;
};
