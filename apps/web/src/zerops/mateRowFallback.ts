/**
 * What a screen holds of the Mate door (`mateRow`, `orgMateRows`) until it names a Mate to read
 * or the account store answers: no Mate, called "Mate", not up, wearing the unread face.
 */
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { Atom } from "effect/reactivity";

type MateTint = MateRowFacts["face"]["tint"];

/** The tint of a Mate whose row is not read: the door's unread face. */
const UNREAD_TINT: MateTint = "slate";
const UNREAD_FACE: MateRowFacts["face"] = { tint: UNREAD_TINT, shape: "squircle" };

export const NO_MATE_ROW = Atom.make<MateRowFacts>({
  mate: false,
  name: MATE_WORD,
  up: false,
  version: undefined,
  updateFailed: false,
  automated: false,
  moment: undefined,
  face: UNREAD_FACE,
});

export const NO_MATE_ROWS = Atom.make<Readonly<Record<string, MateRowFacts>>>({});

/** `mate.face` of `projectId` in the organization's rows, the unread one where none is read. */
export function rowFace(
  rows: Readonly<Record<string, MateRowFacts>>,
  projectId: string,
): MateRowFacts["face"] {
  return rows[projectId]?.face ?? UNREAD_FACE;
}

/** `mate.face`'s tint of `projectId` in the organization's rows. */
export function rowTint(rows: Readonly<Record<string, MateRowFacts>>, projectId: string): MateTint {
  return rowFace(rows, projectId).tint;
}

/** `mate.name` of `projectId` in the organization's rows, "Mate" where none is read. */
export function rowName(rows: Readonly<Record<string, MateRowFacts>>, projectId: string): string {
  return rows[projectId]?.name ?? MATE_WORD;
}
