import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { crewSeatOpens } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { buildThreadRouteParams } from "~/threadRoutes";
import { openCrewView } from "./crewTab";

/** A crew as `crewSeatOpens` reads it: its id and, per seat, its conversation in that crew. */
export interface CrewSeatsOpened {
  readonly id: string;
  readonly seats: ReadonlyArray<{ readonly handle: string; readonly chat: ThreadId | null }>;
}

/**
 * A crewmate's face pressed for its crew, wherever a crew's faces stand (the app bar's crews, a
 * task's card): it goes where `crewSeatOpens` says, its conversation in that crew, else its page
 * in the Crew tab of `crewTab`, the conversation that draws one (`null` where none is drawn).
 */
export function useOpenCrewSeat(
  environmentId: EnvironmentId,
  crewTab: ScopedThreadRef | null,
): (crew: CrewSeatsOpened, handle: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (crew, handle) => {
      const opens = crewSeatOpens(crew, handle);
      if (opens.kind === "conversation")
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, opens.thread)),
        });
      else if (crewTab !== null)
        openCrewView(crewTab, { kind: "crewmate", handle: opens.handle, crew: opens.crewId });
    },
    [crewTab, environmentId, navigate],
  );
}
