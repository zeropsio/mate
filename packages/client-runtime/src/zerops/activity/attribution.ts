/**
 * Which processes on a project's live activity read belong to one operation
 * (deploy, import, subdomain toggle, delete, scale, manage).
 *
 * A process is attributed iff it names one of the target services, belongs
 * to the right project, and was created no more than 5s before the
 * operation started. Among the attributed processes, the newest whose
 * action belongs to the operation kind's action set drives the pipeline
 * steps; every other attributed process (an older matching action, or a
 * different action within the same window, e.g. a subdomain toggle beside a
 * deploy) is a secondary chip, never a step source.
 *
 * Once a card's result has named its own appVersion or processes
 * (`AttributionInput.exact`), those ids replace the window: the frozen steps
 * and the build log then belong to exactly that operation.
 *
 * Before that, a deploy is known only by its service and its start: nothing
 * the platform lists names the call that started a build (zcp knows the id
 * once Zerops lists the build, and tells it only in the call's result). So a
 * service with two or more deploys in the window is `undecided`: its card
 * shows none of them, never the newest, which is another deploy begun after
 * it. One deploy in the window stays a guess: a deploy begun elsewhere just
 * before this one's build appears is taken for it until the second shows,
 * and then the service is undecided.
 */
import type { ProcessStatus } from "../platformStatus.ts";
import type { ActivityProcess } from "./dto.ts";
import { getPipelineState } from "./pipelineState.ts";

export type ObservedKind = "deploy" | "import" | "subdomain" | "delete" | "scale" | "manage";

/** The processActionName values that can drive the step source for each operation kind. */
const ACTION_SETS: Record<ObservedKind, ReadonlySet<string>> = {
  deploy: new Set(["stack.deploy", "stack.build"]),
  import: new Set(["stack.create", "stack.deploy", "stack.build", "stack.enableSubdomainAccess"]),
  subdomain: new Set(["stack.enableSubdomainAccess", "stack.disableSubdomainAccess"]),
  delete: new Set(["stack.delete"]),
  scale: new Set(["stack.scale", "stack.updateUserData"]),
  manage: new Set(["stack.start", "stack.stop", "stack.restart", "stack.reload"]),
};

/** A process created before this window is "other activity", not attributed. */
const ATTRIBUTION_LOOKBACK_MS = 5_000;

export interface AttributionInput {
  readonly processes: ReadonlyArray<ActivityProcess>;
  readonly projectId: string;
  /** May name several services — an import creates several at once. */
  readonly serviceIds: ReadonlyArray<string>;
  /** Server-stamped operation start time, in epoch ms — never the browser clock. */
  readonly startedAtMs: number;
  readonly kind: ObservedKind;
  /**
   * The ids a settled card's result named (`ZeropsOperation.version.id`,
   * `ZeropsOperation.processIds`). When any is given they replace the
   * time + service heuristic outright: only a process carrying one of them is
   * attributed, and a read that holds none of them attributes nothing — the
   * heuristic's newest match would be a later operation on the same service.
   */
  readonly exact?: {
    readonly appVersionId?: string;
    /** A batch deploy's: the versions its entries named. */
    readonly appVersionIds?: ReadonlyArray<string>;
    readonly processIds?: ReadonlyArray<string>;
  };
  /**
   * A batch deploy, whose services deploy one after another: its step source
   * is the one the platform says is building, else one that failed, else the
   * last that ended — not merely the newest.
   */
  readonly batch?: boolean;
}

export interface AttributionResult {
  /** The newest attributed process whose action matches `kind`; drives the pipeline steps. */
  readonly stepSource?: ActivityProcess;
  /**
   * A batch deploy's: each service's own step source, newest first — one per
   * service its step candidates name, read the way the batch's own is.
   */
  readonly services?: ReadonlyArray<ActivityProcess>;
  /** Every other attributed process — older matching actions and secondary actions. */
  readonly chips: ReadonlyArray<ActivityProcess>;
  /**
   * A deploy known by its service and start only: the services on which two or more deploys
   * began in its window, any of which may be its own. None of them is its step source, a chip
   * or one of its `services`.
   */
  readonly undecided?: ReadonlyArray<string>;
  /**
   * §3.2: the read came back with processes, but NONE belong to
   * `input.projectId` — wrong API host or wrong project entirely. The caller
   * must switch the overlay off for this project, not sit in `searching`
   * until the 30-minute ceiling: no process for the right project is ever
   * going to arrive from a read that is not even reading that project.
   */
  readonly projectMismatch: boolean;
}

const EMPTY: AttributionResult = { chips: [], projectMismatch: false };

/** The exact-key test when the card has one, else the time + service window. */
function matchesFor(input: AttributionInput): (process: ActivityProcess) => boolean {
  if (named(input)) {
    const appVersionIds = new Set(input.exact?.appVersionIds);
    if (input.exact?.appVersionId !== undefined) appVersionIds.add(input.exact.appVersionId);
    const processIds = new Set(input.exact?.processIds);
    return (process) =>
      processIds.has(process.id) ||
      (process.appVersion?.id !== undefined && appVersionIds.has(process.appVersion.id));
  }
  const serviceIds = new Set(input.serviceIds);
  const threshold = input.startedAtMs - ATTRIBUTION_LOOKBACK_MS;
  return (process) => {
    if (!process.serviceStackIds.some((id) => serviceIds.has(id))) {
      return false;
    }
    const createdAtMs = Date.parse(process.created);
    return !Number.isNaN(createdAtMs) && createdAtMs >= threshold;
  };
}

const RUNNING_STATUSES: ReadonlySet<ProcessStatus> = new Set(["PENDING", "RUNNING"]);

/** Newest first: the one building, else one that failed, else the last that ended. */
function batchStepSource(newestFirst: ReadonlyArray<ActivityProcess>): ActivityProcess | undefined {
  const endedAtMs = (process: ActivityProcess) => Date.parse(process.finished ?? process.created);
  return (
    newestFirst.find((process) => RUNNING_STATUSES.has(process.status)) ??
    newestFirst.find(
      (process) =>
        process.status === "FAILED" ||
        Object.values(getPipelineState(process.appVersion)).includes("failed"),
    ) ??
    [...newestFirst].sort((a, b) => endedAtMs(b) - endedAtMs(a))[0]
  );
}

export function attributeActivity(input: AttributionInput): AttributionResult {
  if (
    input.processes.length > 0 &&
    input.processes.every((process) => process.projectId !== input.projectId)
  ) {
    return { chips: [], projectMismatch: true };
  }

  const matches = input.processes.filter(
    (process) => process.projectId === input.projectId && matchesFor(input)(process),
  );

  if (matches.length === 0) {
    return EMPTY;
  }

  const actionSet = ACTION_SETS[input.kind];
  const candidates = matches
    .filter((process) => actionSet.has(process.actionName))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  const undecided =
    input.kind === "deploy" && !named(input) ? severalDeploys(candidates, input.serviceIds) : [];
  const onUndecided = (process: ActivityProcess) =>
    process.serviceStackIds.some((id) => undecided.includes(id));
  const stepCandidates = candidates.filter((process) => !onUndecided(process));
  const told = undecided.length === 0 ? {} : { undecided };

  if (input.batch !== true) {
    const stepSource = stepCandidates[0];
    const chips = matches.filter(
      (process) =>
        process !== stepSource && !(candidates.includes(process) && onUndecided(process)),
    );
    return {
      ...(stepSource === undefined ? {} : { stepSource }),
      chips,
      ...told,
      projectMismatch: false,
    };
  }
  const stepSource = batchStepSource(stepCandidates);
  const services = serviceStepSources(stepCandidates, input.serviceIds);
  const chips = matches.filter(
    (process) =>
      process !== stepSource &&
      !services.includes(process) &&
      !(candidates.includes(process) && onUndecided(process)),
  );
  return {
    ...(stepSource === undefined ? {} : { stepSource }),
    services,
    chips,
    ...told,
    projectMismatch: false,
  };
}

/** Whether the card's result named its own ids: then the window is never read. */
function named(input: AttributionInput): boolean {
  return (
    input.exact?.appVersionId !== undefined ||
    (input.exact?.appVersionIds?.length ?? 0) > 0 ||
    (input.exact?.processIds?.length ?? 0) > 0
  );
}

/**
 * The operation's services on which two or more deploys began: each deploy counted once by the
 * app version it builds, so a version's build and its deploy process are one deploy.
 */
function severalDeploys(
  candidates: ReadonlyArray<ActivityProcess>,
  serviceIds: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const deploys = new Map<string, Set<string>>();
  for (const process of candidates) {
    for (const serviceId of process.serviceStackIds.filter((id) => serviceIds.includes(id))) {
      const seen = deploys.get(serviceId) ?? new Set<string>();
      seen.add(process.appVersion?.id ?? process.id);
      deploys.set(serviceId, seen);
    }
  }
  return [...deploys].flatMap(([serviceId, seen]) => (seen.size > 1 ? [serviceId] : []));
}

/**
 * Each service's own step source among a batch's candidates (newest first): its newest build,
 * keyed by the service it deploys — the first of its ids the batch names, else its first. An
 * older build of the same service, however it ended, is its history, never its row.
 */
function serviceStepSources(
  newestFirst: ReadonlyArray<ActivityProcess>,
  serviceIds: ReadonlyArray<string>,
): ReadonlyArray<ActivityProcess> {
  const named = new Set(serviceIds);
  const byService = new Map<string, ActivityProcess[]>();
  for (const process of newestFirst) {
    const key =
      process.serviceStackIds.find((id) => named.has(id)) ??
      process.serviceStackIds[0] ??
      process.id;
    byService.set(key, [...(byService.get(key) ?? []), process]);
  }
  return [...byService.values()].flatMap((candidates) => candidates.slice(0, 1));
}
