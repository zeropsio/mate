/**
 * A crew's task's card shown where it stands (`crewTaskCardOf`): the conversation its run reports
 * to is opened where another is shown, and the card is scrolled into view and rung there
 * (`showAskInConversation`), read back to through earlier turns. One outcome for every press that
 * names a crew's task: the Crew tab's task.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { buildThreadRouteParams } from "../../../threadRoutes";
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
