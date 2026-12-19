/** What the head's tasks button counts and its panel lists, from the bar's one answer. */
import {
  mateTaskGroups,
  type MateBar,
  type MateTaskGroup,
} from "@t3tools/client-runtime/zerops/mateBar";

/**
 * Where the panel's list stands: a read it needs has not answered (`reading`: nothing is known to
 * be open or not), it lists the Mate's works (`rows`), nothing is open but taken tasks wait their
 * turn (`queued`), or nothing at all is open (`empty`).
 */
export type TasksPanelState = "reading" | "rows" | "queued" | "empty";

export interface TasksPanelView {
  readonly state: TasksPanelState;
  readonly groups: ReadonlyArray<MateTaskGroup>;
  /** Every open task, whoever it waits on. */
  readonly open: number;
  /** One of them waits on the reader. */
  readonly waits: boolean;
  /** How many stand at each step of the way: the Mate and its crew at work, Drafts to accept, PRs. */
  readonly atWork: number;
  readonly drafts: number;
  readonly ready: number;
  /** Taken tasks that wait their turn. */
  readonly queued: number;
  /** Why the list is not whole, where HQ sent changes this build could not read. */
  readonly unread: string | undefined;
}

export function tasksPanelView(
  bar: Pick<MateBar, "inProgress" | "inReview" | "queued" | "unread">,
): TasksPanelView {
  const groups = mateTaskGroups(bar);
  const count = (id: MateTaskGroup["id"]) =>
    groups.find((group) => group.id === id)?.rows.length ?? 0;
  const rows = groups.flatMap((group) => group.rows);
  const state: TasksPanelState =
    bar.inProgress === null || bar.inReview === null
      ? "reading"
      : rows.length > 0
        ? "rows"
        : bar.queued > 0
          ? "queued"
          : "empty";
  return {
    state,
    groups,
    open: rows.length,
    waits: rows.some((row) => row.waits),
    atWork: count("progress"),
    drafts: count("accept"),
    ready: count("merge"),
    queued: bar.queued,
    unread: bar.unread,
  };
}
