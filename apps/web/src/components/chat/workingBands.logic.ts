/**
 * The live background tasks' band: the newest task's title and time, and
 * the other tasks counted by state.
 *
 * Pure: the band draws this.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import type { DockBackgroundTask, DockModel } from "./conversationDock.logic";

export interface BandLine {
  /** Its mark: how it stands. */
  readonly tone: ServiceStatusToneId;
  /** What the one in focus does. */
  readonly title: string;
  /** The others, in words. */
  readonly others: string | null;
  /** Its time: counting while it runs, its length once it ended. */
  readonly startedAt: string;
  readonly endedAt: string | null;
  /** What a screen reader hears, the mark said in its word. */
  readonly label: string;
}

/** A mark's state in a word, for those who cannot see the mark. */
const TONE_WORD: Record<ServiceStatusToneId, string> = {
  busy: "working",
  ok: "done",
  failed: "failed",
  attention: NEEDS_YOU_WORD.toLowerCase(),
  off: "stopped",
};

function newest<T extends { readonly startedAt: string }>(rows: ReadonlyArray<T>): T | undefined {
  return rows.reduce<T | undefined>(
    (best, row) => (best === undefined || row.startedAt >= best.startedAt ? row : best),
    undefined,
  );
}

/** A task's state as its mark; one whose Mate is out of reach (`still`) does not turn. */
export function taskTone(task: DockBackgroundTask): ServiceStatusToneId {
  return task.still === true ? "off" : TASK_TONE[task.state];
}

const TASK_TONE: Record<DockBackgroundTask["state"], ServiceStatusToneId> = {
  running: "busy",
  done: "ok",
  failed: "failed",
  stopped: "off",
  lost: "off",
};

/** The others' states, in the order a reader wants them; one that never reported stopped. */
const OTHERS_ORDER = ["running", "done", "failed", "stopped"] as const;

function othersWords(tasks: ReadonlyArray<DockBackgroundTask>): string | null {
  const groups = OTHERS_ORDER.map((state) => ({
    state,
    count: tasks.filter((task) => (task.state === "lost" ? "stopped" : task.state) === state)
      .length,
  })).filter((group) => group.count > 0);
  if (groups.length === 0) return null;
  return groups
    .map(({ state, count }, index) =>
      index === 0
        ? `${count} ${oneOrMany(count, "other", "others")} ${state}`
        : `${count} ${state}`,
    )
    .join(", ");
}

export function backgroundBand(background: NonNullable<DockModel["background"]>): BandLine {
  const { tasks } = background;
  const running = tasks.filter((task) => task.state === "running");
  // The newest running, else the newest to end.
  const focus =
    newest(running) ??
    tasks.reduce<DockBackgroundTask | undefined>(
      (best, task) =>
        best === undefined || (task.endedAt ?? "") >= (best.endedAt ?? "") ? task : best,
      undefined,
    );
  const tone = focus === undefined ? "off" : taskTone(focus);
  const title = focus?.title ?? "";
  const others = othersWords(tasks.filter((task) => task !== focus));
  return {
    tone,
    title,
    others,
    startedAt: focus?.startedAt ?? "",
    endedAt: focus?.endedAt ?? null,
    label: [
      `Background: ${title}`,
      TONE_WORD[tone] === "working" ? "running" : TONE_WORD[tone],
      others,
    ]
      .filter((part) => part !== null)
      .join(", "),
  };
}
