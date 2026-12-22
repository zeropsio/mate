/**
 * What a screen holds of the Mate door (`mateRow`, `orgMateRows`) until it names a Mate to read
 * or the account store answers: no Mate, called "Mate", not up, wearing the unread face.
 */
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import { recordedMateFace } from "@t3tools/client-runtime/zerops";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import type { MateTintId } from "@t3tools/shared/brand";
import { Atom } from "effect/reactivity";

/** The face of a Mate whose row is not read: the door's unread face (`recordedMateFace`). */
const UNREAD_FACE = recordedMateFace(undefined);

export const NO_MATE_ROW = Atom.make<MateRowFacts>({
  mate: false,
  name: MATE_WORD,
  up: false,
  version: undefined,
  updateFailed: false,
  noContainer: false,
  automated: false,
  moment: undefined,
  ownMoment: undefined,
  face: UNREAD_FACE,
  application: undefined,
  stop: undefined,
  deleting: false,
  mine: undefined,
  actsForViewer: false,
  crewWorks: false,
  crewActive: false,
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
export function rowTint(
  rows: Readonly<Record<string, MateRowFacts>>,
  projectId: string,
): MateTintId {
  return rowFace(rows, projectId).tint;
}

/** `mate.name` of `projectId` in the organization's rows, "Mate" where none is read. */
export function rowName(rows: Readonly<Record<string, MateRowFacts>>, projectId: string): string {
  return rows[projectId]?.name ?? MATE_WORD;
}

/** `mate.application`'s id of `projectId` in the organization's rows; none where none is read. */
export function rowAppId(
  rows: Readonly<Record<string, MateRowFacts>>,
  projectId: string,
): string | undefined {
  return rows[projectId]?.application?.id;
}

/** `mate.state`'s stop of `projectId` in the organization's rows: its computer is stopped. */
export function rowStopped(
  rows: Readonly<Record<string, MateRowFacts>>,
  projectId: string,
): boolean {
  return rows[projectId]?.stop === "stopped";
}
