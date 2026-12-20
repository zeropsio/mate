/** What the head's tasks button counts and its panel lists, from the bar's one answer. */
import {
  mateTaskGroups,
  type MateBar,
  type MateTaskGroup,
} from "@t3tools/client-runtime/zerops/mateBar";

export interface TasksPanelView {
  readonly groups: ReadonlyArray<MateTaskGroup>;
  /** Every open task, whoever it waits on. */
  readonly open: number;
  /** One of them waits on the reader. */
  readonly waits: boolean;
  /** How many stand at each step of the way. */
  readonly drafts: number;
  readonly ready: number;
  /** Taken tasks that wait their turn. */
  readonly queued: number;
  /** Merged changes HQ's release offer counts, as the Release button marks them; `null`: none said. */
  readonly merged: number | null;
  /** Why the list is not whole, where HQ sent changes this build could not read. */
  readonly unread: string | undefined;
}

export function tasksPanelView(
  bar: Pick<MateBar, "inProgress" | "inReview" | "queued" | "unread"> &
    Partial<Pick<MateBar, "release">>,
): TasksPanelView {
  const groups = mateTaskGroups(bar);
  const count = (id: MateTaskGroup["id"]) =>
    groups.find((group) => group.id === id)?.rows.length ?? 0;
  const rows = groups.flatMap((group) => group.rows);
  return {
    groups,
    open: rows.length,
    waits: rows.some((row) => row.waits),
    drafts: count("accept"),
    ready: count("merge"),
    queued: bar.queued,
    merged: bar.release?.waits?.count ?? null,
    unread: bar.unread,
  };
}
