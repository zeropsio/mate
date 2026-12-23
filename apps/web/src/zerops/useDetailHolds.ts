/**
 * Holds one detail read per owner while the caller is drawn with it: one owner joining or leaving
 * takes or lets go of its own hold only, never the others'. `demandOf` names an owner's read; it is
 * a module-level function, so the holds follow the owners alone.
 */
import type { DetailDemand } from "@t3tools/client-runtime/data";
import { useEffect, useRef } from "react";

import { useAccountDataOptional } from "./ZeropsAccountData";

/**
 * Lets a leaving view's hold go once the view taking its place has mounted in the same commit: what
 * both draw is held throughout, never asked for twice.
 */
export const letGoAfterHandOver = (release: () => void): void => queueMicrotask(release);

export function useDetailHolds(
  ownerIds: ReadonlyArray<string>,
  demandOf: (ownerId: string) => DetailDemand,
): void {
  const demandDetail = useAccountDataOptional()?.demandDetail;
  const holds = useRef<{
    readonly demandDetail: typeof demandDetail;
    readonly released: Map<string, () => void>;
  }>({ demandDetail: undefined, released: new Map() });
  const key = ownerIds.join("\n");
  useEffect(() => {
    // Another account's observation: every hold moves to it.
    if (holds.current.demandDetail !== demandDetail) {
      for (const release of holds.current.released.values()) release();
      holds.current = { demandDetail, released: new Map() };
    }
    const { released } = holds.current;
    const drawn = new Set(key === "" ? [] : key.split("\n"));
    for (const [ownerId, release] of released)
      if (!drawn.has(ownerId)) {
        release();
        released.delete(ownerId);
      }
    if (demandDetail === undefined) return;
    for (const ownerId of drawn)
      if (!released.has(ownerId)) released.set(ownerId, demandDetail(demandOf(ownerId)));
  }, [demandDetail, demandOf, key]);
  useEffect(
    () => () => {
      for (const release of holds.current.released.values()) letGoAfterHandOver(release);
      holds.current = { demandDetail: undefined, released: new Map() };
    },
    [],
  );
}
