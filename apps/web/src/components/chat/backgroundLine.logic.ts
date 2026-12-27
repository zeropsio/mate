/**
 * Background work as the conversation draws it. Work no run owns, or that woke the run under it, is
 * one quiet line (R3, run 9) — what runs, what finished, what failed — and, opened, each task once:
 * a failure first, with what it reported; nothing it opens says the line's own words again (R7). A
 * turn's own jobs are a list of steps on its card (`jobListOf`).
 *
 * Pure: the row hands its jobs or its tasks' entries here, and the row draws this.
 */
import { workEntryDisplayIndicatesToolFailure, type WorkLogEntry } from "../../session-logic";
import {
  taskEndOf,
  type WorkLogTaskEntry,
} from "@t3tools/client-runtime/work-log/activity-normalization";
import { normalizeCompactToolLabel } from "@t3tools/client-runtime/work-log/presentation";
import { taskReportWords, type BackgroundJob } from "~/zerops/runSteps/steps";
import { formatWorkDuration } from "./conversation.logic";

export type BackgroundState = BackgroundJob["state"];

/** One task, as the opened line lists it. */
export interface BackgroundItem {
  readonly key: string;
  readonly title: string;
  readonly state: BackgroundState;
  /** What it reported past its title and its state, or null. */
  readonly report: string | null;
  /** Its report is a shell's output, set in mono; a helper's is words. */
  readonly mono: boolean;
}

export interface BackgroundLineModel {
  /** What happened, said first: "Background job finished", "3 background jobs: 1 running, 2 finished". */
  readonly words: string;
  /** One task's own label after the words, and a short report of it; none where the words count. */
  readonly detail: string | null;
  /** How it stands, for its mark: a failure, then anything still running, else how it ended. */
  readonly mark: BackgroundState;
  /** A failure of it still stands, in red: none once its run ended well, its word kept (K9). */
  readonly failed: boolean;
  /** One task: its line names it, and it opens onto its report alone. */
  readonly single: boolean;
  /** What it opens onto: empty where the line says it all. */
  readonly items: ReadonlyArray<BackgroundItem>;
}

const STATE_WORD: Record<BackgroundState, string> = {
  running: "running",
  done: "finished",
  failed: "failed",
  stopped: "stopped",
  lost: "didn't report back",
};

/** A report short enough to read on its row — "Exit code 3" — rather than in a block under it. */
export function reportsInline(report: string): boolean {
  return !report.includes("\n") && report.length <= 60;
}

/** The word an item wears in the opened list. */
export function backgroundItemWord(item: Pick<BackgroundItem, "state">): string {
  return STATE_WORD[item.state];
}

function capitalized(value: string): string {
  return value.length === 0 ? value : value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * The line over its items. One task says what it is and how it stands, then its own label —
 * "Background job failed · Run the soak test" — and opens onto its report alone: the label is the
 * Mate's note to itself, and glued to its state it read as one garbled sentence ("… new progress
 * lines and run end finished"). Several are counted by state, each count only ever rising, and
 * open onto each, a failure first. `quiet`: its run is at work or ended well (`failureStanding`), so what failed of
 * it says so in the same words, in no red (K9).
 */
export function backgroundLineOf(
  items: ReadonlyArray<BackgroundItem>,
  helpers: boolean,
  quiet = false,
): BackgroundLineModel {
  const failed = items.filter((item) => item.state === "failed").length;
  const running = items.filter((item) => item.state === "running").length;
  const lost = items.filter((item) => item.state === "lost").length;
  // A job stopped is its own state: never one that finished (Milo's second stress run counted a
  // job Milo stopped as finished).
  const stopped = items.filter((item) => item.state === "stopped").length;
  const done = items.length - failed - running - lost - stopped;
  const [only] = items;
  if (items.length === 1 && only !== undefined) {
    // A short report reads on the line itself: nothing left to open.
    const inline = only.report !== null && reportsInline(only.report);
    return {
      words: `${helpers ? "Subagent" : "Background job"} ${STATE_WORD[only.state]}`,
      detail: inline ? `${only.title} · ${only.report}` : only.title,
      mark: only.state,
      failed: !quiet && only.state === "failed",
      single: true,
      items: only.report === null || inline ? [] : [only],
    };
  }
  const noun = helpers ? "subagents" : "background jobs";
  const counts = [
    running > 0 ? `${running} running` : null,
    done > 0 && (running > 0 || failed > 0 || lost > 0 || stopped > 0) ? `${done} finished` : null,
    failed > 0 ? `${failed} failed` : null,
    stopped > 0 ? `${stopped} stopped` : null,
    lost > 0 ? `${lost} didn't report back` : null,
  ].filter((part): part is string => part !== null);
  return {
    words:
      counts.length === 0
        ? `${items.length} ${noun} finished`
        : running === items.length
          ? `${items.length} ${noun} running`
          : `${items.length} ${noun}: ${counts.join(", ")}`,
    detail: null,
    mark: standingOf(items.map((item) => item.state)),
    failed: !quiet && failed > 0,
    single: false,
    // A failure first: it is what the person came to read.
    items: [
      ...items.filter((item) => item.state === "failed"),
      ...items.filter((item) => item.state !== "failed"),
    ],
  };
}

/** The line whole, for a label or a card's title: its words, then its task's label. */
export function backgroundSaid(line: Pick<BackgroundLineModel, "words" | "detail">): string {
  return line.detail === null ? line.words : `${line.words} · ${line.detail}`;
}

/** How many jobs a run's card lists straight: past this, they fold behind their count. */
const JOBS_LISTED = 3;

/** One job as its row of the list: its mark, its plain name, its time at the right. */
export interface JobRow {
  readonly key: string;
  readonly title: string;
  readonly state: BackgroundState;
  /** Running, the clock it ticks from; ended, how long it took; null where neither is known. */
  readonly time: { readonly since: string } | { readonly took: string } | null;
  /** What it reported past its title, under a failure only. */
  readonly report: string | null;
  /** Its failure still stands, in the failure ink: none once its run ended well (K9). */
  readonly alarm: boolean;
  /** Running when its Mate went out of reach: its mark and its clock stand there. */
  readonly still?: true;
}

/** The jobs a turn sent to the background, as its card lists them (`jobListOf`). */
export interface JobListModel {
  /** In the order they were sent: a job's state changes on its own row, which never moves. */
  readonly rows: ReadonlyArray<JobRow>;
  /**
   * Past `JOBS_LISTED`: one row that marks how they stand and counts how many of them ended,
   * "3/5", opening onto each.
   */
  readonly folded: {
    readonly ended: number;
    readonly total: number;
    readonly mark: BackgroundState;
    readonly alarm: boolean;
    readonly still?: true;
  } | null;
}

/** How several stand, as one mark: a failure, then anything still running, else how they ended. */
function standingOf(states: ReadonlyArray<BackgroundState>): BackgroundState {
  if (states.includes("failed")) return "failed";
  if (states.includes("running")) return "running";
  if (states.includes("lost")) return "lost";
  return states.every((state) => state === "stopped") ? "stopped" : "done";
}

/**
 * A turn's background jobs as a list of steps: each a row with its mark, its name and its time,
 * the state told by the mark, never by a word after the name. A failure stands in the failure ink
 * with what it reported, unless its run ended well (`quiet`, K9). Past `JOBS_LISTED` they fold
 * behind one row with their count. While the Mate is out of reach (`awaySince`) nobody knows that a
 * job runs on: it stands as it was when the Mate was last heard, neither turning nor counting.
 */
export function jobListOf(
  jobs: ReadonlyArray<BackgroundJob>,
  quiet = false,
  awaySince?: string,
): JobListModel {
  const rows = jobs.map((job): JobRow => {
    const still = awaySince !== undefined && job.state === "running";
    const until = still ? awaySince : job.endedAt;
    const took =
      until === null ? Number.NaN : Math.max(0, Date.parse(until) - Date.parse(job.startedAt));
    return {
      key: job.key,
      title: capitalized(job.title),
      state: job.state,
      time:
        job.state === "running" && !still
          ? { since: job.startedAt }
          : Number.isFinite(took)
            ? { took: formatWorkDuration(took) }
            : null,
      report: job.state === "failed" ? job.report : null,
      alarm: !quiet && job.state === "failed",
      ...(still ? { still: true as const } : {}),
    };
  });
  return {
    rows,
    folded:
      rows.length > JOBS_LISTED
        ? {
            ended: rows.filter((row) => row.state !== "running").length,
            total: rows.length,
            mark: standingOf(rows.map((row) => row.state)),
            alarm: rows.some((row) => row.alarm),
            ...(rows.some((row) => row.still) ? { still: true as const } : {}),
          }
        : null,
  };
}

/**
 * Whether a turn's own background jobs (`jobs:` rows) stand as their list. Opened, its card's
 * record says each job on the command that sent it, ticking there while it runs: the list would
 * say them twice. Folded to its line, the card lists them while one runs or a failure of theirs
 * still stands, and takes no room otherwise: a list drawn always stood between the Mate's name
 * and its answer and read as the answer's first words.
 */
export function jobsListStands(
  row: {
    readonly jobs?: ReadonlyArray<BackgroundJob> | undefined;
    readonly failed: number;
    readonly quiet?: true | undefined;
  },
  card: "folded" | "open",
): boolean {
  if (card === "open") return false;
  return (
    (row.jobs?.some((job) => job.state === "running") ?? false) ||
    (row.failed > 0 && row.quiet !== true)
  );
}

export function backgroundTaskItem(entry: WorkLogTaskEntry): BackgroundItem {
  const title = capitalized(normalizeCompactToolLabel(entry.toolTitle ?? entry.label));
  const end = taskEndOf(entry);
  return {
    key: entry.id,
    title,
    state: end.word === "not-known" ? "running" : end.word,
    report: taskReportWords(end, title),
    mono: entry.agentRole === undefined,
  };
}

/** Tasks that reported in, by task — the last word of each — as the line's items. */
function taskItems(entries: ReadonlyArray<WorkLogEntry>): ReadonlyArray<BackgroundItem> {
  const lastByTask = new Map<string, WorkLogEntry>();
  for (const entry of entries) lastByTask.set(entry.taskId ?? entry.id, entry);
  return [...lastByTask.values()].map((entry) => {
    const item = backgroundTaskItem(entry);
    if (entry.sourceActivityKind?.startsWith("task.")) return item;
    // A loose line can also contain a tool call that no turn owns.
    const state: BackgroundState =
      entry.toolLifecycleStatus === "stopped"
        ? "stopped"
        : workEntryDisplayIndicatesToolFailure(entry)
          ? "failed"
          : "done";
    return { ...item, state };
  });
}

/**
 * What a background row's line says: its tasks, or the one helper the panel says finished, with no
 * report of its own here. The same facts title a card they woke (`BackgroundOpener`).
 */
export function backgroundRowItems(row: {
  readonly key: string;
  readonly entries: ReadonlyArray<WorkLogEntry>;
  readonly failed: number;
  readonly lost?: number;
  readonly helpers: boolean;
  readonly title: string | null;
}): ReadonlyArray<BackgroundItem> {
  if (row.entries.length > 0) return taskItems(row.entries);
  return [
    {
      key: row.key,
      title: row.title ?? (row.helpers ? "A subagent" : "A background task"),
      state: (row.lost ?? 0) > 0 ? "lost" : row.failed > 0 ? "failed" : "done",
      report: null,
      mono: false,
    },
  ];
}
