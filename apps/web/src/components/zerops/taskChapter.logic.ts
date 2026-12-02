/**
 * A task's head in its conversation: which element heads it there (`taskAskHeads`) — the card of
 * the board ask that proposed it here, or its chapter's own (`TaskChapterView`) — and the one press
 * it offers beside where the task stands, its next act. Everything else the reader may do with it
 * waits behind ···.
 */
import type { TaskSession } from "~/zerops/taskSession.logic";

/**
 * The heading's one press: Review, once the task has an open change — its change in Mate where the
 * reader can open it, else its pull request on GitHub while that is open; Mark done, once its Mate
 * answered it without a change and the reader took it. Nothing to press while its Mate works,
 * waits on an answer (the ask in the conversation is where it is answered) or once it is done.
 */
export type TaskChapterPress =
  | { readonly kind: "change" }
  | { readonly kind: "pull-request"; readonly url: string }
  | { readonly kind: "done" }
  | null;

export function taskChapterPress(
  session: Pick<TaskSession, "status" | "change" | "pullRequest" | "answered">,
  canOpenChange: boolean,
  canMarkDone = false,
): TaskChapterPress {
  if (session.answered === true && canMarkDone) return { kind: "done" };
  if (session.status !== "review") return null;
  if (session.change !== null && canOpenChange) return { kind: "change" };
  const pullRequest = session.pullRequest;
  if (pullRequest !== null && pullRequest.state === "open")
    return { kind: "pull-request", url: pullRequest.url };
  return null;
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
