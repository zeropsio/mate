/** The face vocabulary and the tint a name asks for, shared by clients and the HQ switch. */
import { MATE_SHAPE_IDS, MATE_TINT_IDS, type MateShapeId, type MateTintId } from "./brand.ts";

/** A Mate's face: the colour and the shape its person picked for it. */
export interface ZeropsMateFace {
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
}

/**
 * A face as HQ records it. A part this client does not know — a tint or a
 * shape a newer client added — is absent (`mateTints.ts` says what is worn
 * then).
 */
export interface ZeropsMateFaceTag {
  readonly tint: MateTintId | undefined;
  readonly shape: MateShapeId | undefined;
}

const TINT_VALUES: ReadonlySet<string> = new Set(MATE_TINT_IDS);
const SHAPE_VALUES: ReadonlySet<string> = new Set(MATE_SHAPE_IDS);

/** A face as HQ records it: `<tint>:<shape>`; parts after the shape are a newer client's. */
export function readMateFace(value: string): ZeropsMateFaceTag | undefined {
  if (readFaces.has(value)) return readFaces.get(value);
  const face = readMateFaceOnce(value);
  // A handful of faces per account: emptied whole on the rare overflow.
  if (readFaces.size >= READ_FACES_HELD) readFaces.clear();
  readFaces.set(value, face);
  return face;
}

/** Faces read, by their value: every row reads its Mate's on every render, the same answer. */
const READ_FACES_HELD = 256;
const readFaces = new Map<string, ZeropsMateFaceTag | undefined>();

function readMateFaceOnce(value: string): ZeropsMateFaceTag | undefined {
  // Parts past these two are a newer client's; the ones this one knows still read.
  const [tint, shape] = value.split(":");
  const face = {
    tint: tint !== undefined && TINT_VALUES.has(tint) ? (tint as MateTintId) : undefined,
    shape: shape !== undefined && SHAPE_VALUES.has(shape) ? (shape as MateShapeId) : undefined,
  };
  if (face.tint === undefined && face.shape === undefined) return undefined;
  return face;
}

/** A face in the grammar HQ records it in (`readMateFace`). */
export function formatMateFace(face: ZeropsMateFace): string {
  return `${face.tint}:${face.shape}`;
}

/** FNV-1a over the name's code units — small, stable, and even over eight buckets. */
function hashName(name: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function normalize(name: string): string {
  return name.trim().toLowerCase();
}

/** The tint a name asks for on its own, before any clash is resolved. */
export function preferredMateTint(name: string): MateTintId {
  return MATE_TINT_IDS[hashName(normalize(name)) % MATE_TINT_IDS.length]!;
}
