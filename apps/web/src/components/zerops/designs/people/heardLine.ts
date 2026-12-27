/**
 * The line of an element others type in, as this canvas shows it: one laying of all of them, in
 * one place, so a frame is told one line's words once.
 */
import type { WordRun } from "@t3tools/shared/design/model";
import { layWords } from "@t3tools/shared/design/words";

import { laidSaid } from "~/zerops/designs/designRoom";

/**
 * One person's typing in an element: the words their field began from (null: not said, what it
 * holds stands whole), and what it holds now.
 */
export interface Typing {
  readonly laid: string | null;
  readonly typed: string;
  /**
   * The words their page held for the element since their field opened, oldest first, where its
   * saves changed them (`laid` the newest): a page that holds none of those saves yet takes the
   * change from the newest it holds, the first where none. Absent: `laid` alone.
   */
  readonly saved?: ReadonlyArray<string>;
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
    const laid = laidOn(line, typing);
    line =
      laid === null || laid === line
        ? typing.typed
        : textOf(layWords([laid], [typing.typed], [line]).runs);
  }
  return line;
}

/**
 * The words a typist's change is laid from on `line`: the newest of their page's words since their
 * field opened that the line holds, so words they saved that have not reached this page yet stand
 * as typed, never go missing (or stand twice) until they come.
 */
function laidOn(line: string, typing: Typing): string | null {
  const { laid, saved } = typing;
  if (laid === null || saved === undefined || saved.length === 0) return laid;
  const chain = [...saved, laid];
  for (let at = chain.length - 1; at > 0; at -= 1)
    if (held(line, { laid: chain[at - 1]!, typed: chain[at]! })) return chain[at]!;
  return chain[0]!;
}

/**
 * Whether the page holds what a typist's field did: the words it put in stand in it, wherever
 * others' words came beside them; a field that only took words out, laid on it, changes nothing.
 * A field whose first words are not said is held where the page reads as it.
 */
function held(page: string, typing: Typing): boolean {
  const laid = laidOn(page, typing);
  if (laid === null) return page === typing.typed;
  const [start, end] = laidSaid(laid, typing.typed);
  const put = typing.typed.slice(start, typing.typed.length - end).trim();
  return put === "" ? heardLine(page, [typing]) === page : page.includes(put);
}

/** A typist of the room in an element's line: who, and their typing. */
export interface Typist extends Typing {
  readonly who: string;
}

/**
 * What stands of the room's typing in an element's line on the page told now: who types there, and
 * who left it whose words still stand. Null words: nothing of what was heard stands, the page as
 * its Mate told it. `left`: those left whose words still stand, the rest let go of for good.
 */
export function lineNow(
  page: string,
  typing: ReadonlyArray<Typist>,
  left: ReadonlyArray<Typist>,
): { readonly words: string | null; readonly left: ReadonlyArray<Typist> } {
  // Left, and the page holds their words: nothing heard of them stands any more.
  const standing = left.filter(
    (one) => !held(page, one) && !typing.some((each) => each.who === one.who),
  );
  const typists = [...standing, ...typing].toSorted((a, b) =>
    a.who < b.who ? -1 : a.who > b.who ? 1 : 0,
  );
  return { words: typists.length === 0 ? null : heardLine(page, typists), left: standing };
}
