/**
 * One write, one line: what a person is told of a write that took something of hers is said once,
 * whoever knows it first, the Mate (a clash naming the step that took it) or this canvas (the
 * change that brought that step, from the order it stood at to the one it stands at now). The
 * other adds only what it alone has: its way back, or a further thing of the same write.
 *
 * Steps are ordered by one counter across every seat (`DesignOrder.clock`): a change brought the
 * steps whose counter is above the order the canvas stood at before it, up to the one after.
 *
 * A line of something taken stays on screen until its way back is with it, at most
 * `TOLD_STANDS_MS`; one with its way back stays until she answers it.
 */

/** How long a line of something taken stands without its way back. */
export const TOLD_STANDS_MS = 20_000;

/** A step as the Mate names it. */
export interface ToldStep {
  readonly seat: string;
  readonly clock: number;
}

/** The counters of the steps a change brought this canvas: above `from`, up to `to`. */
export interface ToldRange {
  readonly from: number;
  readonly to: number;
}

/** A line said to this person: the write it is of, the things it names, its way back. */
export interface ToldLine {
  readonly file: string;
  /** The steps the Mate named of it, `seat:clock`. */
  readonly steps: ReadonlyArray<string>;
  /** The change this canvas saw bring it. */
  readonly range: ToldRange | null;
  /** What it named: the things' ids, or a label where one has none. */
  readonly things: ReadonlyArray<string>;
  /** It carries "Bring it back". */
  readonly press: boolean;
  /** When it was said, in ms. */
  readonly at: number;
  /** It left the screen before its time: she closed it, or another line took its place. */
  readonly away: boolean;
}

/** What one teller knows of a write. */
export interface Heard {
  readonly file: string;
  readonly step?: ToldStep;
  readonly range?: ToldRange;
  readonly things: ReadonlyArray<string>;
  /** This teller holds the way back to what it names. */
  readonly press: boolean;
  /** When it is heard, in ms. */
  readonly at: number;
}

/**
 * What to say of it: a new line of these things; the same line, still on screen, saying these
 * (all of the write's, more than before); the same line given its press; nothing.
 */
export type Say =
  | { readonly kind: "line"; readonly things: ReadonlyArray<string> }
  | { readonly kind: "more"; readonly line: ToldLine; readonly things: ReadonlyArray<string> }
  | { readonly kind: "press"; readonly line: ToldLine }
  | { readonly kind: "nothing"; readonly line: ToldLine };

const stepKey = (step: ToldStep) => `${step.seat}:${String(step.clock)}`;
const clockOf = (key: string) => Number(key.slice(key.lastIndexOf(":") + 1));
const holds = (range: ToldRange, clock: number) => clock > range.from && clock <= range.to;

/** Whether a line is of the write a teller knows. */
const sameWrite = (line: ToldLine, heard: Heard) => {
  if (line.file !== heard.file) return false;
  const { step, range } = heard;
  if (step !== undefined)
    return (
      line.steps.includes(stepKey(step)) || (line.range !== null && holds(line.range, step.clock))
    );
  if (range !== undefined)
    return (
      line.steps.some((key) => holds(range, clockOf(key))) ||
      (line.range !== null && line.range.from === range.from && line.range.to === range.to)
    );
  return false;
};

/** Whether a line is still on screen when `at` comes. */
const standing = (line: ToldLine, at: number) =>
  !line.away && (line.press || at - line.at < TOLD_STANDS_MS);

/**
 * What a teller says of a write, by what this person was told already (`told`, newest last). A
 * teller that names neither step nor change is said alone, as it always was.
 */
export function sayOnce(told: ReadonlyArray<ToldLine>, heard: Heard): Say {
  const line = told.findLast((one) => sameWrite(one, heard));
  if (line === undefined) return { kind: "line", things: heard.things };
  const fresh = heard.things.filter((thing) => !line.things.includes(thing));
  if (fresh.length > 0)
    return standing(line, heard.at)
      ? { kind: "more", line, things: [...line.things, ...fresh] }
      : { kind: "line", things: fresh };
  return heard.press && !line.press && standing(line, heard.at)
    ? { kind: "press", line }
    : { kind: "nothing", line };
}

/** How many lines are remembered: the newest. */
const TOLD_KEPT = 64;

/** What this person was told, after `heard` was said as `say`. */
export function toldLinesAfter(
  told: ReadonlyArray<ToldLine>,
  heard: Heard,
  say: Say,
  pressed: boolean,
): ReadonlyArray<ToldLine> {
  const knows = (line: ToldLine): ToldLine => ({
    ...line,
    steps:
      heard.step === undefined || line.steps.includes(stepKey(heard.step))
        ? line.steps
        : [...line.steps, stepKey(heard.step)],
    range: line.range ?? heard.range ?? null,
  });
  if (say.kind === "line")
    return [
      ...told,
      {
        file: heard.file,
        steps: heard.step === undefined ? [] : [stepKey(heard.step)],
        range: heard.range ?? null,
        things: say.things,
        press: pressed,
        at: heard.at,
        away: false,
      },
    ].slice(-TOLD_KEPT);
  return told.map((one) =>
    one !== say.line
      ? one
      : {
          ...knows(one),
          things: say.kind === "more" ? say.things : one.things,
          press: one.press || pressed,
          // Said again with more, it stands anew.
          ...(say.kind === "more" ? { at: heard.at } : {}),
        },
  );
}

/** What was told once the line on screen went: its plain lines gone, a press standing. */
export const noticeGone = (told: ReadonlyArray<ToldLine>) =>
  told.map((one) => (one.away || one.press ? one : { ...one, away: true }));
