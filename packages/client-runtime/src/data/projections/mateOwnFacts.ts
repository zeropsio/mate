import type { MatePartsValue, PlacementValue } from "../families/hqNavigation.ts";
import type { ProjectionReads } from "../store.ts";

/** What HQ decides of a Mate for the reader; each field is absent while HQ has not said it. */
export type MateOwnFacts = Pick<MatePartsValue, "state" | "waitsOnViewer" | "unseen">;

/**
 * Reads the Mate's own `mate:<projectId>`. A field that this value does not carry is read from
 * the Mate's `placement`, because HQ still sends it on both.
 */
export function mateOwnFacts(
  read: ProjectionReads,
  projectId: string,
  { mate, person }: PlacementValue,
): MateOwnFacts {
  const placed: MateOwnFacts = {
    state: mate?.state,
    waitsOnViewer: person?.waitsOnViewer,
    unseen: person?.unseen,
  };
  const parts = read.fact("mateParts", projectId);
  if (parts.kind !== "known") return placed;
  const own = parts.value;
  return {
    state: own.state ?? placed.state,
    waitsOnViewer: own.waitsOnViewer ?? placed.waitsOnViewer,
    // `null` is HQ's word that it has no count, so only an absent field is read from the placement.
    unseen: own.unseen === undefined ? placed.unseen : own.unseen,
  };
}
