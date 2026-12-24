import type { MateTaskSource } from "@t3tools/contracts";
import { isPersonRow, opensRun } from "./gaps.logic";
import type { MessagesTimelineRow } from "./row";

/**
 * The task a row heads in its conversation: a chapter's opening, or the card of the board ask
 * that proposed it here (`taskAskHeads`); `null` for every other row. What finds a task's head —
 * the bar over the column, a conversation opened at a task — reads it here.
 */
export function headedTask(
  row: MessagesTimelineRow,
): { readonly taskId: string | null; readonly source: MateTaskSource } | null {
  if (row.kind === "task-ask") return { taskId: row.taskId, source: row.source };
  if (row.kind === "board-request") return row.task ?? null;
  return null;
}

/** A task a row heads in its conversation (`headedTask`). */
type HeadedTask = NonNullable<ReturnType<typeof headedTask>>;

/** The chapter a row stands in: its task, and whether the row is the task's heading. */
interface RowChapter {
  readonly task: HeadedTask;
  readonly head: boolean;
}

/**
 * The HQ id of the task a turn's opening row says it is of: a task's word told to its Mate, or the
 * person's message naming its task (an automated Mate's); `undefined`: it names none.
 */
function openerTaskId(row: MessagesTimelineRow): string | null | undefined {
  if (row.kind === "task-message") return row.taskId;
  if (row.kind === "message" && row.message.role === "user") return row.message.taskId;
  return undefined;
}

/**
 * The task chapter each row stands in, by its index; `null`: none. A chapter opens at its task's
 * heading and holds that turn, and every later turn its opening row says is of the task (a word
 * on it told to its Mate, a message naming it), wherever it stands. Any other turn (a question,
 * a command, another Mate's message) is no task's: the rows down to the next turn's opening are in
 * no chapter. A message sent into a running turn, and a resume of it, stay in that turn.
 */
export function rowChapters(rows: ReadonlyArray<MessagesTimelineRow>): Array<RowChapter | null> {
  const tasks = new Map<string | null, HeadedTask>();
  let current: HeadedTask | null = null;
  return rows.map((row) => {
    const heads = headedTask(row);
    if (heads !== null) {
      tasks.set(heads.taskId, heads);
      current = heads;
      return { task: heads, head: true };
    }
    // A crew's run for a task stands in that task's chapter, whatever turn it stands after.
    const crewTask =
      row.kind === "crew-run" && row.run.taskId !== null ? tasks.get(row.run.taskId) : undefined;
    if (crewTask !== undefined) return { task: crewTask, head: false };
    const continues =
      (row.kind === "message" && row.aside) ||
      (row.kind === "event" && row.event.type === "resumed");
    if (!continues && (isPersonRow(row) || opensRun(row))) {
      const taskId = openerTaskId(row);
      current = taskId === undefined ? null : (tasks.get(taskId) ?? null);
    }
    return current === null ? null : { task: current, head: false };
  });
}
