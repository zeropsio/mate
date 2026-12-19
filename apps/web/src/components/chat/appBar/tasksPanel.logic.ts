/** What the head's tasks button counts and its panel lists, from the bar's one answer. */
import {
  MATE_BAR_WORDS,
  mateTaskGroups,
  type MateBar,
  type MateBarRow,
  type MateTaskGroup,
} from "@t3tools/client-runtime/zerops/mateBar";

/**
 * Where the panel's list stands: a read it needs has not answered (`reading`: nothing is known to
 * be open or not), one failed (`unavailable`, named in `failedRead`), it lists the Mate's works
 * (`rows`), nothing is open but taken tasks wait their turn or a crew sets up (`queued`), or
 * nothing at all is open (`empty`).
 */
export type TasksPanelState = "reading" | "unavailable" | "rows" | "queued" | "empty";

export interface TasksPanelView {
  readonly state: TasksPanelState;
  readonly groups: ReadonlyArray<MateTaskGroup>;
  /** Every open work, whoever it waits on. */
  readonly open: number;
  /** One of them waits on the reader. */
  readonly waits: boolean;
  /**
   * The drawing's counts, `null` until the list's reads are whole: what the Mate or its crew is
   * known at work on, the Drafts the reader accepts, the accepted ones the reader merges. A row
   * waiting on someone else, or still checked, stands listed and is not counted.
   */
  readonly atWork: number | null;
  readonly drafts: number | null;
  readonly ready: number | null;
  /** Taken tasks that wait their turn. */
  readonly queued: number;
  /** How many of the Mate's crews set up with no task yet. */
  readonly settingUp: number;
  /** Why the list is not whole, where HQ sent changes this build could not read. */
  readonly unread: string | undefined;
  /** The read that failed, in words. */
  readonly failedRead: string | undefined;
  /** The Board's Backlog, as its press counts it (`boardCount`); `null` until read. */
  readonly board: number | null;
}

export function tasksPanelView(
  bar: Pick<MateBar, "list" | "queued" | "unread" | "failedRead"> &
    Partial<Pick<MateBar, "inProgress" | "inReview" | "crew" | "board">>,
): TasksPanelView {
  const list =
    bar.list !== undefined
      ? bar.list
      : bar.inProgress == null || bar.inReview == null
        ? null
        : { inProgress: bar.inProgress, inReview: bar.inReview, crew: bar.crew ?? null };
  const listed = list === null ? [] : mateTaskGroups(list);
  const keys = new Set(listed.flatMap((group) => group.rows.map((row) => row.key)));
  // A crew's Up next stands with its Mate's work, its row the crews' popover draws.
  const upNext = (list?.crew?.crews ?? []).flatMap((crew): ReadonlyArray<MateBarRow> =>
    crew.doing.kind === "up-next" && crew.work !== null && !keys.has(crew.work.key)
      ? [crew.work]
      : [],
  );
  const groups =
    upNext.length === 0
      ? listed
      : [
          ...listed.filter((group) => group.id !== "with"),
          {
            id: "with" as const,
            rows: [...(listed.find((group) => group.id === "with")?.rows ?? []), ...upNext],
          },
        ];
  const settingUp = (list?.crew?.crews ?? []).filter(
    (crew) => crew.doing.kind === "setting-up",
  ).length;
  const rows = groups.flatMap((group) => group.rows);
  const whole = list !== null;
  const rowsOf = (id: MateTaskGroup["id"]) => groups.find((group) => group.id === id)?.rows ?? [];
  const state: TasksPanelState = !whole
    ? bar.failedRead === undefined
      ? "reading"
      : "unavailable"
    : rows.length > 0
      ? "rows"
      : bar.queued > 0 || settingUp > 0
        ? "queued"
        : "empty";
  return {
    state,
    groups,
    open: rows.length,
    waits: rows.some((row) => row.waits),
    atWork: whole ? rows.filter((row) => row.busy === true).length : null,
    drafts: whole ? rowsOf("accept").filter((row) => row.act !== undefined).length : null,
    ready: whole
      ? rowsOf("merge").filter((row) => row.waits && row.act !== undefined).length
      : null,
    queued: bar.queued,
    settingUp,
    unread: bar.unread,
    failedRead: bar.failedRead,
    board: bar.board ?? null,
  };
}

/** A group's name as the panel heads it. */
export function groupNameOf(id: MateTaskGroup["id"], mateName: string): string {
  return id === "with" ? MATE_BAR_WORDS.withMate(mateName) : MATE_BAR_WORDS.taskGroup[id];
}
