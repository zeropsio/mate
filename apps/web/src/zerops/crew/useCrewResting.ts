/**
 * What a crew with no task says where its task will stand, in the crews' card under the top bar
 * (`CrewRestingOver`): what its card in the Crew tab says there (`crewTabLine`), with the same give
 * (`useCrewGiving`). `named` where it says its name alone: before it is read, and for a reader who may
 * not run it.
 */
import { crewCopies, crewTabLine } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import type { MateBarCrew } from "@t3tools/client-runtime/zerops/mateBar";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useState } from "react";

import { useMateOfEnvironment } from "../accountEnvironments";
import { useAskMate } from "../useAskMate";
import { useCrewsOfMate } from "./useCrew";
import { useCrewAccess } from "./useCrewAccess";
import { type CrewGiving, type CrewNewTask, useCrewGiving } from "./useCrewGiving";
import { useCrewMeterOf } from "./useCrewMeter";

export type CrewResting =
  | { readonly kind: "named" }
  /** Its builders' copies are being made. */
  | { readonly kind: "setup" }
  /** One could not be: whose and why, in a sentence. */
  | { readonly kind: "setup-failed"; readonly said: string }
  | {
      readonly kind: "give";
      /** Nobody leads it, so nobody could plan a task. */
      readonly off: boolean;
      /** A press at it waits: it is not current, or one is on its way. */
      readonly busy: boolean;
      readonly giving: CrewGiving;
      /** Why the last give gave nothing. */
      readonly failure: string | null;
    };

export function useCrewResting({
  environmentId,
  crew,
  mateName,
  threadRef,
}: {
  readonly environmentId: EnvironmentId;
  readonly crew: MateBarCrew;
  readonly mateName: string;
  /** The conversation an ask to the Mate goes to; its main one off a conversation. */
  readonly threadRef: ScopedThreadRef | null;
}): {
  readonly resting: CrewResting;
  /** Stands whatever the crew says at rest: a task may be being written in it. */
  readonly newTask: CrewNewTask | null;
} {
  const read = useCrewsOfMate(environmentId).find((row) => row.crewId === crew.id)?.crew;
  const snapshot = read?.snapshot ?? null;
  const access = useCrewAccess(environmentId, snapshot);
  const { meter } = useCrewMeterOf(environmentId)(snapshot);
  const mateProjectId = useMateOfEnvironment(environmentId)?.projectId;
  const askMate = useAskMate();
  const [failure, setFailure] = useState<string | null>(null);
  const { giving, newTask } = useCrewGiving({
    environmentId,
    crewId: crew.id,
    crewName: crew.name,
    meter,
    hasLead: crew.seats.some((seat) => seat.kind === "lead"),
    mateName,
    landing: snapshot?.landing,
    onAskMate: (ask) => {
      askMate(mateProjectId, ask, { threadId: threadRef?.threadId });
      return Promise.resolve(null);
    },
    onFailure: setFailure,
  });
  const at = (resting: CrewResting) => ({ resting, newTask });
  if (snapshot === null || access.crew !== null) return at({ kind: "named" });
  const line = crewTabLine({
    mode: "shown",
    seats: crew.seats,
    atWork: false,
    upNext: undefined,
    copies: crewCopies(snapshot.crewmates),
    crewId: crew.id,
    needs: snapshot.attention,
    crewmates: snapshot.crewmates,
  });
  switch (line.kind) {
    case "setup":
      return at({ kind: "setup" });
    case "setup-failed":
      return at({ kind: "setup-failed", said: line.said });
    case "give":
      return at({
        kind: "give",
        off: line.off !== null,
        busy: read?.current !== true || access.reading || giving.giving !== null,
        giving,
        failure,
      });
    default:
      return at({ kind: "named" });
  }
}
