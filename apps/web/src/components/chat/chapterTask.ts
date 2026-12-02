/**
 * The Board task whose chapter the Mate's words stand in (`MessagesTimelineRow.chapterTask`): from
 * its heading in the conversation down to the next task's. What the words hold reads it here — a
 * crew-run card there starts a run for that task (`crewRunFrom`).
 */
import { createContext } from "react";

export interface ChapterTask {
  /** HQ's id of the task taken into this conversation. */
  readonly taskId: string;
  /** Its title, as its source gave it. */
  readonly title: string;
}

/** `null`: words in no task's chapter, or outside a conversation's timeline. */
export const ChapterTaskContext = createContext<ChapterTask | null>(null);
