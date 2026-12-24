import type { MateTaskSource } from "@t3tools/contracts";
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

export function isPersonRow(row: MessagesTimelineRow): boolean {
  return (row.kind === "message" && row.message.role === "user") || row.kind === "queued-message";
}

/**
 * What stands where the person's message would, opening a run nobody typed:
 * a command, a resume, the task handed to a crewmate, the crew's report, what woke the Mate
 * (`woke:` — background work no run owns is a line of its own, not an opener).
 */
export function opensRun(row: MessagesTimelineRow): boolean {
  return (
    (row.kind === "background" && row.id.startsWith("woke:")) ||
    row.kind === "crew-card" ||
    row.kind === "task-message" ||
    row.kind === "mate-message" ||
    row.kind === "panel-message" ||
    row.kind === "task-ask" ||
    (row.kind === "event" &&
      (row.event.type === "command" ||
        row.event.type === "resumed" ||
        row.event.type === "crew-report"))
  );
}

/** Something opened in the conversation: a task's heading, the person's words, or a run's start. */
export function opens(row: MessagesTimelineRow): boolean {
  return headedTask(row) !== null || isPersonRow(row) || opensRun(row);
}
