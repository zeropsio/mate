/**
 * A crew's task's card shown where it stands (`crewTaskCardOf`): the conversation its run reports
 * to is opened where another is shown, and the card is scrolled into view and rung there
 * (`showAskInConversation`), read back to through earlier turns. One outcome for every press that
 * names a crew's task: the Crew tab's task, a crew's Needs you row (`openCrewTask`).
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, type ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { buildThreadRouteParams } from "../../../threadRoutes";
import { openCrewView } from "../../../zerops/crew/crewTab";
import { showAskInConversation } from "../../ask/askReveal";
import type { CrewTaskCardPlace } from "../../chat/conversationCards.logic";

export function useShowCrewTask(environmentId: EnvironmentId): (place: CrewTaskCardPlace) => void {
  const navigate = useNavigate();
  return useCallback(
    (place: CrewTaskCardPlace) => {
      const conversation = scopeThreadRef(environmentId, ThreadId.make(place.conversationId));
      // Only that conversation's list takes the reveal, once it is shown and placed.
      showAskInConversation({
        askId: place.cardId,
        holds: place.holds,
        conversation: scopedThreadKey(conversation),
        known: true,
      });
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(conversation),
      });
    },
    [environmentId, navigate],
  );
}

/**
 * A Mate's conversation opened on its Crew tab, which shows the task's card of `crewId`'s run, or
 * the run of the crew at work for `null`, once the tab reads the crew (`CrewTabAsk` `task`).
 */
export function openCrewTask(conversation: ScopedThreadRef, crewId: string | null): void {
  openCrewView(conversation, { kind: "task", crew: crewId });
}
