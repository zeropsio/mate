import type { TimelineEntry } from "../../../session-logic";
import type { ConversationStructure, MessageEntry } from "../conversation.logic";
import { awaitedMateAnswers } from "./asks.logic";
import type { TimelineRowsInput } from "./input";
import { personRowsOf } from "./personRows.logic";
import type { MessagesTimelineRow } from "./row";

/** A notice's row (`notice`): it stands under the conversation's last turn and is never one. */
const NOTICE_ROW = "notice:";

/** Whether a row is the conversation's own: never a notice standing under its last turn. */
export const ownRow = (id: string): boolean => !id.startsWith(NOTICE_ROW);

/** The conversation's end: what it waits on, what ended it, what comes next, and what still holds. */
export function pushTail(
  rows: MessagesTimelineRow[],
  input: TimelineRowsInput,
  entries: ReadonlyArray<TimelineEntry>,
  structure: ConversationStructure,
  waiting: ReadonlyArray<MessageEntry>,
  personRow: ReturnType<typeof personRowsOf>,
): void {
  const drawAfterWork = !input.isWorking && input.afterWorkHasRows === true;
  // The after-turn tray stands under the last answer while helpers work on.
  if (drawAfterWork) {
    rows.push({
      kind: "after-work",
      id: "after-work",
      createdAt: rows.at(-1)?.createdAt ?? "",
    });
  } else if (!input.isWorking && input.crewmate !== true) {
    // Nothing at work: a message sent to another Mate that has no answer yet is what it waits on.
    const awaited = awaitedMateAnswers(entries);
    if (awaited.length > 0) {
      rows.push({
        kind: "mate-wait",
        id: "mate-wait",
        createdAt: rows.at(-1)?.createdAt ?? "",
        awaited,
      });
    }
  }
  // A Stop that ended the last run is its card's to say ("stopped after 28s"); the line says it only
  // when what was stopped is work that run left behind.
  const lastTurn = structure.turns.at(-1);
  const cardSaysStopped =
    lastTurn !== undefined &&
    (lastTurn.brokeOff !== null ||
      (lastTurn.interrupted && lastTurn.interruption?.continuation !== "manual"));
  // A failure the last card already says under its line is said once, there. They are the same by the
  // error both hold, never by the words it is said in.
  const cardSaysFailure =
    input.endNotice != null &&
    lastTurn?.brokeOff != null &&
    lastTurn.brokeOff.quiet !== true &&
    lastTurn.brokeOff.reason !== null &&
    input.endNotice.error?.includes(lastTurn.brokeOff.reason) === true;
  if (
    input.endNotice != null &&
    !(input.endNotice.stop === true && cardSaysStopped) &&
    !cardSaysFailure
  ) {
    const at = rows.at(-1)?.createdAt ?? "";
    rows.push({
      kind: "error",
      id: "thread-error",
      createdAt: at,
      entry: {
        id: "thread-error",
        createdAt: at,
        label: input.endNotice.words,
        tone: input.endNotice.calm ? "info" : "error",
      },
      calm: input.endNotice.calm,
      dismissible: true,
    });
  }
  // The engine summarising the earlier conversation on its own is no turn of the Mate's: no card,
  // nothing working. It draws the line a typed /compact draws while it runs, its clock its sign of
  // life, so what waits behind it reads why; it goes when the compaction ends.
  if (input.compactingSince != null) {
    rows.push({
      kind: "event",
      id: "engine-compaction",
      createdAt: new Date(input.compactingSince).toISOString(),
      event: { type: "command", command: { name: "compact", args: "" }, done: false },
    });
  }
  // The tasks waiting their turn, as HQ holds them, in the order they start: a brief still queued
  // behind the turn under way is one of them, so it draws no row of its own.
  for (const task of input.upNext ?? []) {
    rows.push({
      kind: "up-next",
      id: `up-next:${task.id}`,
      createdAt: task.takenAt || (rows.at(-1)?.createdAt ?? ""),
      task,
    });
  }
  for (const entry of waiting) {
    if (entry.message.task !== undefined) continue;
    const row = personRow(entry, -1, false);
    if (row !== null) rows.push(row);
  }
  input.queuedMessages?.forEach((queuedMessage, index) => {
    rows.push({
      kind: "queued-message",
      id: `queued-message:${queuedMessage.id}`,
      createdAt: queuedMessage.createdAt,
      queuedMessage,
      isNext: index === 0,
      heldAhead: (input.queuedMessages ?? [])
        .slice(0, index)
        .some((ahead) => ahead.holdUntilUserAction === true),
    });
  });
  for (const noticeId of input.notices ?? []) {
    rows.push({
      kind: "notice",
      id: `${NOTICE_ROW}${noticeId}`,
      createdAt: rows.at(-1)?.createdAt ?? "",
      noticeId,
    });
  }
}
