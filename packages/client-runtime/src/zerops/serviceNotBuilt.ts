/**
 * A service a Mate's project came with that Zerops did not build: which still stand so, and the one
 * sentence that says it, at the Mate's name and in the turn HQ's notice of it woke.
 *
 * @module zerops/serviceNotBuilt
 */
import type { HqMateFailedService } from "@t3tools/shared/hqStream";

import { serviceStatusIn, type BareServiceWord, type ServiceStatus } from "./platformStatus.ts";

/** Why Zerops built nothing of a service, for the codes a person can read a cause in. */
const WHY = new Map([["zeropsYamlSetupNotFound", "its code has no zerops.yaml setup for it"]]);

/** "Its code has no zerops.yaml setup for it."; none where its code says nothing. */
export function serviceNotBuiltWhy(service: {
  readonly code?: string | undefined;
}): string | undefined {
  const why = WHY.get(service.code ?? "");
  return why === undefined ? undefined : `${why.charAt(0).toUpperCase()}${why.slice(1)}.`;
}

/** "worker didn’t build: its code has no zerops.yaml setup for it."; no cause where its code says nothing. */
export function serviceNotBuiltWords(service: {
  readonly name: string;
  readonly code?: string | undefined;
}): string {
  const why = WHY.get(service.code ?? "");
  const said = `${service.name} didn’t build`;
  return why === undefined ? `${said}.` : `${said}: ${why}.`;
}

/** What a service that never ran is: waiting for its first deploy, or failed as it was made. */
const NEVER_RAN: ReadonlySet<BareServiceWord> = new Set([
  "READY_TO_DEPLOY",
  "FAILED",
  "ACTION_FAILED",
]);

/**
 * Those of the services HQ names that still stand so. HQ keeps one that was built or deleted since,
 * so Zerops' own listing decides; none until it is read.
 */
export function servicesNotBuilt(
  failed: ReadonlyArray<HqMateFailedService> | undefined,
  live:
    | ReadonlyArray<{
        readonly id: string;
        readonly status: ServiceStatus;
        /** The deploy it runs: one that has any was built, whatever failed on it since. */
        readonly activeAppVersion?: object | null | undefined;
      }>
    | undefined,
): ReadonlyArray<HqMateFailedService> {
  return (failed ?? []).filter(({ serviceId }) =>
    live?.some(
      ({ id, status, activeAppVersion }) =>
        id === serviceId && activeAppVersion == null && serviceStatusIn(status, NEVER_RAN),
    ),
  );
}
