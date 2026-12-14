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
 * A crewmate's face for its crew, wherever a crew's faces stand (the app bar's crews, a task's
 * card and its side panel): the press that goes where `crewSeatOpens` says, its conversation in
 * that crew, else its page in the Crew tab of `crewTab`, the conversation that draws one. `null`
 * where that page is all it would open and no Crew tab is drawn (`crewTab` `null`): the face is
 * then no press, never a dead one.
 */
export function useOpenCrewSeat(
  environmentId: EnvironmentId,
  crewTab: ScopedThreadRef | null,
): (crew: CrewSeatsOpened, handle: string) => (() => void) | null {
  const navigate = useNavigate();
  return useCallback(
    (crew, handle) => {
      const opens = crewSeatOpens(crew, handle);
      if (opens.kind === "conversation")
        return () =>
          void navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(scopeThreadRef(environmentId, opens.thread)),
          });
      if (crewTab === null) return null;
      return () =>
        openCrewView(crewTab, { kind: "crewmate", handle: opens.handle, crew: opens.crewId });
    },
    [crewTab, environmentId, navigate],
  );
}
