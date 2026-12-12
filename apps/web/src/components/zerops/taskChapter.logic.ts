/**
 * A task's head in its conversation: which element heads it there (`taskAskHeads`) — the card of
 * the board ask that proposed it here, or its chapter's own (`TaskChapterView`) — and the one press
 * it offers beside where the task stands. Everything else the reader may do with it waits behind
 * ···.
 */
import type { TaskSession } from "~/zerops/taskSession.logic";

import { TAKEN_TASK_PRESSES } from "./projectAutomation/taskBoard.logic";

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

/** One of a taken task's ways on behind its head's ··· (`taskHeadWays`). */
export type TaskHeadWay =
  | { readonly kind: "done" }
  | { readonly kind: "release" }
  | { readonly kind: "stop" }
  | { readonly kind: "board" }
  | { readonly kind: "chat" }
  | { readonly kind: "link"; readonly url: string };

/**
 * A taken task's ways on behind ···, in their order, whichever card heads it (its chapter's own,
 * the board ask's, or a crew's card in its chapter): Mark done unless it is the head's one press
 * (`taskChapterPress`), Put back, Stop, its sheet on the Board, the chat it was put from, where it
 * came from, its pull request; each only where it is offered.
 */
export function taskHeadWays(input: {
  readonly press: TaskChapterPress;
  readonly done: boolean;
  readonly release: boolean;
  readonly stop: boolean;
  readonly board: boolean;
  readonly chat: boolean;
  /** Where it came from (`mateTaskSourceLink`), and its pull request, each in its own words. */
  readonly links: ReadonlyArray<{ readonly url: string; readonly words: string }>;
}): ReadonlyArray<{ readonly label: string; readonly way: TaskHeadWay }> {
  return [
    ...(input.done && input.press?.kind !== "done"
      ? [{ label: TAKEN_TASK_PRESSES.done, way: { kind: "done" as const } }]
      : []),
    ...(input.release
      ? [{ label: TAKEN_TASK_PRESSES.release, way: { kind: "release" as const } }]
      : []),
    ...(input.stop ? [{ label: "Stop…", way: { kind: "stop" as const } }] : []),
    ...(input.board ? [{ label: "Open on the Board", way: { kind: "board" as const } }] : []),
    ...(input.chat ? [{ label: "Open the chat", way: { kind: "chat" as const } }] : []),
    ...input.links.map((link) => ({
      label: link.words,
      way: { kind: "link" as const, url: link.url },
    })),
  ];
}
