import type { PlaceAsker, PlaceRowAction } from "@t3tools/client-runtime/data/projections/place";
import { useCallback, useMemo, useState } from "react";

import { useFixMates, useFixMatesSettled } from "./fixMates";
import { useAskMate } from "./useAskMate";

const READING: PlaceAsker = { kind: "reading" };
const NONE: PlaceAsker = { kind: "none" };

/**
 * Which Mate a project's place rows ask to pick the front door, given the one held so far: a held
 * Mate stays while it is still offered, so a press's label never moves from one Mate to another
 * under the cursor; a held "none" stays, so no press appears under it. Otherwise, once the listing
 * settles, the first Mate offered, or none; reading until then. A held Mate that leaves the list is
 * never kept: its press would ask a Mate that is gone.
 */
export function frontDoorAsker(
  held: PlaceAsker | undefined,
  offered: ReadonlyArray<{ readonly mateProjectId: string; readonly name: string }>,
  settled: boolean,
): PlaceAsker {
  if (held?.kind === "none") return held;
  if (held?.kind === "mate" && offered.some((mate) => mate.mateProjectId === held.mateProjectId))
    return held;
  if (!settled) return READING;
  const first = offered[0];
  return first === undefined
    ? NONE
    : { kind: "mate", mateProjectId: first.mateProjectId, name: first.name };
}

/**
 * Where a place's row asks a Mate to pick the front door (`placeRows`, which decides the ask): the
 * person's own Mate in the project they last talked to, as a failing place asks it (`useFixMates`),
 * chosen by `frontDoorAsker` and held per project; and the press, which writes that Mate's
 * composer unsent.
 */
export function useFrontDoorAsk(groupId: string): {
  readonly asker: PlaceAsker;
  readonly ask: (action: PlaceRowAction) => void;
} {
  const offered = useFixMates({ projectId: groupId, groupId });
  const settled = useFixMatesSettled();
  const askMate = useAskMate();
  const [held, setHeld] = useState<{ readonly groupId: string; readonly asker: PlaceAsker }>();
  const kept = held?.groupId === groupId ? held.asker : undefined;
  const asker = frontDoorAsker(kept, offered, settled);
  if (asker !== kept && asker.kind !== "reading") setHeld({ groupId, asker });
  const ask = useCallback(
    (action: PlaceRowAction) => {
      if (action.ask !== undefined)
        askMate(action.ask.mateProjectId, action.ask.prompt, { send: false });
    },
    [askMate],
  );
  return useMemo(() => ({ asker, ask }), [asker, ask]);
}
