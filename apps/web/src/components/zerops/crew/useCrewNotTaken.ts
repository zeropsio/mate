import { crewNotTakenLine } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewTakeRefused, ScopedThreadRef } from "@t3tools/contracts";

import { usePanelDraws } from "~/components/chat/conversationWatch";
import { openCrewView } from "~/zerops/crew/crewTab";

export interface CrewNotTaken {
  readonly refused: CrewTakeRefused;
  readonly mateName: string;
  readonly threadRef: ScopedThreadRef;
}

/**
 * What a task's card says where the crew its Take named did not take it, and what opens that crew,
 * where it is set up again: the crews' list for a crew that is gone; `null` where this reader or
 * this Mate has no crews to open.
 */
export function useCrewNotTaken({ refused, mateName, threadRef }: CrewNotTaken): {
  readonly words: string;
  readonly open: (() => void) | null;
} {
  const opens = usePanelDraws({ kind: "crew" }) && refused.reason !== "unavailable";
  const crew = refused.reason === "no-crew" ? undefined : refused.crewId;
  return {
    words: crewNotTakenLine(refused, mateName),
    open: opens
      ? () => openCrewView(threadRef, crew === undefined ? null : { kind: "crew", crew })
      : null,
  };
}
