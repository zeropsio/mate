import type { PlaceAsker, PlaceRowAction } from "@t3tools/client-runtime/data/projections/place";
import { useCallback, useMemo } from "react";

import { useFixMates, useFixMatesSettled } from "./fixMates";
import { useAskMate } from "./useAskMate";

/**
 * Where a place's row asks a Mate to pick the front door (`placeRows`, which decides the ask): the
 * person's own Mate in the project they last talked to, as a failing place asks it (`useFixMates`),
 * or none, once their Mates' listing settles (`useFixMatesSettled`), and reading until then; and
 * the press, which writes that Mate's composer unsent.
 */
export function useFrontDoorAsk(groupId: string): {
  readonly asker: PlaceAsker;
  readonly ask: (action: PlaceRowAction) => void;
} {
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const settled = useFixMatesSettled();
  const askMate = useAskMate();
  const mateProjectId = fixer?.mateProjectId;
  const name = fixer?.name;
  // Chosen once, when the listing settles: never one Mate and then another, nor none and then one.
  const asker = useMemo((): PlaceAsker => {
    if (!settled) return { kind: "reading" };
    return mateProjectId === undefined || name === undefined
      ? { kind: "none" }
      : { kind: "mate", mateProjectId, name };
  }, [mateProjectId, name, settled]);
  const ask = useCallback(
    (action: PlaceRowAction) => {
      if (action.ask !== undefined)
        askMate(action.ask.mateProjectId, action.ask.prompt, { send: false });
    },
    [askMate],
  );
  return useMemo(() => ({ asker, ask }), [asker, ask]);
}
