/**
 * Whether the Mate names a new crew itself (`capabilities.crewIds`): a crew-files write naming no
 * crew makes one under an id it picks. An older Mate refuses such a write, so New crew is offered
 * only where it works, and the Mate's update in its place elsewhere.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "~/state/environments";

export function useMateMakesCrews(environmentId: EnvironmentId): boolean {
  return useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.crewIds === true;
}
