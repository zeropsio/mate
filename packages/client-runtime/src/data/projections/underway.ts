/**
 * What is underway on a service, for every tab and person alike: its restart as Zerops' process
 * says it, and this tab's own press until that process is read. The press hands over by its
 * operation's handles and settlement, never by a clock.
 *
 * @module data/projections/underway
 */
import { isUnderway, underwayOfProcess, type Underway } from "../../zerops/underway.ts";
import { processScope } from "../families/process.ts";
import { processRunning } from "../../zerops/platformStatus.ts";
import type { ProcessValue } from "../../zerops/projectProcesses.ts";
import { projectOperationsKey } from "../operations/receipts.ts";
import { unobservedFollow } from "../operations/standing.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationProgress } from "./operation.ts";
import { operationEnd } from "./operationEnd.ts";
import { projectProcesses, type ProjectKey } from "./processes.ts";

const RESTART = "stack.restart";

/** What boots a service anew: one that finished after a failed restart leaves nothing to say of it. */
const BOOTS: ReadonlySet<string> = new Set([RESTART, "stack.start", "stack.deploy", "stack.build"]);

interface ServiceKey extends ProjectKey {
  readonly serviceId: string;
}

/**
 * A process as Zerops says it; one followed to the bound without an end (`DetailListing.follow`)
 * is neither running nor ended: nobody can say.
 */
function saidOf(read: ProjectionReads, orgId: string, process: ProcessValue): Underway {
  const said = underwayOfProcess(process);
  if (!processRunning(process.status) || !unobservedFollow(read, orgId, process.id)) return said;
  return {
    ...said,
    state: "unknown",
    failure:
      read.fault(processScope(orgId, process.id))?.message ?? "Zerops did not say how it ended.",
  };
}

/** This tab's newest restart of the service, where Zerops' process does not speak for it yet. */
function attemptOf(
  read: ProjectionReads,
  { orgId, projectId, serviceId }: ServiceKey,
  processes: ReadonlyArray<ProcessValue>,
): (Underway & { readonly sentAt: number | undefined }) | undefined {
  const requestId = [
    ...read.index("operations", projectOperationsKey("service-restart", orgId, projectId)),
  ].findLast((id) => {
    const intent = read.operation(id)?.intent;
    return intent?.kind === "service-restart" && intent.serviceId === serviceId;
  });
  const record = requestId === undefined ? undefined : read.operation(requestId);
  if (requestId === undefined || record === undefined || record.dismissed === true)
    return undefined;
  const handles = new Set([...record.handles, ...(record.receipt?.handles ?? [])]);
  if (processes.some((process) => handles.has(process.id))) return undefined;
  const said = (state: Underway["state"], failure?: string) => ({
    owner: "zerops" as const,
    id: requestId,
    verb: RESTART,
    state,
    sentAt: record.sentAt,
    ...(failure === undefined ? {} : { failure }),
  });
  const progress = read.derived(operationProgress, requestId);
  switch (progress.stage) {
    case "unknown":
    case "submitting":
      return said("asking");
    case "accepted":
    case "reflected":
      if (read.derived(operationEnd, { orgId, requestId })?.stage === "unobserved")
        return said("unknown", "Zerops did not say how it ended.");
      return said(progress.stage === "accepted" ? "asking" : "running");
    case "uncertain":
      return progress.next === "asking-owner"
        ? said("asking")
        : said("unknown", "Zerops did not answer whether it took the restart.");
    case "unsent":
      return said("unknown", progress.reason ?? "Zerops did not take it.");
    case "unresolved":
      return said("unknown", progress.reason ?? "Zerops did not say how it ended.");
    case "refused":
      return said("failed", progress.reason);
    case "done":
      return progress.outcome === "succeeded"
        ? undefined
        : said("failed", progress.reason ?? "Zerops did not finish it.");
  }
}

/** This tab's starts of restarts at HQ whose end it waits for, by request id, oldest first. */
const followedStarts = (read: ProjectionReads, { orgId, projectId }: ProjectKey) =>
  [
    ...read.index("operations", projectOperationsKey("start-vault-restarts", orgId, projectId)),
  ].flatMap((requestId) => {
    const record = read.operation(requestId);
    const intent = record?.intent;
    return record === undefined ||
      intent?.kind !== "start-vault-restarts" ||
      intent.followed !== true ||
      record.dismissed === true
      ? []
      : [{ requestId, record, start: intent.start }];
  });

/** The requests that started HQ's restarts `id`, let go once their end is known. */
export const followedStartsOf = (
  read: ProjectionReads,
  key: ProjectKey & { readonly id: string },
) =>
  followedStarts(read, key)
    .filter(({ start }) => start.id === key.id)
    .map(({ requestId }) => requestId);

/**
 * The service's restart a save of this tab ordered at HQ, from its start until its end is known:
 * HQ runs one save's restarts after another's, and shows the later ones only once they begin.
 */
function orderedOf(read: ProjectionReads, key: ServiceKey): Underway | undefined {
  const { orgId, projectId, serviceId } = key;
  const refused = new Set(
    [
      ...read.index(
        "operations",
        projectOperationsKey("mark-restarts-unwritten", orgId, projectId),
      ),
    ].flatMap((id) => {
      const intent = read.operation(id)?.intent;
      return intent?.kind === "mark-restarts-unwritten" ? [intent.id] : [];
    }),
  );
  const ordered = followedStarts(read, key).findLast(({ requestId, start }) => {
    if (!start.serviceIds.includes(serviceId) || refused.has(start.id)) return false;
    const progress = read.derived(operationProgress, requestId);
    switch (progress.stage) {
      case "refused":
      case "unsent":
      case "unresolved":
        return false;
      case "uncertain":
        return progress.next === "asking-owner";
      case "done":
        return progress.outcome === "succeeded";
      default:
        return true;
    }
  });
  return ordered === undefined
    ? undefined
    : { owner: "hq", id: ordered.requestId, verb: RESTART, state: "asking" };
}

/**
 * The service's restart: one that runs, whoever pressed it, else one this tab ordered or pressed, else how the
 * last one ended where the project's history says it. `null` where nothing is to say.
 */
const serviceRestartUnderway: Projection<ServiceKey, Underway | null> = {
  name: "serviceRestartUnderway",
  keyOf: ({ orgId, projectId, serviceId }) => `${orgId}/${projectId}/${serviceId}`,
  equals: sameValue,
  derive: (read, key) => {
    const { orgId, projectId, serviceId } = key;
    const { processes, retained, history } = read.derived(projectProcesses, { orgId, projectId });
    const ofService = (known: ReadonlyArray<ProcessValue> | undefined) =>
      (known ?? []).filter((process) => process.serviceStackIds.includes(serviceId));
    // Newest first.
    const onService = ofService(processes);
    const running = onService
      .filter((process) => process.actionName === RESTART)
      .map((process) => saidOf(read, orgId, process))
      .find(isUnderway);
    if (running !== undefined) return running;
    const lastBoot = (known: ReadonlyArray<ProcessValue>) =>
      known.find(
        (process) =>
          process.actionName === RESTART ||
          (process.status === "FINISHED" && BOOTS.has(process.actionName)),
      );
    // Zerops takes a process off its running work seconds before it says how it ended. While the
    // project's history is held that word comes, now or with its next read, so it is not over yet.
    const ending =
      history === "read" || history === "reading" ? lastBoot(ofService(retained)) : undefined;
    if (ending !== undefined && processRunning(ending.status)) return saidOf(read, orgId, ending);
    const ordered = orderedOf(read, key);
    if (ordered !== undefined) return ordered;
    const last = lastBoot(onService);
    const attempt = attemptOf(read, key, onService);
    if (attempt !== undefined) {
      const { sentAt, ...press } = attempt;
      // A press that came to nothing is past once the service booted after it.
      const past =
        !isUnderway(press) &&
        last !== undefined &&
        sentAt !== undefined &&
        Date.parse(last.created) > sentAt;
      if (!past) return press;
    }
    return last?.actionName === RESTART ? saidOf(read, orgId, last) : null;
  },
};

/**
 * Each named service's restart (`serviceRestartUnderway`), by service; none where nothing is to
 * say.
 */
export const restartsUnderway: Projection<
  ProjectKey & { readonly serviceIds: ReadonlyArray<string> },
  Readonly<Record<string, Underway>>
> = {
  name: "restartsUnderway",
  keyOf: ({ orgId, projectId, serviceIds }) => `${orgId}/${projectId}/${serviceIds.join(",")}`,
  equals: sameValue,
  derive: (read, { orgId, projectId, serviceIds }) =>
    Object.fromEntries(
      serviceIds.flatMap((serviceId) => {
        const restart = read.derived(serviceRestartUnderway, { orgId, projectId, serviceId });
        return restart === null ? [] : [[serviceId, restart]];
      }),
    ),
};
