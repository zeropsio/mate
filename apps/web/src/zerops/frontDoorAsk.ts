import type { PlaceAsker, PlaceRowAction } from "@t3tools/client-runtime/data/projections/place";
import { useCallback, useMemo, useState } from "react";

import { useFixMates, useFixMatesSettled } from "./fixMates";
import { useAskMate } from "./useAskMate";

const READING: PlaceAsker = { kind: "reading" };

/**
 * Where a place's row asks a Mate to pick the front door (`placeRows`, which decides the ask): the
 * person's own Mate in the project they last talked to, as a failing place asks it (`useFixMates`),
 * or none, chosen once their Mates' listing settles (`useFixMatesSettled`) and held for as long as
 * the page shows the project, reading until then; and the press, which writes that Mate's
 * composer unsent.
 */
export function useFrontDoorAsk(groupId: string): {
  readonly asker: PlaceAsker;
  readonly ask: (action: PlaceRowAction) => void;
} {
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const settled = useFixMatesSettled();
  const askMate = useAskMate();
  // The first settled choice for this project, kept: a press's label never changes under the
  // cursor, from one Mate to another or from none to one, while the listing keeps moving.
  const [held, setHeld] = useState<{ readonly groupId: string; readonly asker: PlaceAsker }>();
  const chosen = held?.groupId === groupId ? held.asker : undefined;
  if (chosen === undefined && settled)
    setHeld({
      groupId,
      asker:
        fixer === undefined
          ? { kind: "none" }
          : { kind: "mate", mateProjectId: fixer.mateProjectId, name: fixer.name },
    });
  const asker = chosen ?? READING;
  const ask = useCallback(
    (action: PlaceRowAction) => {
      if (action.ask !== undefined)
        askMate(action.ask.mateProjectId, action.ask.prompt, { send: false });
    },
    [askMate],
  );
  return useMemo(() => ({ asker, ask }), [asker, ask]);
}
