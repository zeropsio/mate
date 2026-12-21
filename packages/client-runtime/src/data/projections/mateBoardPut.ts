/**
 * Whether the reader may put a task on a Mate's application's Board for that Mate (a direct put
 * naming it, `forMate`), from what is read of it: the organization's placements, the Mate's row
 * and its application's offers.
 *
 * @module data/projections/mateBoardPut
 */
import type { MateBoardPut } from "./work/index.ts";

export interface MateBoardPutFacts {
  /** The organization's placements are read whole: a Mate absent from them is gone. */
  readonly placementsRead: boolean;
  readonly mate: boolean;
  readonly deleting: boolean;
  readonly application: { readonly id: string; readonly name?: string | undefined } | undefined;
  /** Whether the reader may put a New task there (`boardOffers.put`); `undefined` while not read. */
  readonly mayPut: (appId: string) => boolean | undefined;
}

export function mateBoardPutOf(facts: MateBoardPutFacts): MateBoardPut {
  // Placements read in part may still bring the Mate: it is not called gone on a guess.
  if (!facts.placementsRead) return { kind: "reading" };
  if (!facts.mate || facts.deleting) return { kind: "gone" };
  if (facts.application === undefined) return { kind: "unplaced" };
  const { id: appId, name: appName } = facts.application;
  const put = facts.mayPut(appId);
  if (put === undefined) return { kind: "reading" };
  return put ? { kind: "ready", appId, appName } : { kind: "notDeveloper", appName };
}
