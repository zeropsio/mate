/**
 * The engine crew's part in an update's drain: a running operation. A crewmate's turn is a run of
 * its own conversation, which the engine's proof holds an update for by that run's own state (the
 * crew's `active` only mirrors it, and can outlive it); the crew's effects are rows the engine's
 * proof counts too, a turn the update holds back aside. Everything else the crew keeps is its
 * record and outlives the restart as it stands: a carry-on owed, a run waiting on its person, a
 * queued task or an open question never holds an update, however long the person takes.
 */
import type { CrewOperation } from "@t3tools/contracts";

import type { UpdateIdleFacts } from "../../../update/MateUpdateDrain.ts";

export interface CrewUpdateFrame {
  readonly operations?: ReadonlyArray<Pick<CrewOperation, "status">> | undefined;
}

export const crewEngineUpdateFacts = (frame: CrewUpdateFrame): UpdateIdleFacts => {
  const running = (frame.operations ?? []).some((operation) => operation.status === "running");
  return running
    ? { idle: false, blockers: ["crew operation running"] }
    : { idle: true, blockers: [] };
};
