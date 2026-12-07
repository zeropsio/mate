/**
 * Background work as one quiet line (R3, run 9): what a turn sent to the
 * background, on its own card — what runs, what finished, what failed — and,
 * opened, each task once: a failure first, in its own word, with what it
 * reported. Nothing it opens says the line's own words again (R7: a finished
 * task opened onto its own title, or onto `Background command "…" completed`).
 *
 * Pure: the row hands its jobs or its tasks' entries here, and the line draws this.
 */
import { workEntryDisplayIndicatesToolFailure, type WorkLogEntry } from "../../session-logic";
import { normalizeCompactToolLabel } from "@t3tools/client-runtime/work-log/presentation";
import { taskReportWords, taskSaid, type BackgroundJob } from "~/zerops/runSteps/steps";

/** "lost": its session is gone and it never reported. */
export type BackgroundState = "running" | "done" | "failed" | "stopped" | "lost";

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
export function backgroundItemWord(item: BackgroundItem): string {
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
 * open onto each, a failure first. `quiet`: its run ended well (`runEndedWell`), so what failed of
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
      words: `${helpers ? "Helper" : "Background job"} ${STATE_WORD[only.state]}`,
      detail: inline ? `${only.title} · ${only.report}` : only.title,
      mark: only.state,
      failed: !quiet && only.state === "failed",
      single: true,
      items: only.report === null || inline ? [] : [only],
    };
  }
  const noun = helpers ? "helpers" : "background jobs";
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
    mark:
      failed > 0
        ? "failed"
        : running > 0
          ? "running"
          : lost > 0
            ? "lost"
            : stopped === items.length
              ? "stopped"
              : "done",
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

/**
 * Whether a turn's own background jobs (`jobs:` rows) draw their line over its card folded to
 * its line. They are part of how the run worked, as its commands are: the card opened ends on
 * them, and folded it shows only a failure of theirs that still stands. Drawn always, the line
 * stood between the Mate's name and its answer and read as the answer's first words.
 */
export function jobsLineStandsFolded(row: {
  readonly failed: number;
  readonly quiet?: true | undefined;
}): boolean {
  return row.failed > 0 && row.quiet !== true;
}

/** The jobs a turn sent to the background, as the line's items. */
export function jobItems(jobs: ReadonlyArray<BackgroundJob>): ReadonlyArray<BackgroundItem> {
  return jobs.map((job) => ({
    key: job.key,
    title: capitalized(job.title),
    state: job.state,
    report: job.report,
    mono: true,
  }));
}

/** Tasks that reported in, by task — the last word of each — as the line's items. */
export function taskItems(entries: ReadonlyArray<WorkLogEntry>): ReadonlyArray<BackgroundItem> {
  const lastByTask = new Map<string, WorkLogEntry>();
  for (const entry of entries) lastByTask.set(entry.taskId ?? entry.id, entry);
  return [...lastByTask.values()].map((entry) => {
    const title = capitalized(normalizeCompactToolLabel(entry.toolTitle ?? entry.label));
    return {
      key: entry.id,
      title,
      state: workEntryDisplayIndicatesToolFailure(entry) ? "failed" : "done",
      report: taskReportWords(taskSaid(entry), title),
      mono: entry.agentRole === undefined,
    };
  });
}

/**
 * What a background row's line says: its jobs as they stand, its tasks, or the one helper the panel
 * says finished, with no report of its own here. The same facts title a card they woke
 * (`BackgroundOpener`).
 */
export function backgroundRowItems(row: {
  readonly key: string;
  readonly entries: ReadonlyArray<WorkLogEntry>;
  readonly failed: number;
  readonly lost?: number;
  readonly helpers: boolean;
  readonly title: string | null;
  readonly jobs?: ReadonlyArray<BackgroundJob>;
}): ReadonlyArray<BackgroundItem> {
  if (row.jobs !== undefined) return jobItems(row.jobs);
  if (row.entries.length > 0) return taskItems(row.entries);
  return [
    {
      key: row.key,
      title: row.title ?? (row.helpers ? "A helper" : "A background task"),
      state: (row.lost ?? 0) > 0 ? "lost" : row.failed > 0 ? "failed" : "done",
      report: null,
      mono: false,
    },
  ];
}
