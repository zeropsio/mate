/**
 * What a Mate's crews take from a client, by its capabilities.
 *
 * New crew: the Mate names a new crew itself (`capabilities.crewIds`) and applies it in the same
 * put (`capabilities.crewCreate`), so a Create is one job of the Mate's. An older Mate refuses
 * such a write or ignores its presses, so New crew is offered only where it works, and the Mate's
 * update in its place elsewhere.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "~/state/environments";

export function useMateMakesCrews(environmentId: EnvironmentId): boolean {
  const capabilities = useEnvironment(environmentId)?.serverConfig?.environment?.capabilities;
  return capabilities?.crewIds === true && capabilities.crewCreate === true;
}

/** The Mate presses what a crew-files put carries after its write (`capabilities.crewCreate`). */
export function useMateRunsCrewPresses(environmentId: EnvironmentId | null): boolean {
  return (
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.crewCreate === true
  );
}

/** The Mate starts the crew a Board Take names itself (`capabilities.crewTake`, Board protocol 6). */
export function useMateTakesCrews(environmentId: EnvironmentId | null): boolean {
  return useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.crewTake === true;
}
