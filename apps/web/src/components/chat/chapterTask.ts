/**
 * The Board task whose chapter the Mate's words stand in (`MessagesTimelineRow.chapterTask`): its
 * heading's turn and every later turn of the task (`rowChapters`). What the words hold reads it here — a
 * crew-run card there starts a run for that task (`useCrewCardTask`).
 */
import { createContext } from "react";

import type { TaskHeadOf } from "../zerops/TaskHeadWays";

export interface ChapterTask {
  /** HQ's id of the task taken into this conversation. */
  readonly taskId: string;
  /** Its title, as its source gave it. */
  readonly title: string;
  /** Where it came from: its chapter's head reads its ways (Mark done, Open on the Board) by it. */
  readonly source: TaskHeadOf["task"];
  /**
   * The task was taken again since a crew's card in these words (`crewCardTasks`): the card is of an
   * earlier take and has none of the task's presses.
   */
  readonly takenAgain?: true;
}

/** `null`: words in no task's chapter, or outside a conversation's timeline. */
export const ChapterTaskContext = createContext<ChapterTask | null>(null);

/**
 * The conversation's item the Mate's words stand in (the message's id, its engine item's): a card
 * there that starts a crew run names it (`crewRunFrom`), so the conversation keeps the card in view
 * while the run lives. `null` outside a conversation's timeline.
 */
export const WordsItemContext = createContext<string | null>(null);
