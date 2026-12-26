import { RegistryContext } from "@effect/atom-react";
import { randomUUID } from "~/lib/utils";
/**
 * Maps source observations onto the operation card's presentational `ObservedRegion` prop.
 *
 * `observationTargetFor` and `deriveObservedStepsRegion` are pure and tested
 * directly; the hook itself is thin glue, mirroring
 * `useOperationObservation.ts`'s own split — it reads the observation
 * through the hook, owns the build-log disclosure's open/closed state (the
 * one piece of state this layer needs that isn't derivable from props), and
 * attaches the `ZeropsBuildLog` node when there is a build to show one for.
 */
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactElement,
} from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import type { ObservedKind } from "@t3tools/client-runtime/zerops/activity/attribution";
import type { BuildLogQuery } from "@t3tools/client-runtime/zerops/activity/buildLog";
import {
  buildLogFor,
  type Observation,
  type ObservationState,
  type ObservedService,
} from "@t3tools/client-runtime/zerops/activity/observe";
import {
  type ObservedStep,
  observedProcessStep,
  observedSteps,
} from "@t3tools/client-runtime/zerops/activity/observedSteps";
import {
  type PipelineReadout,
  type PipelineTone,
  readPipeline,
} from "@t3tools/client-runtime/zerops/activity/pipelineReadout";
import { frameImageSrc } from "@t3tools/client-runtime/zerops/browserStream";
import type { EnvironmentId } from "@t3tools/contracts";
import type {
  ZeropsOperation,
  ZeropsOperationKind,
  ZeropsOperationPhase,
  ZeropsOperationStep,
} from "@t3tools/client-runtime/zerops/model";
import type { ZeropsTopologyView } from "@t3tools/client-runtime/zerops/topology";

import { projectRestarts, readRestart } from "@t3tools/client-runtime/data";
import { AccountOperationsContext } from "~/zerops/accountOperations";
import { useAccountDataOptional } from "~/zerops/ZeropsAccountData";
import { ZeropsBuildLog } from "../ZeropsBuildLog";
import { browserPageUrl } from "./subject";
import type { BrowserScreenshot, LiveBrowserFrame, ObservedRegion } from "../ZeropsOperationCard";
import type { BatchServiceRow } from "./BatchServiceRows";
import { useMateBrowserCallFrame } from "~/zerops/browserStreamLinks";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useZeropsTopology } from "~/zerops/useZeropsFeeds";
import { ServiceBuildLog } from "./ServiceBuildLog.tsx";
import {
  useOperationObservation,
  type ObservationTarget,
  type SettledRead,
} from "~/zerops/activity/useOperationObservation";
import { noticeDoor } from "~/lib/notices";

const OBSERVED_KINDS: ReadonlySet<ZeropsOperationKind> = new Set<ZeropsOperationKind>([
  "deploy",
  "import",
  "subdomain",
  "delete",
  "scale",
  "manage",
]);

function isObservedKind(kind: ZeropsOperationKind): kind is ObservedKind {
  return OBSERVED_KINDS.has(kind);
}

/** Import may create several services at once; every other observed kind names exactly one. */
function hostnamesFor(operation: ZeropsOperation): ReadonlyArray<string> {
  if (operation.kind === "import") {
    return operation.subject.split(", ");
  }
  return operation.target === undefined ? [] : [operation.target.hostname];
}

/**
 * What a card reads of its operation in the account store. `null` for a kind
 * the Observation layer has no attribution rules for (bootstrap, mount,
 * verify, env, error). A running one is read by its services and its start —
 * a batch deploy by all of its services, its card following the one the
 * platform says is building; a settled one only when it is a deploy, or one whose
 * end is unread, whose result named its app versions or processes, and then only by those — never
 * guessed by time and service, which is how a failed deploy that named
 * nothing took on a later deploy's pipeline and log. Without them its card
 * shows what its call returned.
 */
function observationTargetFor(operation: ZeropsOperation): ObservationTarget | null {
  if (!isObservedKind(operation.kind)) {
    return null;
  }
  const batch = operation.batch === true;
  const appVersionIds = batch
    ? (operation.appVersionIds ?? [])
    : operation.version?.id === undefined
      ? []
      : [operation.version.id];
  const processIds = operation.processIds ?? [];
  const named = appVersionIds.length > 0 || processIds.length > 0;
  const running = operation.phase === "running";
  if (
    !running &&
    ((operation.kind !== "deploy" &&
      operation.restartReading === undefined &&
      operation.phase !== "uncertain") ||
      !named)
  ) {
    return null;
  }
  return {
    key: operation.key,
    kind: operation.kind,
    hostnames: batch ? operation.steps.map((step) => step.label) : hostnamesFor(operation),
    startedAtMs: Date.parse(operation.anchorAt),
    running,
    ...(batch ? { batch } : {}),
    ...(!named
      ? {}
      : {
          exact: {
            ...(appVersionIds.length === 0
              ? {}
              : batch
                ? { appVersionIds }
                : { appVersionId: appVersionIds[0]! }),
            ...(processIds.length === 0 ? {} : { processIds }),
          },
        }),
  };
}

/**
 * The dev-server card's "Open" link, resolved from the client's own topology
 * view by hostname — never from the tool result, whose `operation.links` hold
 * only the port addresses of several named servers, or the Open link of a
 * lease, which no topology view holds (`buildDevServerFields`).
 * `undefined` before the topology view has loaded, for any
 * other operation kind, when no service in the view matches the operation's
 * hostname, or when the matching service has no subdomain of its own.
 */
export function devServerUrlFor(
  operation: ZeropsOperation,
  topology: ZeropsTopologyView | undefined,
): string | undefined {
  if (operation.kind !== "devServer" || topology === undefined) {
    return undefined;
  }
  const hostname = operation.target?.hostname;
  if (hostname === undefined) {
    return undefined;
  }
  return topology.services.find((service) => service.hostname === hostname)?.subdomainUrl;
}

/**
 * A browser check's subject chip: the hostname of the service one of whose
 * public routes answers the page's host — `undefined` before the URL or the
 * topology view arrives, for a host no service answers (the card then names
 * the URL's own host), and for any other kind.
 */
function browserSubjectHostFor(
  operation: ZeropsOperation,
  topology: ZeropsTopologyView | undefined,
): string | undefined {
  const url = browserPageUrl(operation);
  if (url === undefined || topology === undefined) {
    return undefined;
  }
  return topology.services.find((service) =>
    service.routes.some((route) => URL.canParse(route.url) && new URL(route.url).host === url.host),
  )?.hostname;
}

type CardStep = ZeropsOperationStep & { readonly durationMs?: number };

function toCardStep(step: ObservedStep): CardStep {
  return {
    id: step.id,
    label: step.label,
    state: step.state,
    stateLabel: step.stateLabel,
    ...(step.durationMs === undefined ? {} : { durationMs: step.durationMs }),
  };
}

interface ObservedStepsRegion {
  /** Empty for a deploy, whose body is its `pipeline`. */
  readonly steps: ReadonlyArray<CardStep>;
  /** `deploy` only: its pipeline as the Zerops GUI reads it, against the render clock. */
  readonly pipeline?: PipelineReadout;
  /** The observation's secondary processes, one compact row each. */
  readonly chips: ReadonlyArray<CardStep>;
  /** Empty while the feed observes; one quiet line once it is not answering. */
  readonly provenance: string;
  /** Present iff the observation names a build to show a log for. */
  readonly buildLogQuery?: BuildLogQuery;
  /** A batch deploy's: each service's own pipeline, as the store holds it. */
  readonly services?: ReadonlyArray<ObservedService>;
}

/**
 * The feed catches up, or failed — as its stream says, never a timer; not a card that stopped
 * looking (the ceiling, a settled result).
 */
function feedNotObserving(state: ObservationState): boolean {
  return state.kind === "stale" || (state.kind === "off" && state.reason === "feed-error");
}

/**
 * Nothing while the feed observes: a live card needs no word that it is live. A running deploy that
 * cannot yet tell its own build from another's on the same service says so, naming the service.
 */
function provenanceFor(state: ObservationState, undecided: ReadonlyArray<string> = []): string {
  if (feedNotObserving(state)) return "Zerops isn't answering";
  if (undecided.length === 0) return "";
  return `Another deploy runs on ${undecided.join(", ")} too: this one's steps show once it ends`;
}

/** The deployed service as a deploy step's sentence names it; any of it may not be known yet. */
interface PipelineService {
  readonly name: string | undefined;
  /** The platform's name for the type, e.g. `Node.js`. */
  readonly type: string | undefined;
  /** Known only once the service states the deploy it runs: then it ran containers before this one. */
  readonly hadContainers: boolean | undefined;
}

const UNKNOWN_SERVICE: PipelineService = {
  name: undefined,
  type: undefined,
  hadContainers: undefined,
};

/** The operation's service, looked up by hostname in the client's own topology view. */
function pipelineServiceFor(
  operation: ZeropsOperation,
  topology: ZeropsTopologyView | undefined,
): PipelineService {
  const name = operation.target?.hostname;
  const service =
    name === undefined ? undefined : topology?.services.find((entry) => entry.hostname === name);
  return {
    name,
    type: service?.typeName,
    hadContainers: service?.deploy === undefined ? undefined : true,
  };
}

function readoutOf(
  pipeline: NonNullable<Observation["pipeline"]>,
  service: PipelineService,
  nowMs: number,
): PipelineReadout {
  return readPipeline(pipeline.appVersion, {
    nowMs,
    ...(service.name === undefined ? {} : { serviceName: service.name }),
    ...(service.type === undefined ? {} : { serviceType: service.type }),
    ...(service.hadContainers === undefined ? {} : { hadContainers: service.hadContainers }),
    ...(pipeline.startedAt === undefined ? {} : { actionStartedAt: pipeline.startedAt }),
  });
}

/**
 * Pure: `(operation kind, phase, state, now) → region`. A settled operation
 * (`phase !== "running"`) draws what the store holds of it while the feed is
 * current or its outcome is read; one only held from mid-run while the feed
 * catches up keeps its build log and its secondary processes but never its
 * steps, which would run on under the result's verdict (§3, "the result is
 * the verdict"). While running, the state drives the region once the store
 * holds a pipeline or secondary processes; while the feed catches up it says
 * so over what it holds, and over nothing when it holds nothing. The steps are
 * read off the pipeline against `nowMs`, the render clock, so a running step
 * counts on between pushes. A deploy reads its pipeline the way the Zerops GUI
 * does (`readPipeline`), naming `service`; every other kind lists the steps.
 */
function deriveObservedStepsRegion(
  kind: ZeropsOperationKind,
  phase: ZeropsOperationPhase,
  state: ObservationState,
  nowMs: number,
  service: PipelineService = UNKNOWN_SERVICE,
  undecided: ReadonlyArray<string> = [],
): ObservedStepsRegion | undefined {
  const regionOf = (observation: Observation, provenance: string): ObservedStepsRegion => {
    const pipeline = observation.pipeline;
    const common = {
      chips: observation.chips.map(observedProcessStep),
      provenance,
      ...(observation.buildLog === undefined ? {} : { buildLogQuery: observation.buildLog }),
      ...(observation.services === undefined ? {} : { services: observation.services }),
    };
    if (kind === "deploy") {
      return {
        steps: [],
        ...(pipeline === undefined ? {} : { pipeline: readoutOf(pipeline, service, nowMs) }),
        ...common,
      };
    }
    return {
      steps:
        pipeline === undefined ? [] : observedSteps(pipeline.appVersion, nowMs).map(toCardStep),
      ...common,
    };
  };

  const held = state.kind === "off" ? undefined : state.observation;
  // A batch's services stand whatever its step source holds.
  const holdsNothing = (observation: Observation) =>
    observation.pipeline === undefined &&
    observation.chips.length === 0 &&
    (observation.services?.length ?? 0) === 0;
  if (phase !== "running") {
    if (held === undefined || holdsNothing(held)) return undefined;
    if (state.kind === "observing" || held.outcome !== undefined) return regionOf(held, "");
    const { pipeline: _midRun, services, ...kept } = held;
    // Its services keep their names, never their mid-run steps.
    const settled = services?.map(({ pipeline: _steps, ...service }) => service) ?? [];
    const named: Observation = settled.length === 0 ? kept : { ...kept, services: settled };
    return holdsNothing(named) && named.buildLog === undefined ? undefined : regionOf(named, "");
  }

  if (held === undefined || holdsNothing(held)) {
    // Nothing held, and the feed catching up or the deploy undecided: it says so, never blank.
    const provenance = provenanceFor(state, undecided);
    return provenance === "" ? undefined : { steps: [], chips: [], provenance };
  }
  return regionOf(held, provenanceFor(state, undecided));
}

/**
 * A settled operation whose one read failed: it says so, over what its call returned. No *Try
 * again* here: the region's provenance is words in a chat card with no press of its own; the same
 * process history is asked again by the data layer's retry and by the deploy's own Try again.
 */
const UNREAD_REGION: ObservedStepsRegion = {
  steps: [],
  chips: [],
  provenance: "Couldn't read its build from Zerops",
};

/**
 * A settled deploy whose build Zerops no longer lists: the project's process history holds only
 * its newest processes, and the app version its result named is refused or has no build.
 */
const ABSENT_REGION: ObservedStepsRegion = {
  steps: [],
  chips: [],
  provenance: "Zerops no longer lists its build",
};

/** An `absent` deploy's build read through its app version: the log alone, no steps. */
function settledRegionFor(
  kind: ZeropsOperationKind,
  settledRead: SettledRead,
  settledLogQuery: BuildLogQuery | undefined,
): ObservedStepsRegion | undefined {
  if (settledRead === "failed") return UNREAD_REGION;
  if (settledRead !== "absent" || kind !== "deploy") return undefined;
  return settledLogQuery === undefined
    ? ABSENT_REGION
    : { steps: [], chips: [], provenance: "", buildLogQuery: settledLogQuery };
}

/** `operation.kind === "browser"` only, resolved from the operation's own `screenshot` field — see `reduce.ts`'s `buildBrowserOperation`. */
function browserScreenshotFor(operation: ZeropsOperation): BrowserScreenshot | undefined {
  return operation.kind === "browser" ? operation.screenshot : undefined;
}

/**
 * True exactly while THIS operation's own `zerops_browser` call is still
 * running. Its own phase holds demand on the shared browser adapter; source call identity
 * selects its frame independently of other running calls.
 */
function isBrowserOperationLive(operation: ZeropsOperation): boolean {
  return operation.kind === "browser" && operation.phase === "running";
}

/** Each card reads its source-proven call slot; releasing demand keeps that result in the account. */
function useLiveBrowserFrame(
  operation: ZeropsOperation,
  environmentId: EnvironmentId | null,
  threadId: string | null,
): { readonly live: boolean; readonly liveFrame?: LiveBrowserFrame } {
  const live = isBrowserOperationLive(operation);
  const callId =
    operation.kind === "browser" && operation.callIds.length === 1 ? operation.callIds[0]! : null;
  const read = useMateBrowserCallFrame(environmentId, callId, live, threadId);
  const frame = read.frame;
  return {
    live,
    ...(frame === null || (live && read.freshness !== "live")
      ? {}
      : { liveFrame: { src: frameImageSrc(frame), width: frame.width, height: frame.height } }),
  };
}

export interface OperationCardRegions {
  readonly observed?: ObservedRegion;
  readonly onRestartRetry?: () => Promise<void>;
  readonly restartRetryLabel?: string;
  readonly restartRetryDisabled?: boolean;
  readonly devServerUrl?: string;
  readonly browserScreenshot?: BrowserScreenshot;
  /** `browser` only: the hostname of the service whose route answers the page — `browserSubjectHostFor`. */
  readonly subjectHost?: string;
  /** `browser` only: the call is currently in progress. */
  readonly live?: boolean;
  /** `browser` only: the latest live frame, kept across the running→done transition. */
  readonly liveFrame?: LiveBrowserFrame;
}

/** A row's state, as a single deploy's headline reads its version. */
const ROW_STATE: Readonly<Record<PipelineTone, Pick<BatchServiceRow, "state" | "stateLabel">>> = {
  waiting: { state: "waiting", stateLabel: "Waiting" },
  running: { state: "running", stateLabel: "Deploying" },
  finished: { state: "done", stateLabel: "Deployed" },
  failed: { state: "failed", stateLabel: "Failed" },
  cancelled: { state: "cancelled", stateLabel: "Cancelled" },
  unknown: { state: "waiting", stateLabel: "Unknown" },
};

/**
 * One service's version as its row: read the way a single deploy's card reads
 * it (`readPipeline`) — the steps its pipeline has, or that the platform is
 * still working them out. A version the platform refused or cancelled before a
 * step showed says so with no steps. Undefined for a version the reading has
 * no word for yet.
 */
function versionRow(
  name: string,
  pipeline: NonNullable<ObservedService["pipeline"]>,
  nowMs: number,
): BatchServiceRow | undefined {
  const readout = readPipeline(pipeline.appVersion, {
    nowMs,
    ...(pipeline.startedAt === undefined ? {} : { actionStartedAt: pipeline.startedAt }),
  });
  const state = ROW_STATE[readout.status.tone];
  if (readout.calculating) return { name, ...state, steps: [], calculating: true };
  if (readout.steps.length > 0) return { name, ...state, steps: readout.steps };
  return state.state === "failed" || state.state === "cancelled"
    ? { name, ...state, steps: [] }
    : undefined;
}

const OUTCOME_ROW: Readonly<
  Record<NonNullable<ObservedService["outcome"]>, Pick<BatchServiceRow, "state" | "stateLabel">>
> = {
  finished: ROW_STATE.finished,
  failed: ROW_STATE.failed,
  cancelled: ROW_STATE.cancelled,
};

/**
 * A batch deploy's card, one row per service it deploys, in its call's order
 * and named by it, from the call's start: its own version as the store holds
 * it, read against `nowMs`; else how its process ended; else, while the batch
 * runs, that it waits; else how its call ended. Undefined for any other
 * operation.
 */
function batchServiceRows(
  operation: ZeropsOperation,
  services: ReadonlyArray<ObservedService> | undefined,
  topology: ZeropsTopologyView | undefined,
  nowMs: number,
  undecided: ReadonlyArray<string>,
): ReadonlyArray<BatchServiceRow> | undefined {
  if (operation.kind !== "deploy" || operation.batch !== true) return undefined;
  return operation.steps.map((step): BatchServiceRow => {
    // Another deploy runs on it too, and either may be this one's: it reads unknown, never Waiting.
    if (operation.phase === "running" && undecided.includes(step.label))
      return { name: step.label, ...ROW_STATE.unknown, steps: [] };
    const row = serviceRow(operation, step, services, topology, nowMs);
    // Why it failed, as the call's own entry for it says.
    return row.state === "failed" && step.note !== undefined ? { ...row, reason: step.note } : row;
  });
}

/** One of a batch's services, as its row stands: see `batchServiceRows`. */
function serviceRow(
  operation: ZeropsOperation,
  step: ZeropsOperation["steps"][number],
  services: ReadonlyArray<ObservedService> | undefined,
  topology: ZeropsTopologyView | undefined,
  nowMs: number,
): BatchServiceRow {
  const name = step.label;
  const serviceId = topology?.services.find((one) => one.hostname === name)?.serviceId;
  const observed =
    serviceId === undefined
      ? undefined
      : services?.find((one) => one.serviceIds.includes(serviceId));
  const read =
    observed?.pipeline === undefined ? undefined : versionRow(name, observed.pipeline, nowMs);
  // The call's answer is the verdict: a service it said deployed reads deployed.
  if (read !== undefined)
    return operation.phase !== "running" &&
      step.state === "done" &&
      (read.state === "running" || read.state === "waiting")
      ? landedRow(read)
      : read;
  if (observed?.outcome !== undefined) return { name, ...OUTCOME_ROW[observed.outcome], steps: [] };
  if (operation.phase === "running") return { name, ...ROW_STATE.waiting, steps: [] };
  return {
    name,
    state:
      step.state === "queued" ? "waiting" : step.state === "skipped" ? "cancelled" : step.state,
    stateLabel: step.stateLabel,
    steps: [],
  };
}

/**
 * A service the call said deployed, whose pipeline the store still holds under way, drawn as
 * deployed: its row's word, and every step it lists done (one the store read as failed or
 * cancelled keeps that reading). What the store holds may trail the call's answer, and a step spinning
 * under a line that says "Deployed" contradicted it (the owner, 2026-11-11: "deployed while its
 * still blue and running"). A step it did not see end says no time.
 */
function landedRow(row: BatchServiceRow): BatchServiceRow {
  const { calculating: _calculating, ...rest } = row;
  return {
    ...rest,
    ...ROW_STATE.finished,
    steps: row.steps.map((step) =>
      step.state === "finished"
        ? step
        : { id: step.id, sentence: step.sentence, state: "finished" as const },
    ),
  };
}

/**
 * Each of a batch's services' own build, by the name its row has: what its log is read by. None
 * for a service whose version or build the store does not hold.
 */
function batchBuildLogs(
  operation: ZeropsOperation,
  services: ReadonlyArray<ObservedService> | undefined,
  topology: ZeropsTopologyView | undefined,
): ReadonlyMap<string, BuildLogQuery> {
  const logs = new Map<string, BuildLogQuery>();
  if (operation.kind !== "deploy" || operation.batch !== true) return logs;
  for (const step of operation.steps) {
    const serviceId = topology?.services.find((one) => one.hostname === step.label)?.serviceId;
    const observed =
      serviceId === undefined
        ? undefined
        : services?.find((one) => one.serviceIds.includes(serviceId));
    const query = buildLogFor(observed?.pipeline);
    if (query !== undefined) logs.set(step.label, query);
  }
  return logs;
}

/**
 * The names of the services on which the card cannot yet tell its own deploy from another's, by
 * the client's topology view, which named their ids.
 */
function undecidedNames(
  observation: Observation | undefined,
  topology: ZeropsTopologyView | undefined,
): ReadonlyArray<string> {
  return (observation?.undecided ?? []).flatMap(
    (id) => topology?.services.find((service) => service.serviceId === id)?.hostname ?? [],
  );
}

/** A batch's service the observation's step source names, by the client's topology view. */
function batchServiceFor(
  operation: ZeropsOperation,
  observation: Observation | undefined,
  topology: ZeropsTopologyView | undefined,
): string | undefined {
  if (operation.batch !== true || observation?.serviceIds === undefined) return undefined;
  const ids = new Set(observation.serviceIds);
  const hostnames = new Set(operation.steps.map((step) => step.label));
  return topology?.services.find(
    (service) => ids.has(service.serviceId) && hostnames.has(service.hostname),
  )?.hostname;
}

/** Whether a build log's dialog is open, and how to open or close it. */
export type LogDialogState = readonly [open: boolean, set: (open: boolean) => void];

/**
 * `logDialog`: where the whole log's dialog keeps whether it is open — its
 * line, so a dialog the person opened stays open as the line plops from the
 * live slot into the history; the card's own state otherwise. `readsLog`:
 * whether its build's log is read — not for a line in the live slot that
 * stands closed.
 */
export function useOperationCard(
  operation: ZeropsOperation,
  environmentId: EnvironmentId | null,
  logDialog?: LogDialogState,
  readsLog = true,
  threadId: string | null = null,
): OperationCardRegions {
  const handed = useContext(HandedOperationCardContext);
  const read = useReadOperationCard(operation, environmentId, logDialog, readsLog, threadId);
  return handed?.(operation) ?? read;
}

/**
 * What a card read of the platform, handed in where nothing can be read: a design harness draws
 * a deploy's steps, the way to its log and its address from made-up data. Null in the app.
 */
export const HandedOperationCardContext = createContext<
  ((operation: ZeropsOperation) => OperationCardRegions | undefined) | null
>(null);

function useReadOperationCard(
  operation: ZeropsOperation,
  environmentId: EnvironmentId | null,
  logDialog: LogDialogState | undefined,
  readsLog: boolean,
  threadId: string | null,
): OperationCardRegions {
  const watching = useContext(ConversationWatchContext);
  const operations = useContext(AccountOperationsContext);
  const account = useAccountDataOptional();
  const registry = useContext(RegistryContext);
  const orgId = account?.orgId ?? null;
  const target = observationTargetFor(operation);
  const running = operation.phase === "running";
  // A settled one whose pipeline still runs moves on the clock too: its steps count on.
  const [settledRunning, setSettledRunning] = useState(false);
  const nowMs = useSecondsNowMs(running || settledRunning);
  const { state, buildLog, settledRead, settledLogQuery } = useOperationObservation(
    target,
    environmentId,
    nowMs,
    readsLog,
  );
  const unsettled =
    !running &&
    state.kind !== "off" &&
    state.observation.pipeline !== undefined &&
    state.observation.outcome === undefined;
  useEffect(() => setSettledRunning(unsettled), [unsettled]);
  const topology = useZeropsTopology(environmentId);
  // The whole log opens in a dialog, only when asked for.
  const ownLogDialog = useState(false);
  const [logOpen, setLogOpen] = logDialog ?? ownLogDialog;
  const { live, liveFrame } = useLiveBrowserFrame(operation, environmentId, threadId);

  const devServerUrl = devServerUrlFor(operation, topology);
  const browserScreenshot = browserScreenshotFor(operation);
  const subjectHost = browserSubjectHostFor(operation, topology);
  const seen = state.kind === "off" ? undefined : state.observation;
  const service = batchServiceFor(operation, seen, topology);
  const undecided = undecidedNames(seen, topology);
  const reading = operation.restartReading;
  const restartService =
    reading === undefined
      ? undefined
      : topology?.services.find((service) => service.hostname === operation.target?.hostname);
  const fields = {
    ...(watching ||
    reading === undefined ||
    restartService === undefined ||
    operations === null ||
    orgId === null ||
    topology === undefined ||
    reading.retry === undefined
      ? {}
      : {
          restartRetryLabel: reading.retry.label,
          restartRetryDisabled: reading.retry.action === null,
          onRestartRetry: async () => {
            const current = readRestart(
              registry.get(
                account!.data.project(projectRestarts, {
                  orgId,
                  projectId: topology.project.id,
                }),
              ),
              { ...reading.process, id: reading.sourceProcessId },
            );
            try {
              const action = current.retry?.action;
              if (action?.kind === "retry") await operations.askAgain(action.requestId);
              else if (action?.kind === "submit")
                await operations.submit(
                  {
                    kind: "mate-restart",
                    orgId,
                    projectId: topology.project.id,
                    serviceId: restartService.serviceId,
                    sourceProcessId: reading.sourceProcessId,
                  },
                  randomUUID(),
                );
            } catch {
              noticeDoor.add({
                type: "error",
                title:
                  "Zerops could not confirm the restart request. Check it before trying again.",
              });
            }
          },
        }),

    ...(devServerUrl === undefined ? {} : { devServerUrl }),
    ...(browserScreenshot === undefined ? {} : { browserScreenshot }),
    ...(subjectHost === undefined ? {} : { subjectHost }),
    ...(operation.kind === "browser"
      ? { live, ...(liveFrame === undefined ? {} : { liveFrame }) }
      : {}),
  };

  const region =
    deriveObservedStepsRegion(
      operation.kind,
      operation.phase,
      state,
      nowMs,
      pipelineServiceFor(
        service === undefined ? operation : { ...operation, target: { hostname: service } },
        topology,
      ),
      undecided,
    ) ??
    (target !== null && !running
      ? settledRegionFor(operation.kind, settledRead, settledLogQuery)
      : undefined);
  const rows = batchServiceRows(operation, region?.services, topology, nowMs, undecided);
  const logs = batchBuildLogs(operation, region?.services, topology);
  // Each service's row has the way to its own build's log.
  const services = rows?.map((row) => {
    const query = logs.get(row.name);
    return query === undefined
      ? row
      : {
          ...row,
          log: createElement(ServiceBuildLog, {
            live: running && row.state === "running",
            projectId: topology?.project.id ?? null,
            query: readsLog ? query : null,
            stands: !running || row.state !== "running",
            subject: row.name,
          }),
        };
  });
  if (region === undefined) {
    // A batch's rows stand from its call's start, named by its own targets.
    return services === undefined
      ? fields
      : { observed: { steps: [], chips: [], provenance: "", services }, ...fields };
  }
  const observed = {
    steps: region.steps,
    chips: region.chips,
    provenance: region.provenance,
    ...(region.pipeline === undefined ? {} : { pipeline: region.pipeline }),
    ...(services === undefined ? {} : { services }),
  };
  // The log is drawn as soon as the card knows the build: a running one's
  // newest lines' room and a settled one's way to it stand before its lines
  // are read, so the card's height is final as it opens and as it lands.
  const stands = operation.phase !== "running";
  // A batch has a log per service, on its row: none for the batch as a whole.
  if (region.buildLogQuery === undefined || services !== undefined) {
    return { observed, ...fields };
  }

  const log: ReactElement = createElement(ZeropsBuildLog, {
    lines: buildLog.lines,
    onToggle: () => setLogOpen(!logOpen),
    open: logOpen,
    stands,
    status: buildLog.status,
    subject: service ?? operation.subject,
  });
  return { observed: { ...observed, log }, ...fields };
}
