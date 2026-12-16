import type { PlaceAsker, PlaceRowAction } from "@t3tools/client-runtime/data/projections/place";
import { useCallback, useMemo } from "react";

import { useFixMates } from "./fixMates";
import { useAskMate } from "./useAskMate";

/**
 * Where a place's row asks a Mate to pick the front door (`placeRows`, which decides the ask): the
 * person's own Mate in the project they last talked to, as a failing place asks it (`useFixMates`),
 * none where they have none here; and the press, which writes that Mate's composer unsent.
 */
export function useFrontDoorAsk(groupId: string): {
  readonly asker: PlaceAsker | undefined;
  readonly ask: (action: PlaceRowAction) => void;
} {
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const askMate = useAskMate();
  const mateProjectId = fixer?.mateProjectId;
  const name = fixer?.name;
  const asker = useMemo(
    () => (mateProjectId === undefined || name === undefined ? undefined : { mateProjectId, name }),
    [mateProjectId, name],
  );
  const ask = useCallback(
    (action: PlaceRowAction) => {
      if (action.ask !== undefined)
        askMate(action.ask.mateProjectId, action.ask.prompt, { send: false });
    },
    [askMate],
  );
  return useMemo(() => ({ asker, ask }), [asker, ask]);
}
