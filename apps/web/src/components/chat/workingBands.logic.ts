/**
 * The live background tasks' band: the newest task's title and time, and
 * the other tasks counted by state.
 *
 * Pure: the band draws this.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import type { DockBackgroundTask, DockModel } from "./conversationDock.logic";
import { backgroundItemWord } from "./backgroundLine.logic";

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

const OTHERS_ORDER = ["running", "done", "failed", "stopped", "lost"] as const;

const bandWord = (state: DockBackgroundTask["state"]) =>
  state === "lost" ? backgroundItemWord({ state }) : state;

function othersWords(tasks: ReadonlyArray<DockBackgroundTask>): string | null {
  const groups = OTHERS_ORDER.map((state) => ({
    state: bandWord(state),
    count: tasks.filter((task) => task.state === state).length,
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
      focus === undefined || focus.still ? "stopped" : bandWord(focus.state),
      others,
    ]
      .filter((part) => part !== null)
      .join(", "),
  };
}
