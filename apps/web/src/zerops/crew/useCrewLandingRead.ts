import type { EnvironmentId } from "@t3tools/contracts";
import { useEffect } from "react";

import { useMateCommand } from "~/zerops/accountEnvironments";
import { crewCommands } from "./crewCommands";

/**
 * A surface that says a builder's dev service is off main (`refusal`, the crew's words) asks its
 * crew, as it comes up, to read the branch again (`landing`): the new verdict arrives on the feed,
 * so the notice never stands on a read from before a move the Mate's own runs did not make. Quiet:
 * a Mate that does not know the read refuses it, and its notice stands on its last read.
 */
export function useCrewLandingRead(
  environmentId: EnvironmentId | null,
  crewId: string | undefined,
  refusal: string | null,
): void {
  const send = useMateCommand(crewCommands.command, { reportFailure: false });
  useEffect(() => {
    if (environmentId === null || crewId === undefined || refusal === null) return;
    void send({ environmentId, input: { _tag: "landing", crewId } });
  }, [send, environmentId, crewId, refusal]);
}
