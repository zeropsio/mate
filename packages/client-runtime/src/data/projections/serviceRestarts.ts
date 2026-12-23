/**
 * A vault change's restarts HQ runs on a project (`service_restarts`, Karel 12-21 #1579 R5), as
 * navigation shows them while they run, and how each service's restart ended, read off the
 * project's Zerops process history: HQ restarts the readers one at a time and keeps no record a
 * tab reads after, so what Zerops lists after the start is the account.
 *
 * Pure: no network (rule R1).
 *
 * @module data/projections/serviceRestarts
 */
import type { ActivityProcess } from "../../zerops/activity/dto.ts";
import { placementsScope } from "../families/hqNavigation.ts";
import type { HqOperation } from "../../zerops/hq/client.ts";
import { processRunning } from "../../zerops/platformStatus.ts";
import type { ProjectProcesses } from "../../zerops/projectProcesses.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

/** HQ's kind of a vault change's restarts. */
export const SERVICE_RESTARTS = "service_restarts";

/** The most services one of HQ's restarts takes; more go as several, which HQ runs one after another. */
export const SERVICE_RESTARTS_MAX_SERVICES = 20;

/** The most key names one of HQ's restarts carries, which HQ keeps only to tell a Mate. */
export const SERVICE_RESTARTS_MAX_KEYS = 100;

/**
 * Where HQ's restarts `id` stand on the project as navigation shows them: `shown` while open,
 * `gone` once navigation shows the project without them, `unread` before it shows the project.
 */
export const serviceRestartsShown: Projection<
  { readonly orgId: string; readonly projectId: string; readonly id: string },
  "unread" | "shown" | "gone"
> = {
  name: "serviceRestartsShown",
  keyOf: ({ orgId, projectId, id }) => `${orgId}/${projectId}/${id}`,
  derive: (read, { orgId, projectId, id }) => {
    if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return "unread";
    const placement = read.fact("placement", projectId);
    if (placement.kind !== "known") return "unread";
    const operation = placement.value.operation;
    return operation?.kind === SERVICE_RESTARTS && operation.id === id ? "shown" : "gone";
  },
  equals: (a, b) => a === b,
};

/** HQ's restarts navigation shows open on the project; `undefined` where none is. */
export const serviceRestartsOf: Projection<
  { readonly orgId: string; readonly projectId: string },
  HqOperation | undefined
> = {
  name: "serviceRestartsOf",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, { orgId, projectId }) => {
    if (!read.members(placementsScope(orgId)).ids.includes(projectId)) return undefined;
    const placement = read.fact("placement", projectId);
    if (placement.kind !== "known") return undefined;
    const operation = placement.value.operation;
    return operation?.kind === SERVICE_RESTARTS ? operation : undefined;
  },
  equals: sameValue,
};

/** A service HQ restarts, by id, with the name the person knows it by. */
export interface RestartedService {
  readonly serviceId: string;
  readonly hostname: string;
}

/** How HQ's restarts ended, service by service, as Zerops lists them. */
export interface ServiceRestartsRead<Service extends RestartedService> {
  readonly restarted: ReadonlyArray<Service>;
  /** The first that did not restart, why, and it with every one after it. */
  readonly failed: {
    readonly hostname: string;
    readonly reason: string;
    readonly left: ReadonlyArray<Service>;
  } | null;
  /** A restart Zerops still runs or HQ has yet to ask for. */
  readonly running: boolean;
}

/**
 * The restarts Zerops listed before a vault change's own, by process id; `null` while the project's
 * history is still being read. Read at the start (`atStart`), they are all it lists; read later,
 * only the ones over by then, for the change's own may run already.
 */
export function restartsBefore(
  { history, processes }: Pick<ProjectProcesses, "history" | "processes">,
  atStart: boolean,
): ReadonlySet<string> | null {
  if (history !== "read" && history !== "failed") return null;
  return new Set(
    (processes ?? [])
      .filter(
        (process) =>
          process.actionName === "stack.restart" && (atStart || !processRunning(process.status)),
      )
      .map((process) => process.id),
  );
}

/**
 * Each service's restart after the start, read off the process history: the newest
 * `stack.restart` of the service Zerops lists that was not listed at the start (`before`). A
 * service with none once HQ's restarts are over (`over`) did not restart: HQ ended them before it
 * (a service gone, its token lapsed), and it still runs what it read before.
 */
export function serviceRestartsRead<Service extends RestartedService>(
  processes: ReadonlyArray<ActivityProcess>,
  before: ReadonlySet<string>,
  services: ReadonlyArray<Service>,
  over: boolean,
): ServiceRestartsRead<Service> {
  const restarted: Service[] = [];
  let running = false;
  for (const [at, service] of services.entries()) {
    const restart = processes
      .filter(
        (process) =>
          process.actionName === "stack.restart" &&
          !before.has(process.id) &&
          process.serviceStackIds.includes(service.serviceId),
      )
      .sort((a, b) => b.created.localeCompare(a.created))[0];
    if (restart?.status === "FINISHED") {
      restarted.push(service);
      continue;
    }
    if (restart !== undefined && restart.status !== "FAILED" && restart.status !== "CANCELED") {
      running = true;
      continue;
    }
    if (restart === undefined && !over) {
      running = true;
      continue;
    }
    return {
      restarted,
      failed: {
        hostname: service.hostname,
        reason:
          restart === undefined
            ? "The restarts ended before it was restarted"
            : (restart.failReason ??
              restart.error?.message ??
              (restart.status === "CANCELED"
                ? "Zerops canceled its restart"
                : "Zerops did not do it")),
        left: services.slice(at),
      },
      running: false,
    };
  }
  return { restarted, failed: null, running };
}
