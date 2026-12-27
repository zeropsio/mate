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
  for (const typing of typings) {
    const { laid } = typing;
    line =
      laid === null || laid === line
        ? typing.typed
        : textOf(layWords([laid], [typing.typed], [line]).runs);
  }
  return line;
}

/** A typist of the room in an element's line: who, and their typing. */
export interface Typist extends Typing {
  readonly who: string;
}

/**
 * The room's typing in an element's line on the page shown now: null where nobody types there, the
 * page as shown. Their saves are in the page as they make them (their steps come over the room).
 */
export function lineNow(page: string, typing: ReadonlyArray<Typist>): string | null {
  const typists = typing.toSorted((a, b) => (a.who < b.who ? -1 : a.who > b.who ? 1 : 0));
  return typists.length === 0 ? null : heardLine(page, typists);
}
