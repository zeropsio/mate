/**
 * What is underway on a service, for every tab and person alike: its restart as Zerops' process
 * says it, and this tab's own press until that process is read. The press hands over by its
 * operation's handles and settlement, never by a clock.
 *
 * @module data/projections/underway
 */
import { isUnderway, underwayOfProcess, type Underway } from "../../zerops/underway.ts";
import { followingProcess, processScope } from "../families/process.ts";
import { processRunning } from "../../zerops/platformStatus.ts";
import type { ProcessValue } from "../../zerops/projectProcesses.ts";
import { projectOperationsKey } from "../operations/receipts.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationProgress } from "./operation.ts";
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
  const scope = processScope(orgId, process.id);
  if (!processRunning(process.status) || read.phase(scope) !== "refused") return said;
  return {
    ...said,
    state: "unknown",
    failure: read.fault(scope)?.message ?? "Zerops did not say how it ended.",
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
    case "accepted":
      return said("asking");
    // Its process was read and left the running work before its end was: the operation follows it.
    case "reflected":
      return said("running");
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

/**
 * The service's restart: one that runs, whoever pressed it, else this tab's press, else how the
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
 * say. One that has not ended is followed by its process' id for as long as this is drawn, whoever
 * pressed it.
 */
export const restartsUnderway: Projection<
  ProjectKey & { readonly serviceIds: ReadonlyArray<string> },
  Readonly<Record<string, Underway>>
> = {
  name: "restartsUnderway",
  keyOf: ({ orgId, projectId, serviceIds }) => `${orgId}/${projectId}/${serviceIds.join(",")}`,
  equals: sameValue,
  demand: (read, { orgId, projectId, serviceIds }) => {
    const { retained } = read.derived(projectProcesses, { orgId, projectId });
    return (retained ?? [])
      .filter(
        (process) =>
          process.actionName === RESTART &&
          processRunning(process.status) &&
          process.serviceStackIds.some((id) => serviceIds.includes(id)),
      )
      .map(({ id }) => followingProcess(id));
  },
  derive: (read, { orgId, projectId, serviceIds }) =>
    Object.fromEntries(
      serviceIds.flatMap((serviceId) => {
        const restart = read.derived(serviceRestartUnderway, { orgId, projectId, serviceId });
        return restart === null ? [] : [[serviceId, restart]];
      }),
    ),
};
