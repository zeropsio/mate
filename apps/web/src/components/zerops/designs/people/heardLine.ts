/**
 * The line of an element others type in, as this canvas shows it: one laying of all of them, in
 * one place, so a frame is told one line's words once.
 */
import type { WordRun } from "@t3tools/shared/design/model";
import { layWords } from "@t3tools/shared/design/words";

/**
 * One person's typing in an element: the words their field began from (null: not said, what it
 * holds stands whole), and what it holds now.
 */
export interface Typing {
  readonly laid: string | null;
  readonly typed: string;
}

const textOf = (runs: ReadonlyArray<WordRun>) =>
  runs.map((run) => (typeof run === "string" ? run : "")).join("");

/**
 * Each typist's change laid on the page's own words in turn, in the order given (the room's, never
 * who spoke last), so every one's letters stand at once and the line is the same at each message.
 */
export function heardLine(page: string, typings: ReadonlyArray<Typing>): string {
  let line = page;
  for (const { laid, typed } of typings)
    line = laid === null || laid === line ? typed : textOf(layWords([laid], [typed], [line]).runs);
  return line;
}
