/**
 * A platform operation's row, in one model for every kind the card docks —
 * a stand-up, an import, a deploy: a label that names the operation (never a
 * list of hosts that truncates), the mark of the step it is on, words that
 * say its state once, and, opened, a plain line per service: its state, the
 * step it is on, or — failed — why. "Failed" never stands alone: the reason
 * lives on the failed service's line.
 */
import type { ActivityProcess } from "@t3tools/client-runtime/zerops/activity/dto";
import type {
  PipelineReadout,
  PipelineSpokenState,
} from "@t3tools/client-runtime/zerops/activity/pipelineReadout";
import {
  standupStepRole,
  type ZeropsOperation,
  type ZeropsOperationKind,
  type ZeropsOperationPhase,
  type ZeropsOperationStep,
} from "@t3tools/client-runtime/zerops/model";

import type { BatchServiceRow } from "../zerops/operation/BatchServiceRows";
import { drawnSteps } from "../zerops/operation/drawnSteps";

/**
 * How a row's mark says it stands, as the step rows beside it say theirs: running, done, failed,
 * still to come, stopped before its end, or done with something it found wrong.
 */
export type RowMark = "running" | "done" | "failed" | "waiting" | "stopped" | "attention";

type OperationLineState = "waits" | "building" | "up" | "failed";

/** A service under an operation: its state and, failed, why — when anything says. */
interface OperationLine {
  readonly host: string;
  readonly state: OperationLineState;
  readonly reason?: string;
}

const STEP_LINE: Record<ZeropsOperation["steps"][number]["state"], OperationLineState> = {
  queued: "waits",
  running: "building",
  done: "up",
  failed: "failed",
  skipped: "waits",
};

/**
 * An import's services, a line each, in the order it named them. A failed
 * one's reason is the tool's own (its step's note), else the platform's (its
 * process, `reasons` by host), else the call's error when it failed alone.
 */
export function importLines(
  operation: ZeropsOperation,
  reasons: ReadonlyMap<string, string> = new Map(),
): ReadonlyArray<OperationLine> {
  const failed = operation.steps.filter((step) => step.state === "failed").length;
  return operation.steps.map((step): OperationLine => {
    const state = STEP_LINE[step.state];
    if (state !== "failed") return { host: step.label, state };
    const reason =
      step.note ??
      reasons.get(step.label) ??
      (failed === 1 ? operation.explanation?.reason : undefined);
    return reason === undefined
      ? { host: step.label, state }
      : { host: step.label, state, reason: firstLine(reason) };
  });
}

function firstLine(text: string): string {
  return text.trim().split("\n")[0]?.trim() ?? "";
}

/**
 * What names the operation on its bar: the half a stand-up stands up (its development, or the
 * Mate's preview of it), an
 * import and how many services it creates, a deploy and its service.
 */
export function operationSubject(operation: ZeropsOperation): string {
  switch (operation.kind) {
    case "standup":
      // The stand-up's stage half is the Mate's preview, never the project's stage.
      return operation.subject === "stage" ? "Preview" : "Development";
    case "import": {
      const count = operation.steps.length;
      if (count === 1) return `Import · ${operation.steps[0]?.label ?? ""}`;
      return count === 0 ? "Import" : `Import · ${count} services`;
    }
    case "deploy":
      return `Deploy · ${operation.target?.hostname ?? operation.subject}`;
    default:
      return operation.subject;
  }
}

/**
 * The bar's words once its lines say how it went, saying the state once:
 * all failed, "Failed" — the label names what; some, "1 of 2 failed"; none,
 * its own word ("Imported"). Null while it runs: its step says it then.
 */
export function settledOperationWords(
  operation: ZeropsOperation,
  lines: ReadonlyArray<OperationLine>,
): string | null {
  if (operation.phase === "running") return null;
  const failed = lines.filter((line) => line.state === "failed").length;
  if (failed === 0) return operation.statusWord;
  return failed === lines.length ? "Failed" : `${failed} of ${lines.length} failed`;
}

const LINE_ROW: Record<OperationLineState, Pick<BatchServiceRow, "state" | "stateLabel">> = {
  waits: { state: "waiting", stateLabel: "Queued" },
  building: { state: "running", stateLabel: "Creating" },
  up: { state: "done", stateLabel: "Created" },
  failed: { state: "failed", stateLabel: "Failed" },
};

/** An import's service as its row says it, as a batch deploy's (`BatchServiceRows`). */
export function operationLineRow(
  line: OperationLine,
): Pick<BatchServiceRow, "name" | "state" | "stateLabel" | "reason"> {
  return {
    ...LINE_ROW[line.state],
    name: line.host,
    ...(line.reason === undefined ? {} : { reason: line.reason }),
  };
}

/**
 * The platform's reasons for an operation's failed services, by host: the
 * reason on the latest failed process that names each service — of the
 * operation's own processes (`processIds`) when it knows them.
 */
export function processReasons(
  processes: ReadonlyArray<ActivityProcess>,
  serviceIds: ReadonlyMap<string, string>,
  processIds?: ReadonlyArray<string>,
): ReadonlyMap<string, string> {
  const own = processIds === undefined ? null : new Set(processIds);
  const reasons = new Map<string, string>();
  for (const [host, serviceId] of serviceIds) {
    const failed = processes
      .filter(
        (process) =>
          process.failReason !== undefined &&
          process.serviceStackIds.includes(serviceId) &&
          (own === null || own.has(process.id)),
      )
      .sort((left, right) => Date.parse(left.created) - Date.parse(right.created))
      .at(-1);
    if (failed?.failReason !== undefined) reasons.set(host, failed.failReason);
  }
  return reasons;
}

/**
 * How far a running batch deploy is, said once some of its services are out: "2 of 7 deployed".
 * Its rows carry each service's state, so its line wears no bead per service.
 */
export function batchProgressWord(
  services: ReadonlyArray<{ readonly state: string }> | undefined,
): string | null {
  if (services === undefined || services.length === 0) return null;
  const deployed = services.filter((service) => service.state === "done").length;
  return deployed === 0 ? null : `${deployed} of ${services.length} deployed`;
}

/** A pipeline step's state as its row's mark. */
const PIPELINE_MARK: Record<PipelineSpokenState, RowMark> = {
  finished: "done",
  running: "running",
  activating: "running",
  failed: "failed",
  waiting: "waiting",
  cancelled: "stopped",
};

/** A pipeline whose steps the platform has listed. */
function listed(pipeline: PipelineReadout): boolean {
  return !pipeline.calculating && pipeline.steps.length > 0;
}

/** What a row reads of an operation for its step and its mark: its kind, how it stands, its steps. */
interface SteppedOperation {
  readonly kind: ZeropsOperationKind;
  readonly phase: ZeropsOperationPhase;
  readonly steps: ReadonlyArray<ZeropsOperationStep>;
}

/** The step a pipeline is on: the one it names, else the one running. */
function pipelineNow(pipeline: PipelineReadout) {
  return (
    pipeline.steps.find((step) => step.id === pipeline.currentStepId) ??
    pipeline.steps.find((step) => PIPELINE_MARK[step.state] === "running") ??
    null
  );
}

/**
 * The step a running operation is on, in words: its name as the Zerops GUI names it ("Build"), or
 * the sentence of the step that failed — never as if it ran on. A deploy's pipeline, read off the
 * platform (`pipeline`), stands for the steps its call reserved; null while it names none.
 */
export function liveOperationStep(
  operation: SteppedOperation,
  pipeline?: PipelineReadout,
): string | null {
  if (pipeline !== undefined && listed(pipeline)) {
    const now = pipelineNow(pipeline);
    return now === null ? null : now.state === "failed" ? now.sentence : now.label;
  }
  if (pipeline?.calculating === true) return "Calculating steps";
  const steps =
    operation.kind === "standup"
      ? operation.steps.filter((step) => standupStepRole(step) === "own")
      : operation.steps;
  const now =
    steps.find((step) => step.state === "running") ??
    steps.find((step) => step.state === "failed") ??
    null;
  return now === null ? null : now.label;
}

/**
 * An operation's mark on its row: while it runs, the mark of the step it is on — its pipeline's,
 * else its own: one still to come waits, one that failed has failed — and running while it names
 * none; settled, how it ended — a call that went through with a step that found something wrong
 * in the attention ink, one declined, stopped or cut off before its end stopped.
 */
export function operationMark(operation: SteppedOperation, pipeline?: PipelineReadout): RowMark {
  switch (operation.phase) {
    case "running": {
      if (pipeline !== undefined && listed(pipeline)) {
        const now = pipelineNow(pipeline);
        return now === null ? "running" : PIPELINE_MARK[now.state];
      }
      const { steps } = operation;
      if (steps.some((step) => step.state === "running")) return "running";
      if (steps.some((step) => step.state === "failed")) return "failed";
      return steps.length > 0 && steps.every((step) => step.state === "queued")
        ? "waiting"
        : "running";
    }
    case "failed":
      return "failed";
    case "done":
      return operation.steps.some((step) => step.state === "failed") ? "attention" : "done";
    default:
      return "stopped";
  }
}

/**
 * What an operation's card read of the platform (`useOperationCard`'s
 * observed region), counted: its pipeline's steps or its own, the processes
 * beside it, and whether it has a build log. Null while it read nothing.
 */
interface ObservedLines {
  readonly steps: number;
  readonly chips: number;
  readonly log: boolean;
}

export function observedLinesOf(
  observed:
    | {
        readonly steps: ReadonlyArray<unknown>;
        readonly chips?: ReadonlyArray<unknown>;
        readonly pipeline?: PipelineReadout;
        readonly services?: ReadonlyArray<unknown>;
        readonly log?: unknown;
      }
    | undefined,
): ObservedLines | null {
  if (observed === undefined) return null;
  return {
    // A batch draws a row per service, never the one pipeline it follows.
    steps:
      observed.services !== undefined && observed.services.length > 0
        ? observed.services.length
        : observed.pipeline !== undefined && listed(observed.pipeline)
          ? observed.pipeline.steps.length
          : observed.steps.length,
    chips: observed.chips?.length ?? 0,
    log: observed.log !== undefined && observed.log !== null,
  };
}

/**
 * Whether the live slot draws an operation open onto its card: once the card
 * read its pipeline's steps or its build log — while it runs, and as it ended
 * there, so it lands in the history as it stood. The processes beside it
 * alone never open it: they may not be read once its call settled.
 */
export function showsCardInSlot(observed: ObservedLines | null): boolean {
  return observed !== null && (observed.steps > 0 || observed.log);
}

/**
 * How much an operation opens to (`opensOnto`, the owner's colleague, 2026-10-01:
 * "you don't need an arrow if it doesn't show anything"): a stand-up's
 * services, an import's, else the parts its own card draws — its steps, a
 * reason and its log, the version whose pipeline and log it reads, its links,
 * what a read returned, a check's picture or what it read of the page — and
 * what its card read of the platform (`observed`): a running deploy's
 * pipeline and build log. None: a deploy with no steps and no log yet opens
 * onto nothing.
 */
export function detailLines(
  operation: ZeropsOperation,
  standupRows: number | null,
  observed: ObservedLines | null = null,
  /** A dev server's address, as the topology knows it: its card draws the way to it (`devServerUrlFor`). */
  devServerUrl: string | undefined = undefined,
): number {
  if (operation.kind === "standup") return standupRows ?? 0;
  if (operation.kind === "import") return Math.max(operation.steps.length, observed?.steps ?? 0);
  // A read's card draws what it returned in place of its steps and its reason.
  if (operation.readResult !== undefined) {
    return returnedLines(operation.readResult, operation.steps) + operation.links.length;
  }
  // A result-line kind's one step is drawn only when it failed (`drawnSteps`).
  const own = drawnSteps(operation, operation.steps).length;
  // What it read of the platform stands for the steps its call reserved.
  const drawn =
    observed === null
      ? own
      : (observed.steps > 0 ? observed.steps : own) + observed.chips + (observed.log ? 1 : 0);
  const openLink = operation.kind === "devServer" && devServerUrl !== undefined ? 1 : 0;
  return (
    drawn +
    operation.links.length +
    openLink +
    (operation.explanation === undefined ? 0 : 1) +
    (operation.restartReading === undefined ? 0 : 1) +
    (operation.version === undefined ? 0 : 1) +
    (operation.screenshot === undefined ? 0 : 1) +
    (operation.browserRead === undefined ? 0 : 1)
  );
}

/** What a read's card draws of what it returned: a log's lines and its note, a row each, a process each. */
function returnedLines(
  read: NonNullable<ZeropsOperation["readResult"]>,
  steps: ZeropsOperation["steps"],
): number {
  if (read.pending) return 0;
  switch (read.kind) {
    case "logs":
      return read.lines.length + (read.counts === undefined && read.note === undefined ? 0 : 1);
    case "events":
      return read.rows.length + (read.more === undefined ? 0 : 1);
    case "discover":
      return read.rows.length;
    case "process":
      return steps.length;
  }
}

/**
 * The line of the one deploy or stand-up that stands open in the live slot, a deploy on its card,
 * a stand-up on its services:
 * the newest running one, else, none running, the newest as it ended there —
 * the others stay a line each, so the slot never outgrows its room. The one
 * standing open (`held`) keeps standing until it plops: one that ended first
 * gives way only once it left the slot, a running one only to a newer one
 * running. A batch is one line, like any call.
 */
export function slotOpenDeployLine(
  lines: ReadonlyArray<{ readonly key: string; readonly operation: ZeropsOperation }>,
  held: string | null = null,
): string | null {
  // A stand-up's services are its progress, as a deploy's pipeline is its own: both stand open.
  const deploys = lines.filter(
    (line) => line.operation.kind === "deploy" || line.operation.kind === "standup",
  );
  const newestRunning = deploys.findLast((line) => line.operation.phase === "running");
  const standing = deploys.find((line) => line.key === held);
  if (
    standing !== undefined &&
    (standing.operation.phase !== "running" || newestRunning === standing)
  ) {
    return standing.key;
  }
  return (newestRunning ?? deploys.at(-1))?.key ?? null;
}
