/**
 * How what a call printed is drawn once its row is opened. In the log nothing scrolls inside a
 * row, so a long print stands as its start and its end, where a command says what it did and how
 * it went, with a press between them onto the rest.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import type { CallPrinted } from "@t3tools/contracts";

/**
 * What stands of a long print, in rows: its start and its end, as many as a phone's log shows at
 * once with the row they belong to and its code. One a few rows longer stands whole: a press onto
 * six lines is more to read than the lines.
 */
const START_ROWS = 3;
const END_ROWS = 8;
const WHOLE_ROWS = 22;

const linesOf = (text: string) => text.split("\n");

/** As many of the lines as `rows` hold, the first of them cut where it alone runs past; none blank at the cut. */
function taken(
  lines: ReadonlyArray<string>,
  rows: number,
  rowsOf: (line: string) => number,
  cut: (line: string) => string,
) {
  const kept: string[] = [];
  let left = rows;
  for (const line of lines) {
    if (rowsOf(line) > left) {
      if (kept.length === 0) kept.push(cut(line));
      break;
    }
    kept.push(line);
    left -= rowsOf(line);
  }
  while (kept.length > 1 && kept.at(-1)!.trim() === "") kept.pop();
  return kept;
}

export interface FoldedPrint {
  readonly start: string;
  /** The lines between, as its press says them. */
  readonly between: string;
  /** None of data: its end is its closing brackets. */
  readonly end: string;
}

/** A print as it reads: one line of JSON a field a line, and whether it is JSON at all. */
interface ReadablePrint {
  readonly printed: CallPrinted;
  readonly data: boolean;
}

/** A print too long to stand whole in rows of `rowChars` characters, folded; null for one that stands whole. */
export function foldedPrint(
  { printed: { text, end }, data }: ReadablePrint,
  rowChars: number,
): FoldedPrint | null {
  const rowsOf = (line: string) => Math.max(1, Math.ceil(line.length / rowChars));
  const first = linesOf(text);
  const last = end === undefined ? first : linesOf(end.text);
  const all = end === undefined ? first : [...first, ...last];
  if (all.reduce((rows, line) => rows + rowsOf(line), 0) <= WHOLE_ROWS) return null;
  const startRows = data ? START_ROWS + END_ROWS : START_ROWS;
  const start = taken(first, startRows, rowsOf, (line) => line.slice(0, startRows * rowChars));
  const close = data
    ? []
    : taken(last.toReversed(), END_ROWS, rowsOf, (line) =>
        line.slice(-END_ROWS * rowChars),
      ).toReversed();
  const between = all.length - start.length - close.length;
  const more = between > 0 ? `Show ${moreLines(between)}` : "Show all of it";
  return {
    start: start.join("\n"),
    between: end === undefined ? more : `${more} · ${notKept(end.skippedLines)}`,
    end: close.join("\n"),
  };
}

const counted = (count: number) => count.toLocaleString("en");

/** Lines there are past the ones shown. */
export function moreLines(count: number): string {
  return `${counted(count)} more ${oneOrMany(count, "line", "lines")}`;
}

const notKept = (lines: number) => `${counted(lines)} not kept`;

/** The lines the Mate didn't keep, where they were. */
export function skippedWords(lines: number): string {
  return `${counted(lines)} ${oneOrMany(lines, "line", "lines")} not kept`;
}

/** What Copy copies: all that is held, and where lines are not kept, that they are not. */
export function printedWhole({ text, end }: CallPrinted): string {
  return end === undefined ? text : `${text}\n[${skippedWords(end.skippedLines)}]\n${end.text}`;
}

/** A print as a person reads it: JSON that came as one line stands a field a line. */
export function readablePrint(printed: CallPrinted): ReadablePrint {
  if (printed.end !== undefined || !/^[[{][\s\S]*[\]}]$/u.test(printed.text))
    return { printed, data: false };
  try {
    const data: unknown = JSON.parse(printed.text);
    return {
      printed: printed.text.includes("\n") ? printed : { text: JSON.stringify(data, null, 2) },
      data: true,
    };
  } catch {
    return { printed, data: false };
  }
}
