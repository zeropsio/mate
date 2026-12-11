/**
 * One-draft mode (prototype): this Mate's open Drafts with when each newest commit was made (HQ's
 * `movedAt`), so the conversation places "Saved to #N" under the turn that made it, whether or not
 * a zcp call named the Draft. `undefined` in any other mode.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { useMemo, useRef } from "react";

import type { DraftMove } from "~/components/chat/conversation.logic";

export function useDraftMoves(
  appId: string | undefined,
  mateProjectId: string | undefined,
): ReadonlyArray<DraftMove> | undefined {
  const mode = useAtomValue(shownHqNavigationAtom, (read) =>
    appId === undefined
      ? undefined
      : read.structure?.apps.find((app) => app.id === appId)?.draftMode?.value,
  );
  const changes = useAtomValue(shownHqAppChangesAtom, (every) =>
    appId === undefined ? undefined : every[appId],
  );
  // A Draft leaves HQ's open list as it merges: its last move stays, so its card stays where it
  // stood through the merge and its Preview build.
  const seen = useRef(new Map<number, string>());
  return useMemo(() => {
    if (mode !== "one-draft" || mateProjectId === undefined) return undefined;
    for (const change of changes ?? []) {
      if (change.mateProjectId === mateProjectId && change.movedAt !== undefined)
        seen.current.set(change.number, change.movedAt);
    }
    return [...seen.current].map(([number, movedAt]) => ({ number, movedAt }));
  }, [changes, mateProjectId, mode]);
}
