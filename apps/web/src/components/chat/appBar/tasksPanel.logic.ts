/** What the head's work button counts and its panel lists, from the bar's one answer. */
import {
  isUnderWayGroup,
  mateTaskGroups,
  type MateBar,
  type MateBarRelease,
  type MateTaskGroup,
} from "@t3tools/client-runtime/zerops/mateBar";

export interface TasksPanelView {
  /** The work under way, by the Board's lanes: Drafts, Pull requests. */
  readonly active: ReadonlyArray<MateTaskGroup>;
  /**
   * The Task Board under it, the project's: its Backlog, the other Mates' work under way, then what
   * landed (Merged, Live).
   */
  readonly rest: ReadonlyArray<MateTaskGroup>;
  /** The Mate's own work has been read: only then does having none say it is free. */
  readonly read: boolean;
  /** Every open work (Drafts and Pull requests), whoever it waits on: the button's count. */
  readonly open: number;
  /** One of them waits on the reader. */
  readonly waits: boolean;
  /** How many stand at each step of the way: the Backlog's tasks, the Mate's Drafts and PRs. */
  readonly backlog: number;
  readonly drafts: number;
  readonly review: number;
  /** Merged changes HQ's release offer counts, as the Release button marks them; `null`: none said. */
  readonly merged: number | null;
  /** Why the list is not whole, where HQ sent changes this build could not read. */
  readonly unread: string | undefined;
}

export function tasksPanelView(
  bar: Pick<
    MateBar,
    "inProgress" | "inReview" | "backlog" | "others" | "merged" | "live" | "unread"
  > &
    Partial<Pick<MateBar, "release">>,
): TasksPanelView {
  const groups = mateTaskGroups(bar);
  const active = groups.filter((group) => isUnderWayGroup(group));
  const count = (id: MateTaskGroup["id"]) =>
    active.find((group) => group.id === id)?.rows.length ?? 0;
  const open = [...(bar.inProgress ?? []), ...(bar.inReview ?? [])];
  return {
    active,
    rest: groups.filter((group) => !isUnderWayGroup(group)),
    read: bar.inProgress !== null && bar.inReview !== null,
    open: open.length,
    waits: open.some((row) => row.waits),
    backlog: bar.backlog.length,
    drafts: count("progress"),
    review: count("review"),
    merged: bar.release?.waits?.count ?? null,
    unread: bar.unread,
  };
}

/**
 * Whether the release has a section in the panel: something waits for one, or one runs, stopped or
 * just landed. With nothing new it has none; main in the drawing still opens what Production runs.
 */
export const releaseShown = ({ look, waits }: Pick<MateBarRelease, "look" | "waits">): boolean =>
  waits !== null || (look !== "rest" && look !== "current");

/**
 * Whether the work button wears the release's mark: one the reader can make, on its way or failed.
 * One that waits for someone else asks nothing of the reader, and one that landed is no more to do.
 */
export const releaseMarked = ({ look, waits }: Pick<MateBarRelease, "look" | "waits">): boolean =>
  waits?.can === true || look === "releasing" || look === "rollingBack" || look === "failed";
