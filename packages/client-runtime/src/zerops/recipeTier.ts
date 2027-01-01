import type { ReadTierFacts } from "@t3tools/shared/hqRecipe";
import { isPoolOrSandboxServiceType } from "./infrastructureType.ts";

/** The tier directories, spelled as an application's recipe repository spells them in HQ. */
export { RECIPE_TIER_PATHS, type RecipeTier } from "@t3tools/shared/hqRecipe";

/** A runtime of a tier: a pair's dev half, its stage half, or a public-build utility. */
export type RecipeRuntimeRole = "dev" | "stage" | "utility";

export interface RecipeRuntime {
  readonly hostname: string;
  readonly role: RecipeRuntimeRole;
}

/** A pair's stage half by name: `…stage`, the literal `stage` included. The one answer every site reads. */
export function isStageHostname(hostname: string): boolean {
  return hostname.endsWith("stage");
}

/**
 * A part as people read it, from the stage hostname that is its id on the wire: without the
 * trailing `stage` (`apistage` → `api`), as zcp names a change's preview of it (`apic7`). The one
 * derivation every word that names a part reads; a hostname with nothing before `stage` stays.
 */
export function partName(hostname: string): string {
  const stem = hostname.slice(0, -"stage".length);
  return isStageHostname(hostname) && stem !== "" ? stem : hostname;
}

export function recipeTierServices(facts: ReadTierFacts) {
  return facts.services.map(({ hostname, type, role }) => ({
    hostname,
    role:
      isPoolOrSandboxServiceType(type) || role === "managed"
        ? ("managed" as const)
        : role === "public"
          ? ("utility" as const)
          : isStageHostname(hostname)
            ? ("stage" as const)
            : ("dev" as const),
  }));
}

export function recipeTierRunning(facts: ReadTierFacts) {
  return facts.services
    .filter(({ type }) => !type.startsWith("object-storage"))
    .map((service) => ({
      hostname: service.hostname,
      type: service.type,
      runtime: service.role !== "managed",
      highlyAvailable: service.available,
      copies: service.copies,
      mostCopies: service.most,
      least: { cores: service.minCpu, memoryGb: service.minRam, diskGb: service.minDisk },
    }));
}
