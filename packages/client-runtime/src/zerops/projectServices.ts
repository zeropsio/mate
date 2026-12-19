// The services the account holds of one project: the shapes the service family and
// `data/projections/services.ts` fill and the deployment rule reads.
import type { ZeropsService } from "./api/service.ts";
import type { ScopeFreshness } from "./scopeFreshness.ts";
import { isPoolServiceType } from "./infrastructureType.ts";
import { platformTone, poolAsleep } from "./platformStatus.ts";

/**
 * A service as its row says it, with the project it belongs to. A field the row states as `null`
 * is kept: a service whose active version is `null` runs nothing, which is not unsaid.
 */
export interface ServiceValue extends ZeropsService {
  readonly projectId: string;
  readonly clientId?: string;
  /** Only the active deploy's id and display label, where the listing carries them. */
  readonly userData?: ReadonlyArray<{ readonly key?: string; readonly content?: string | null }>;
}

export interface ProjectServices extends Omit<ScopeFreshness, "complete"> {
  /** The project's services by name; `undefined` until the organization's listing is read. */
  readonly services: ReadonlyArray<ServiceValue> | undefined;
}

/** A service Zerops says stopped, as against one never deployed or deleted (`off` too). */
const STOPPED: ReadonlySet<string> = new Set(["STOPPED", "SERVICE_STOPPED"]);

/**
 * The services of a Mate's project that are not running, by name: those Zerops says failed or
 * stopped, never a system service nor a dev pool asleep (`poolAsleep`, as a run's report words
 * it); none known (`undefined`) until its listing is read, so an unread project is never marked
 * as down.
 */
export function servicesNotRunning(
  services: ReadonlyArray<Pick<ZeropsService, "name" | "status" | "isSystem" | "base">> | undefined,
): ReadonlyArray<string> | undefined {
  if (services === undefined) return undefined;
  return services
    .filter(
      ({ status, isSystem, base }) =>
        isSystem !== true &&
        (platformTone(status) === "failed" ||
          (typeof status === "string" &&
            STOPPED.has(status) &&
            !poolAsleep(status, isPoolServiceType(base ?? "")))),
    )
    .map(({ name }) => name);
}
