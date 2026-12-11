/**
 * One-draft mode (prototype): this Mate's Drafts with when each newest commit was made (HQ's
 * `movedAt`), so the conversation places "Saved to #N" under the turn that made it, whether or not
 * a zcp call named the Draft. `undefined` in any other mode.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import type { DraftMove } from "~/components/chat/conversation.logic";
import { useHqAppDetail } from "./useHqAppDetail";

export function useDraftMoves(
  appId: string | undefined,
  mateProjectId: string | undefined,
): ReadonlyArray<DraftMove> | undefined {
  const mode = useAtomValue(shownHqNavigationAtom, (read) =>
    appId === undefined
      ? undefined
      : read.structure?.apps.find((app) => app.id === appId)?.draftMode?.value,
  );
  const listed = useAtomValue(shownHqAppChangesAtom, (every) =>
    appId === undefined ? undefined : every[appId],
  );
  // A Draft leaves HQ's open list as it merges; its own record keeps its last move, so its card
  // stays under the turn that made it through the merge, its Preview build and a reload.
  const { changes: recorded } = useHqAppDetail(appId ?? null);
  return useMemo(() => {
    if (mode !== "one-draft" || mateProjectId === undefined) return undefined;
    return draftMoves(mateProjectId, [...(recorded ?? []), ...(listed ?? [])]);
  }, [listed, mateProjectId, mode, recorded]);
}

/** Each of the Mate's Drafts once, at its latest move either source says. */
export function draftMoves(
  mateProjectId: string,
  changes: ReadonlyArray<{
    readonly number: number;
    readonly mateProjectId?: string | null | undefined;
    readonly movedAt?: string | undefined;
  }>,
): ReadonlyArray<DraftMove> {
  const latest = new Map<number, string>();
  for (const { number, mateProjectId: own, movedAt } of changes) {
    if (own !== mateProjectId || movedAt === undefined) continue;
    const known = latest.get(number);
    if (known === undefined || Date.parse(movedAt) > Date.parse(known)) latest.set(number, movedAt);
  }
  return [...latest].map(([number, movedAt]) => ({ number, movedAt }));
}
