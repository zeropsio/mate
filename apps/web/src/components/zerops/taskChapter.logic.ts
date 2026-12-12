/**
 * A task's head in its conversation: which element heads it there (`taskAskHeads`) — the card of
 * the board ask that proposed it here, or its chapter's own (`TaskChapterView`) — and the one press
 * it offers beside where the task stands. Everything else the reader may do with it waits behind
 * ···.
 */
import type { TaskSession } from "~/zerops/taskSession.logic";

/**
 * The heading's one press: Mark done, once HQ asks the reader, its taker, for it (its Mate replied
 * without a change) and offers it. A task with code has its card in the chapter, which carries
 * Accept and Merge; nothing else stands on the heading.
 */
export type TaskChapterPress = { readonly kind: "done" } | null;

export function taskChapterPress(
  session: Pick<TaskSession, "answered">,
  canMarkDone: boolean,
): TaskChapterPress {
  return session.answered === true && canMarkDone ? { kind: "done" } : null;
}

/**
 * Which element heads each task taken into a conversation, by HQ's id of it: the board ask that
 * proposed it in this conversation (its request id), where one names it, so the proposal's card is
 * the task's one element there; a task no ask here names (taken from the Board, a chat elsewhere,
 * Slack, GitHub, a webhook, or one of a plan's) is headed by its chapter's own card. An ask whose
 * task went elsewhere heads nothing here.
 */
export function taskAskHeads(
  asks: ReadonlyArray<{ readonly requestId: string; readonly taskId: string | null }>,
  /** HQ's ids of the tasks whose brief opened a turn in this conversation. */
  taken: ReadonlyArray<string | null>,
): ReadonlyMap<string, string> {
  const here = new Set(taken);
  const heads = new Map<string, string>();
  for (const { requestId, taskId } of asks)
    if (taskId !== null && here.has(taskId) && !heads.has(taskId)) heads.set(taskId, requestId);
  return heads;
}
