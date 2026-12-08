/**
 * A task's head in its conversation: which element heads it there (`taskAskHeads`) — the card of
 * the board ask that proposed it here, or its chapter's own (`TaskChapterView`) — and the one press
 * it offers beside where the task stands. Everything else the reader may do with it waits behind
 * ···.
 */
import { WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ChapterStanding, WorkStop } from "@t3tools/client-runtime/zerops/work/workCard";
import type { TaskSession } from "~/zerops/taskSession.logic";
import type { TaskTone } from "~/zerops/taskStatus";

import { LANES, laneOf, laneState, TASK_REPLIED } from "./projectAutomation/taskBoard.logic";

/**
 * The heading's one press: Mark done, once its Mate answered it without a change and the reader
 * took it. A task with code has its card in the chapter, which carries Accept and Merge; nothing
 * else stands on the heading.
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

/** A task's tone on its record, as a chapter's standing inks it. */
const RECORD_TONE: Readonly<Record<TaskTone, Pick<ChapterStanding, "tone" | "pulse" | "waits">>> = {
  working: { tone: "busy", pulse: true, waits: false },
  needs: { tone: "attention", pulse: false, waits: true },
  review: { tone: "busy", pulse: false, waits: false },
  finished: { tone: "ok", pulse: false, waits: false },
  failed: { tone: "failed", pulse: false, waits: false },
  quiet: { tone: "quiet", pulse: false, waits: false },
};

/**
 * Where a task stands by its own record, while no change of it is read (`chapterStanding`): the
 * stop of the lane its Board stands it in (`laneOf`) and that lane's word and tone (`laneState`).
 * Its word is its stop's, but where it waits on the reader before review (Needs you), was answered
 * without a change (Replied, its taker's Mark done on the heading), or its brief waits its turn
 * (Up next). Work that
 * ended any other way has no stop. `null` until its status is read.
 */
export function taskRecordStanding(
  session: Pick<TaskSession, "status" | "linkedStanding" | "briefQueued" | "answered">,
): ChapterStanding | null {
  const { status } = session;
  if (status === null) return null;
  const lane = laneOf(status, session.linkedStanding);
  const index = LANES.findIndex((entry) => entry.id === lane);
  const stop = index >= 0 && index < WORK_PHASE_WORDS.length ? (index as WorkStop) : null;
  const state =
    // Answered, it stands at its stop in that stop's ink, as the pill and the Board stand it: only
    // HQ's ask of the reader turns a stop amber, and HQ asks nothing of an answered task.
    session.answered === true
      ? { words: TASK_REPLIED, tone: "review" as const }
      : laneState(lane, status, session.briefQueued === true, session.linkedStanding);
  const own =
    session.answered === true ||
    status === "failed" ||
    (state.tone === "needs" && lane !== "review") ||
    (lane === "progress" && session.briefQueued === true);
  return {
    stop,
    word: stop === null || own ? state.words : WORK_PHASE_WORDS[stop],
    ...RECORD_TONE[state.tone],
  };
}
