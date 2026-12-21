// @effect-diagnostics nodeBuiltinImport:off
/**
 * ticketSignature — whether a presented ticket may cost one of the Mate's redeem slots. HQ signs
 * every ticket it issues (mate-hq `spec/mate-link.md`, Ticket signature): `m1.` + base64url of
 * 21 bytes (`kid`, expiry in Unix seconds big-endian, 16 random) + `.` + base64url of an Ed25519
 * signature over `mate-ticket-v1|` + the Mate's own project id + `|` + those bytes. A Mate that
 * holds HQ's key refuses unasked a signed ticket it cannot verify, and an unsigned one once HQ
 * says it issues none; one that holds no key asks HQ about every ticket, as before. A ticket's
 * expiry is HQ's to judge (its redeem refuses an expired one): the Mate's clock may be off, and a
 * signed ticket costs at most one ask whenever it is presented, since HQ takes it once.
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

/**
 * Whether the Mate asks HQ about `ticket` (`ask`), refuses it unasked (`refuse`), or holds no key
 * of the ticket's `kid` (`unknownKey`: HQ may have a new key the Mate has not read yet). A
 * verified ticket is still only asked about: HQ alone admits, and takes each ticket once.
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
  const parts = ticket.split(".");
  if (parts.length !== 3) return "refuse";
  const payload = decode(parts[1]);
  const signature = decode(parts[2]);
  if (payload?.length !== PAYLOAD_BYTES || signature?.length !== SIGNATURE_BYTES) return "refuse";
  const key = input.held.keys.find(({ kid }) => kid === payload[0]);
  if (key === undefined) return "unknownKey";
  const publicKey = publicKeyOf(key.publicKey);
  if (publicKey === undefined) return "refuse";
  const signed = Buffer.concat([Buffer.from(`mate-ticket-v1|${input.projectId}|`), payload]);
  try {
    return NodeCrypto.verify(null, signed, publicKey, signature) ? "ask" : "refuse";
  } catch {
    return "refuse";
  }
};
