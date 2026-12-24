import type { AgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import { normalizeCompactToolLabel } from "@t3tools/client-runtime/work-log/presentation";
import { type TrackedCommands, backgroundJobOf } from "~/zerops/runSteps/steps";
import {
  type WorkLogEntry,
  workEntryDisplayIndicatesToolFailure,
  type TimelineEntry,
} from "../../../session-logic";
import { backgroundLineOf, backgroundRowItems, backgroundSaid } from "../backgroundLine.logic";
import type { ConversationTurn, ConversationStructure } from "../conversation.logic";
import type { HelperFinish, TimelineRowsInput } from "./input";
import type { RunWoke, MessagesTimelineRow } from "./row";

/** Every helper the panel knows to have ended, done, failed or lost, with its time. */
export function helperFinishesOf(model: AgentPanelModel): HelperFinish[] {
  const agents = [
    ...model.directAgents,
    ...model.workflows.flatMap((group) => [
      ...group.phases.flatMap((phase) => phase.members),
      ...group.unphasedMembers,
    ]),
  ];
  return agents.flatMap((agent) =>
    (agent.status === "completed" || agent.status === "failed" || agent.status === "interrupted") &&
    agent.completedAt
      ? [
          {
            id: agent.id,
            title: agent.title,
            finishedAt: agent.completedAt,
            failed: agent.status === "failed",
            ...(agent.status === "interrupted" ? { lost: true as const } : {}),
          },
        ]
      : [],
  );
}

/** A background row's facts: what ran, how it ended, whose (`background`). */
export interface BackgroundOpener {
  readonly key: string;
  readonly entries: ReadonlyArray<WorkLogEntry>;
  readonly tasks: number;
  readonly failed: number;
  readonly lost?: number;
  readonly helpers: boolean;
  readonly title: string | null;
}

/** What background work that woke a run says of itself, as the run quotes it. */
export function backgroundWoke(facts: BackgroundOpener): RunWoke {
  const line = backgroundLineOf(backgroundRowItems(facts), facts.helpers);
  return { kind: "background", said: backgroundSaid(line), failed: line.failed };
}

export function isTaskActivityKind(kind: string | undefined): boolean {
  return kind !== undefined && kind.startsWith("task.");
}

/** The gathered helper whose finish woke a run, as its line says it. */
export function helperFinishedSummary(finish: HelperFinish): {
  tasks: number;
  failed: number;
  lost?: number;
  helpers: true;
  title: string;
} {
  return {
    tasks: 1,
    failed: finish.failed ? 1 : 0,
    ...(finish.lost ? { lost: 1 } : {}),
    helpers: true,
    title: finish.title,
  };
}

/**
 * A run of background work, by task: a watch that reported three times and
 * then finished is one task, and it failed if its last word was a failure.
 */
export function backgroundRunSummary(run: ReadonlyArray<WorkLogEntry>): {
  tasks: number;
  failed: number;
  helpers: boolean;
  title: string | null;
} {
  const lastByTask = new Map<string, WorkLogEntry>();
  for (const entry of run) lastByTask.set(entry.taskId ?? entry.id, entry);
  const last = run.at(-1);
  return {
    tasks: lastByTask.size,
    failed: [...lastByTask.values()].filter(workEntryDisplayIndicatesToolFailure).length,
    // A helper's task names the helper's role; a shell or a watch loop has none.
    helpers: run.length > 0 && run.every((entry) => entry.agentRole !== undefined),
    title: last === undefined ? null : normalizeCompactToolLabel(last.toolTitle ?? last.label),
  };
}

/** The jobs the turn sent to the background, as one line on its card; none it has nothing to say of. */
export function jobsRow(
  turn: ConversationTurn,
  tracked: TrackedCommands,
  isWorking: boolean,
  quiet: boolean,
  awaySince: string | undefined,
): Extract<MessagesTimelineRow, { kind: "background" }> | null {
  const first = turn.stretches[0];
  const last = turn.stretches.at(-1);
  if (first === undefined || last === undefined) return null;
  // What it sent to the background, on its own card: one line, the jobs
  // as they stand now — reported since. While they run, the card waits
  // on them, and what runs alongside says them.
  // While the conversation works, what still runs of it is the working card's: its band holds
  // every job running now, from any turn (`backgroundRunning`), and says each once there.
  const jobs = turn.stretches.flatMap((stretch) =>
    stretch.entries.flatMap((candidate) => {
      if (candidate.kind !== "work") return [];
      const job = backgroundJobOf(candidate.entry, tracked);
      return job === null || (isWorking && job.state === "running") ? [] : [job];
    }),
  );
  if (jobs.length === 0) return null;
  return {
    kind: "background",
    id: `jobs:${first.key}`,
    createdAt: last.endedAt ?? last.startedAt,
    entries: [],
    tasks: jobs.length,
    failed: jobs.filter((job) => job.state === "failed").length,
    helpers: false,
    title: jobs.at(-1)?.title ?? null,
    jobs,
    ...(awaySince !== undefined && jobs.some((job) => job.state === "running")
      ? { awaySince }
      : {}),
    ...(quiet ? { quiet: true as const } : {}),
  };
}

/** Reads what woke each run nobody wrote to, from the conversation's finished background work. */
export function wokenBy(
  input: Pick<TimelineRowsInput, "helperFinishes" | "runCards">,
  entries: ReadonlyArray<TimelineEntry>,
  structure: ConversationStructure,
) {
  /** When a background task or a helper finished: a helper's row takes each report as it comes. */
  const finishedAt = (work: WorkLogEntry) => Date.parse(work.updatedAt ?? work.createdAt);
  // The tasks that finished, by their task. A command's own job is among them: its end is told on
  // its command's step, never as a line, and when its end woke a run it is quoted there: without
  // it a turn nobody wrote to opened on reading its tests' output, woken by nothing. Rows
  // gathering several helpers say only the latest report: which of them finished is the helpers
  // panel's to say (`helperFinishes`).
  const finishedTasks = new Map<string, WorkLogEntry[]>();
  entries.forEach((entry, index) => {
    if (
      entry.kind !== "work" ||
      entry.entry.sourceActivityKind !== "task.completed" ||
      entry.entry.taskId === undefined ||
      structure.looseIndexes.has(index) ||
      (entry.entry.agentSpawn?.agentTaskIds.length ?? 1) > 1 ||
      Number.isNaN(finishedAt(entry.entry))
    ) {
      return;
    }
    const reports = finishedTasks.get(entry.entry.taskId);
    if (reports === undefined) finishedTasks.set(entry.entry.taskId, [entry.entry]);
    else reports.push(entry.entry);
  });
  const helperFinishes = new Map((input.helperFinishes ?? []).map((finish) => [finish.id, finish]));
  /**
   * What woke a run nobody wrote to start, as its record names it: the background work whose end
   * the engine saw wake it (`trigger.wokenBy`). Its tasks, in the order they finished; with none
   * of them a line of its own, a helper of a row that gathers several. A run whose record names
   * nothing says nothing of what woke it.
   */
  const wokeBy = (
    turn: ConversationTurn,
  ): {
    readonly woke: WorkLogEntry[];
    readonly helper: HelperFinish | null;
    /** The Draft whose merge woke it, as its card says (`EngineRunCard.wokeByMerge`). */
    readonly merged: Extract<RunWoke, { kind: "merged" }>["draft"] | null;
  } => {
    const card = input.runCards[turn.turnId ?? ""];
    const runs = card?.runs ?? [];
    const trigger = (runs.find((run) => String(run.id) === turn.turnId) ?? runs[0])?.trigger;
    const named = trigger?.kind === "wake" ? (trigger.wokenBy ?? []) : [];
    const woke = named
      .flatMap((task) => finishedTasks.get(task) ?? [])
      .toSorted((left, right) => finishedAt(left) - finishedAt(right));
    const helper =
      woke.length > 0
        ? null
        : (named.flatMap((task) => helperFinishes.get(task) ?? []).at(0) ?? null);
    return { woke, helper, merged: card?.wokeByMerge ?? null };
  };
  return wokeBy;
}
