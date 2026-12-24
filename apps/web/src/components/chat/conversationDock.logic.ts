/**
 * What the Mate at work shows besides its words: the operations running now,
 * the helpers and their states, the Mate's task list, the background tasks,
 * and a pause's countdown — while a turn runs, and after it for as long as
 * work runs on in the background.
 *
 * Pure: the ChatView reads the thread and hands the pieces here.
 */
import { subagentName } from "@t3tools/client-runtime/zerops/subagentName";
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  isActiveSubagentStatus,
  type AgentPanelModel,
  type RuntimeSubagent,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { standupRunsOn, type ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { INERT_TASK_TYPES, type OrchestrationThreadActivity } from "@t3tools/contracts";

import type { ActivePlanState, TimelineEntry } from "../../session-logic";
import { splitBatchDeploy, timelineEntryTurnId } from "./conversation.logic";
import { jobLost, type LiveJobs } from "~/zerops/runSteps/liveJobs";
import { beyondTitle, helperNowWords, helperSpan } from "./helpers.logic";

/** Operations that run long enough to watch: a pipeline, a multi-step setup, a stand-up's builds. */
const DOCKED_KINDS: ReadonlySet<ZeropsOperation["kind"]> = new Set([
  "deploy",
  "import",
  "bootstrap",
  "mount",
  "standup",
]);

export interface DockHelpersLine {
  readonly count: number;
  readonly waiting: number;
  readonly waitsOn: string | null;
  readonly failed: number;
  readonly cutOff: number;
  readonly done: boolean;
  readonly names: ReadonlyArray<string>;
  /** The helpers the line counts, newest first: the transcript's helper records read them. */
  readonly helperIds: ReadonlyArray<string>;
  /** Null opens the Helpers list. */
  readonly helperId: string | null;
  /** The row to bring into view on the Helpers page. */
  readonly rowId: string;
  readonly clock: { readonly startedAt: string; readonly endedAt: string | null } | null;
  readonly away: boolean;
  /**
   * What the one helper at work does now (`helperNowWords`), where it says more than its title;
   * null while several work, one needs a look, or it says nothing yet (R10: twelve minutes and
   * fourteen commits under a line that only named its task).
   */
  readonly now: string | null;
}

/** The server's names for the work that outlived the turn, as the menu row reads them. */
type WorkItems = ReadonlyArray<{
  readonly title: string | null;
  readonly of: "helper" | "mate";
  readonly since: number;
}>;

/** A task the Mate runs in the background — a shell, a watch loop — not a helper. */
export interface DockBackgroundTask {
  readonly id: string;
  /** What it was asked to do, in the words it was given. */
  readonly title: string;
  /** "lost": it never reported and the server holds it no longer (`jobLost`). */
  readonly state: "running" | "done" | "failed" | "stopped" | "lost";
  readonly turnId: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  /** Running when its Mate went out of reach, `endedAt` that moment: it neither turns nor counts. */
  readonly still?: true;
}

export interface DockModel {
  readonly operations: ReadonlyArray<ZeropsOperation>;
  readonly helpers: DockHelpersLine | null;
  readonly tasks: {
    readonly steps: ActivePlanState["steps"];
    readonly done: number;
  } | null;
  readonly background: {
    readonly tasks: ReadonlyArray<DockBackgroundTask>;
    readonly running: number;
    readonly done: number;
    readonly failed: number;
  } | null;
  readonly pause: { readonly resetsAt: string | null } | null;
  /**
   * After the turn, the tray stands under the last answer: helpers still at work, or the jobs of
   * a helper that ended (after a turn the band holds only those, `helperJobsBand`).
   */
  readonly trayAfterTurn?: true;
  /**
   * The running turn's pipelines and background tasks that ended, as they
   * ended: a bar the person watched run shows how it ended a moment before
   * its room eases shut (`withEndingsHeld`).
   */
  readonly endings?: {
    /** A batch deploy's, a row per service. */
    readonly operations: ReadonlyArray<ZeropsOperation>;
    readonly tasks: ReadonlyArray<DockBackgroundTask>;
    /** The to-do list, once its every step is done. */
    readonly todo?: DockModel["tasks"];
  };
}

/** How long a bar that ended shows how it ended before its room eases shut (pass 35). */
export const BAND_ENDING_MS = 800;

/**
 * What the band draws running, by key: each pipeline's, each background
 * task's and the to-do list's.
 */
export function bandKeys(dock: DockModel | null): ReadonlySet<string> {
  return new Set([
    ...(dock?.tasks === null || dock?.tasks === undefined ? [] : ["tasks"]),
    ...(dock?.operations ?? []).map((operation) => operation.key),
    ...(dock?.background?.tasks ?? [])
      .filter((task) => task.state === "running")
      .map((task) => `task:${task.id}`),
  ]);
}

/** Of what the band drew running before, what has ended since: it shows its ending a moment. */
function endedSince(before: ReadonlySet<string>, dock: DockModel | null): ReadonlyArray<string> {
  const running = bandKeys(dock);
  const ended = new Set([
    ...(dock?.endings?.todo == null ? [] : ["tasks"]),
    ...(dock?.endings?.operations ?? []).map((operation) => operation.key),
    ...(dock?.endings?.tasks ?? []).map((task) => `task:${task.id}`),
  ]);
  return [...before].filter((key) => !running.has(key) && ended.has(key));
}

/** What the band drew running, and the endings it holds. */
export interface BandSeen {
  readonly running: ReadonlySet<string>;
  readonly held: ReadonlySet<string>;
  /** How many times each bar has ended: a new ending holds its whole time again. */
  readonly ends: ReadonlyMap<string, number>;
}

/**
 * The band after a new dock: what it no longer runs, and the band drew
 * running, is held — unless a resync brought it, which nobody watched end.
 */
export function bandSeenNext(seen: BandSeen, dock: DockModel | null, syncing: boolean): BandSeen {
  const ended = syncing ? [] : endedSince(seen.running, dock);
  if (ended.length === 0) return { running: bandKeys(dock), held: seen.held, ends: seen.ends };
  const ends = new Map(seen.ends);
  for (const key of ended) ends.set(key, (ends.get(key) ?? 0) + 1);
  return { running: bandKeys(dock), held: new Set([...seen.held, ...ended]), ends };
}

/**
 * The dock as the band draws it, with the endings `held` drawn as they ended
 * (`BAND_ENDING_MS`), beside what runs: a deploy that finished shows it
 * finished, a task that failed says so, then the bar leaves. A failure is
 * then told once, as its row in the record.
 */
export function withEndingsHeld(
  dock: DockModel | null,
  held: ReadonlySet<string>,
): DockModel | null {
  if (dock === null || held.size === 0) return dock;
  const operations = (dock.endings?.operations ?? []).filter((operation) =>
    held.has(operation.key),
  );
  const tasks = (dock.endings?.tasks ?? []).filter((task) => held.has(`task:${task.id}`));
  const todo = dock.tasks ?? (held.has("tasks") ? (dock.endings?.todo ?? null) : null);
  if (operations.length === 0 && tasks.length === 0 && todo === dock.tasks) {
    return dock;
  }
  const shownTasks = [...(dock.background?.tasks ?? []), ...tasks];
  return {
    ...dock,
    operations: [...dock.operations, ...operations].toSorted((a, b) =>
      a.anchorAt.localeCompare(b.anchorAt),
    ),
    tasks: todo,
    background: backgroundGroup(shownTasks),
  };
}

function payloadString(payload: Record<string, unknown>, key: string): string | undefined {
  const value = payload[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

const STOPPED_STATUSES: ReadonlySet<string> = new Set(["stopped", "cancelled", "interrupted"]);

/** A task and its command's call that ended together: the task was the call. */
const TRACKED_TOLERANCE_MS = 3_000;

/**
 * The thread's background tasks, from their lifecycle: each by what it was
 * asked to do, running until it ends done, failed or stopped. Helpers are
 * the helpers panel's, a helper's own shells its own, and plan bookkeeping
 * no one's. Claude Code also tracks any command that runs past a few seconds
 * as a task: while the Mate waits on its call the task is the call — a step
 * of its run, never a background task; only a command whose call returned
 * while its task ran on went to the background.
 */
export function foldBackgroundTasks(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
): DockBackgroundTask[] {
  type Draft = {
    id: string;
    title: string | undefined;
    state: DockBackgroundTask["state"];
    turnId: string | null;
    startedAt: string;
    endedAt: string | null;
    toolUseId: string | undefined;
  };
  // Each command's call, and when it returned.
  const callEndedAt = new Map<string, number | null>();
  for (const activity of activities) {
    if (!activity.kind.startsWith("tool.")) continue;
    const payload =
      activity.payload !== null && typeof activity.payload === "object"
        ? (activity.payload as Record<string, unknown>)
        : null;
    if (payload === null || payload.itemType !== "command_execution") continue;
    const callId = payloadString(payload, "toolCallId");
    if (callId === undefined) continue;
    const ended = activity.kind === "tool.completed" ? Date.parse(activity.createdAt) : null;
    if (!callEndedAt.has(callId) || ended !== null) callEndedAt.set(callId, ended);
  }
  const byId = new Map<string, Draft>();
  for (const activity of activities) {
    if (
      activity.kind !== "task.started" &&
      activity.kind !== "task.progress" &&
      activity.kind !== "task.completed"
    ) {
      continue;
    }
    const payload =
      activity.payload !== null && typeof activity.payload === "object"
        ? (activity.payload as Record<string, unknown>)
        : null;
    const taskId = payload === null ? undefined : payloadString(payload, "taskId");
    if (payload === null || taskId === undefined) continue;
    if (payload.agentKind === "agent" || payloadString(payload, "agentId") !== undefined) continue;
    const taskType = payloadString(payload, "taskType");
    if (taskType !== undefined && INERT_TASK_TYPES.has(taskType)) continue;
    const title =
      payloadString(payload, "title") ??
      (activity.kind === "task.started" ? payloadString(payload, "detail") : undefined);
    const toolUseId = payloadString(payload, "toolUseId");
    let draft = byId.get(taskId);
    if (draft === undefined) {
      draft = {
        id: taskId,
        title,
        state: "running",
        turnId: activity.turnId,
        startedAt: activity.createdAt,
        endedAt: null,
        toolUseId,
      };
      byId.set(taskId, draft);
    } else {
      if (draft.title === undefined) draft.title = title;
      if (draft.toolUseId === undefined) draft.toolUseId = toolUseId;
    }
    if (activity.kind === "task.completed") {
      const status = payloadString(payload, "status");
      draft.state =
        status === "failed" || activity.tone === "error"
          ? "failed"
          : status === "lost"
            ? "lost"
            : status !== undefined && STOPPED_STATUSES.has(status)
              ? "stopped"
              : "done";
      draft.endedAt = activity.createdAt;
    }
  }
  const tracksACall = (draft: Draft): boolean => {
    if (draft.toolUseId === undefined || !callEndedAt.has(draft.toolUseId)) return false;
    const returned = callEndedAt.get(draft.toolUseId) ?? null;
    if (returned === null) return true;
    return draft.endedAt !== null && Date.parse(draft.endedAt) - returned <= TRACKED_TOLERANCE_MS;
  };
  return [...byId.values()]
    .filter((draft) => !tracksACall(draft))
    .map(({ toolUseId: _toolUseId, ...draft }) => ({
      ...draft,
      title: draft.title ?? "A background task",
    }));
}

/**
 * The background bar while something in it runs: what runs, and what the
 * running turn sent to the background or saw end — so a task that finishes
 * fills its segment and the count of what finished only rises (run 9: a bar
 * of running tasks only read full beside "0/3", and fell from 5 to 4). An
 * earlier turn's task that ended before this one began is its own card's.
 * Nothing runs: no bar.
 */
function backgroundRunning(
  tasks: ReadonlyArray<DockBackgroundTask>,
  turn: { readonly id: string | null; readonly startedMs: number },
): DockModel["background"] {
  if (!tasks.some((task) => task.state === "running")) return null;
  return backgroundGroup(
    tasks.filter(
      (task) =>
        task.state === "running" ||
        (turn.id !== null && task.turnId === turn.id) ||
        (task.endedAt !== null && Date.parse(task.endedAt) >= turn.startedMs),
    ),
  );
}

/**
 * The jobs its helpers left running after their own end: a helper's job outlives the helper that
 * started it (a helper started a four-minute wait and reported at once), and no helper stands for
 * it. The Mate's own jobs stand on the run that sent them (CS34).
 */
function helperJobsBand(work: WorkItems): DockModel["background"] {
  return backgroundGroup(
    work
      .filter((item) => item.of === "helper")
      .map((job, index) => ({
        id: `helper-job-${index}-${job.since}`,
        title: job.title ?? "A subagent's job",
        state: "running",
        turnId: null,
        startedAt: new Date(job.since).toISOString(),
        endedAt: null,
      })),
  );
}

function backgroundGroup(tasks: ReadonlyArray<DockBackgroundTask>): DockModel["background"] {
  return tasks.length === 0
    ? null
    : {
        tasks,
        running: tasks.filter((task) => task.state === "running").length,
        done: tasks.filter((task) => task.state === "done").length,
        failed: tasks.filter((task) => task.state === "failed").length,
      };
}

/**
 * The band while its Mate is out of reach (`awaySince`): nobody knows that a job runs on, so it
 * stands as it was when the Mate was last heard, as a turn's own job list does (`jobListOf`).
 */
function stoodAt(
  background: DockModel["background"],
  awaySince: string | null,
): DockModel["background"] {
  if (background === null || awaySince === null) return background;
  return {
    ...background,
    tasks: background.tasks.map((task) =>
      task.state === "running" ? { ...task, endedAt: awaySince, still: true as const } : task,
    ),
  };
}

/** A helper's name in every helpers line and record. */
export function helperTitle(agent: RuntimeSubagent): string {
  return subagentName(agent.title, agent.role);
}

function spanStart(agent: RuntimeSubagent): string {
  const { since, ranMs } = helperSpan(agent);
  if (since !== null) return since;
  if (agent.completedAt !== null && ranMs !== null) {
    return new Date(Date.parse(agent.completedAt) - ranMs).toISOString();
  }
  return agent.startedAt ?? agent.firstSeenAt;
}

/**
 * When a helper finished what it was given: its end, or, for one that rests until it is addressed
 * again (Codex's), when it came to rest. Null while it works.
 */
function finishedAt(agent: {
  readonly completedAt: string | null;
  readonly status: string;
  readonly updatedAt: string;
}): string | null {
  return agent.completedAt ?? (agent.status === "idle" ? agent.updatedAt : null);
}

/**
 * The helpers of the turn running now, flattened: the direct ones and each
 * workflow's members — those it started, and any from before still working.
 * A helper an earlier turn finished is that turn's history, not this one's.
 */
function dockHelpers(
  model: AgentPanelModel,
  turnStartedAt: string | null,
  turnRuns: boolean,
  waitsOn: string | null,
  awaySince: string | null,
): DockHelpersLine | null {
  const since = turnStartedAt === null ? Number.NEGATIVE_INFINITY : Date.parse(turnStartedAt);
  const agents = [
    ...model.directAgents,
    ...model.workflows.flatMap((group) => [
      ...group.phases.flatMap((phase) => phase.members),
      ...group.unphasedMembers,
    ]),
  ].filter((agent) => {
    const finished = finishedAt(agent);
    return finished === null || Date.parse(finished) >= since;
  });
  if (!turnRuns && !agents.some((agent) => isActiveSubagentStatus(agent.status))) return null;
  return helpersLineOf(agents, waitsOn, awaySince);
}

/**
 * One line for a set of helpers: its counts, the naming rule (one helper that
 * needs attention, else every helper while none does, else none) and the press
 * it decides (the one named helper's card, else the Helpers list at `rowId`).
 */
export function helpersLineOf(
  agents: ReadonlyArray<RuntimeSubagent>,
  waitsOn: string | null,
  awaySince: string | null,
): DockHelpersLine | null {
  const first = agents[0];
  if (first === undefined) return null;
  const ordered = agents.toSorted((a, b) =>
    (b.startedAt ?? b.firstSeenAt).localeCompare(a.startedAt ?? a.firstSeenAt),
  );
  const waiting = ordered.filter((agent) => agent.status === "waiting");
  const failed = ordered.filter((agent) => agent.status === "failed");
  const cutOff = ordered.filter((agent) => agent.status === "interrupted");
  const noteworthy = [...waiting, ...failed, ...cutOff];
  const done = agents.every((agent) => agent.status === "completed" || agent.status === "idle");
  const atWork = ordered.filter((agent) => isActiveSubagentStatus(agent.status));
  const only = noteworthy.length === 0 && atWork.length === 1 ? atWork[0] : undefined;
  const named =
    noteworthy.length === 1
      ? noteworthy
      : noteworthy.length > 1 || (done && agents.length > 1)
        ? []
        : ordered;
  const clock =
    noteworthy.length > 0
      ? null
      : {
          startedAt: agents.map(spanStart).toSorted()[0] ?? spanStart(first),
          endedAt: agents.some((agent) => isActiveSubagentStatus(agent.status))
            ? awaySince
            : (agents
                .map((agent) => agent.completedAt ?? agent.updatedAt)
                .toSorted()
                .at(-1) ?? null),
        };
  return {
    count: agents.length,
    waiting: waiting.length,
    waitsOn,
    failed: failed.length,
    cutOff: cutOff.length,
    done,
    names: named.map(helperTitle),
    helperIds: ordered.map((agent) => agent.id),
    helperId: named.length === 1 ? (named[0]?.id ?? null) : null,
    rowId: (noteworthy[0] ?? ordered[0] ?? first).id,
    clock,
    away: awaySince !== null,
    now: only === undefined ? null : beyondTitle(helperTitle(only), helperNowWords(only)),
  };
}

/**
 * What a helpers line says is not calm, in its order: who waits ("needs you",
 * or on whom), then failed, then cut off. The tray adds "done" after them.
 */
export function helpersLineStates(
  line: Pick<DockHelpersLine, "count" | "waiting" | "waitsOn" | "failed" | "cutOff">,
): ReadonlyArray<string> {
  const waiting =
    line.waiting === 0
      ? null
      : line.waitsOn !== null
        ? `${line.waiting} ${oneOrMany(line.waiting, "waits", "wait")} on ${line.waitsOn}`
        : oneOrMany(
            line.count,
            "needs you",
            `${line.waiting} ${oneOrMany(line.waiting, "needs", "need")} you`,
          );
  return [
    waiting,
    line.failed > 0 ? `${line.failed} failed` : null,
    line.cutOff > 0 ? `${line.cutOff} cut off` : null,
  ].filter((part) => part !== null);
}

/** A helpers line's lead: amber when one needs you, red when one failed or was cut off. */
export function helpersLineTone(
  line: Pick<DockHelpersLine, "waiting" | "waitsOn" | "failed" | "cutOff">,
): "attention" | "failed" | null {
  return line.waiting > 0 && line.waitsOn === null
    ? "attention"
    : line.failed > 0 || line.cutOff > 0
      ? "failed"
      : null;
}

export function deriveDock(input: {
  readonly timelineEntries: ReadonlyArray<TimelineEntry>;
  readonly isWorking: boolean;
  readonly runningTurnId: string | null;
  /** Latest turn's start, including after the turn settles. */
  readonly turnStartedAt?: string | null;
  readonly helpersWaitOn?: string | null;
  readonly awaySince?: string | null;
  readonly agentPanelModel: AgentPanelModel;
  readonly plan: ActivePlanState | null;
  /** The thread's background tasks, folded from its activities. */
  readonly backgroundTasks?: ReadonlyArray<DockBackgroundTask>;
  /** The server's word on work that outlived the turn. */
  readonly backgroundLiveness?: "working" | "monitoring" | null;
  /** What that work is, in the server's words the menu row reads (`backgroundWork`'s items). */
  readonly work?: WorkItems | undefined;
  /** The jobs the server holds live (`~/zerops/runSteps/liveJobs`): a running one it does not is lost. */
  readonly liveJobs?: LiveJobs | null;
  /** The thread is held by a usage limit: when it resets, if known. */
  readonly pause: { readonly resetsAt: string | null } | null;
  /**
   * Stand-ups whose builds ran on after their call returned and that the
   * store's reading of their services says are done, by key (`useStandupsDone`).
   */
  readonly standupsDone?: ReadonlySet<string>;
}): DockModel | null {
  // A task that never reported and that the server holds no longer is lost:
  // never running in the band (the run card's line says so too).
  const backgroundTasks = (input.backgroundTasks ?? []).map((task) =>
    task.state === "running" &&
    jobLost(
      { id: task.id, ofLiveTurn: input.isWorking && task.turnId === input.runningTurnId },
      input.liveJobs ?? null,
    )
      ? { ...task, state: "lost" as const }
      : task,
  );
  const turnStartedAt =
    input.turnStartedAt ??
    (input.runningTurnId === null
      ? null
      : (input.timelineEntries.find((entry) => timelineEntryTurnId(entry) === input.runningTurnId)
          ?.createdAt ?? null));
  const helpers = dockHelpers(
    input.agentPanelModel,
    turnStartedAt,
    input.isWorking,
    input.helpersWaitOn ?? null,
    input.awaySince ?? null,
  );
  const afterTurn = input.isWorking ? null : (input.backgroundLiveness ?? null);
  if (!input.isWorking && (afterTurn !== null || helpers !== null)) {
    const background =
      helpers === null && afterTurn === "working"
        ? stoodAt(helperJobsBand(input.work ?? []), input.awaySince ?? null)
        : null;
    return {
      operations: [],
      helpers,
      tasks: null,
      background,
      pause: null,
      ...(helpers !== null || background !== null ? { trayAfterTurn: true as const } : {}),
    };
  }

  // A bar stands for what runs without the Mate waiting on it: the running
  // turn's pipelines whose call returned while they run on (a stand-up's
  // builds). One the Mate waits on is the live slot's; one that ended leaves
  // — its line stays in the record, what is still broken goes to the result.
  // A batch deploy is a row per service.
  // A stand-up's call settles it as its report said (`standupRunsOn`): it
  // runs on while that report says a service builds, until the store's
  // reading of its services says they are done.
  // A session whose follow-up call the Mate waits on (`openedAt`) is the
  // live slot's, never the band's.
  const runsOn = (operation: ZeropsOperation) =>
    (operation.phase === "running" &&
      operation.returnedAt !== undefined &&
      operation.openedAt === undefined) ||
    (standupRunsOn(operation) && !(input.standupsDone?.has(operation.key) ?? false));
  const operations =
    input.isWorking && input.runningTurnId !== null
      ? input.timelineEntries.flatMap((entry) =>
          entry.kind === "operation" &&
          DOCKED_KINDS.has(entry.operation.kind) &&
          entry.operation.turnId === input.runningTurnId &&
          runsOn(entry.operation)
            ? splitBatchDeploy(entry.operation).filter(
                (operation) => operation.phase === "running" || runsOn(operation),
              )
            : [],
        )
      : [];

  const plan = input.plan;
  const tasks =
    input.isWorking &&
    plan !== null &&
    plan.steps.length > 1 &&
    plan.steps.some((step) => step.status !== "completed") &&
    (input.runningTurnId === null || plan.turnId === input.runningTurnId)
      ? {
          steps: plan.steps,
          done: plan.steps.filter((step) => step.status === "completed").length,
        }
      : null;

  const turnStart = turnStartedAt === null ? Number.NaN : Date.parse(turnStartedAt);
  // What runs in the background now, from this turn or before, with what
  // this turn sent along that finished (`backgroundRunning`).
  const background = input.isWorking
    ? stoodAt(
        backgroundRunning(backgroundTasks, { id: input.runningTurnId, startedMs: turnStart }),
        input.awaySince ?? null,
      )
    : null;

  const pause = input.isWorking ? null : input.pause;
  // What ended this turn: a bar the person watched shows its ending a moment.
  // A batch deploy ends a row per service, as the band drew it.
  const endings =
    input.isWorking && input.runningTurnId !== null
      ? {
          operations: input.timelineEntries.flatMap((entry) =>
            entry.kind === "operation" &&
            DOCKED_KINDS.has(entry.operation.kind) &&
            entry.operation.turnId === input.runningTurnId
              ? splitBatchDeploy(entry.operation).filter(
                  (operation) => operation.phase !== "running" && !runsOn(operation),
                )
              : [],
          ),
          // One started before this turn ends in it too.
          tasks: backgroundTasks.filter(
            (task) =>
              task.state !== "running" &&
              (task.turnId === input.runningTurnId ||
                (task.endedAt !== null && Date.parse(task.endedAt) >= turnStart)),
          ),
          todo:
            tasks === null &&
            plan !== null &&
            plan.steps.length > 1 &&
            plan.steps.every((step) => step.status === "completed") &&
            (input.runningTurnId === null || plan.turnId === input.runningTurnId)
              ? { steps: plan.steps, done: plan.steps.length }
              : null,
        }
      : null;
  const ends =
    endings !== null &&
    (endings.operations.length > 0 || endings.tasks.length > 0 || endings.todo !== null);
  return operations.length === 0 &&
    helpers === null &&
    tasks === null &&
    background === null &&
    pause === null &&
    !ends
    ? null
    : {
        operations,
        helpers,
        tasks,
        background,
        pause,
        ...(ends ? { endings } : {}),
      };
}
