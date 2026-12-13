/**
 * What a Mate's view reads of its birth: the runtimes its workspace brings, and the step a setup's
 * line draws (`chiefSetupSteps`).
 *
 * @module birthProgress
 */

import type { ServiceStatus } from "./platformStatus.ts";
import type { ZeropsService } from "./api/service.ts";
import type { RecipeRuntimeRole } from "./recipeTier.ts";
import { isStageHostname } from "./servicePairs.ts";
import { isRuntimeService } from "./topology.ts";

/** One runtime a Mate brings up after closing its project off. */
export interface BirthRuntimeFact {
  readonly hostname: string;
  readonly role: RecipeRuntimeRole;
  /** The service, once the project lists it. */
  readonly service?: { readonly id: string; readonly status: ServiceStatus };
}

export type BirthStepState = "waiting" | "active" | "done" | "failed";

/** A step a setup's line draws. */
export interface BirthLineStep {
  readonly id: string;
  readonly label: string;
  readonly state: BirthStepState;
  /** A person-readable sentence for the active or failed step. */
  readonly detail?: string;
}

/**
 * The runtimes of a Mate's workspace, read off its project's own services by hostname, a stage
 * half by the pairing's stem (`isStageHostname`): the listing's order is its own and changes
 * between reads, so by hostname it reads the same.
 */
export function birthRuntimes(
  services: ReadonlyArray<ZeropsService>,
): ReadonlyArray<BirthRuntimeFact> {
  return services
    .filter((service) => service.isSystem !== true && isRuntimeService(service))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((service) => ({
      hostname: service.name,
      role: isStageHostname(service.name) ? "stage" : "dev",
      service: { id: service.id, status: service.status },
    }));
}
