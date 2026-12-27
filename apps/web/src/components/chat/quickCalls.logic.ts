/**
 * Quick calls in a row, folded into one row of the run's log (the owner's
 * board, 2026-11-10: "sometimes it pumps out 10 rows in two seconds" — each of
 * ten reads landed as its own row, and the card's edge moved ten times). A
 * call that came and went inside a second says little by itself; two or more
 * of them one right after another are one row that names them — "Read
 * index.ts, deploys.ts +8" — and opens in place to list them.
 *
 * Read from the record alone, so a run reads the same while it goes on, once
 * it is over and after a reload: no row folds or unfolds by how it was
 * watched. Provider-neutral: a call is told by its step's kind and its times,
 * never by an adapter's tool names.
 */
import type { WorkStep } from "~/zerops/runSteps/steps";

/** A call that started and ended inside this long is quick. */
const QUICK_CALL_MS = 1000;

/** How many quick calls in a row fold into one row. */
const QUICK_CALLS_FOLD = 2;

/** A quick call starting within this long of the one before it ending is the same run of them. */
const QUICK_RUN_GAP_MS = 1000;

/**
 * Whether a step is a quick call: done inside a second, with nothing of its
 * own to keep in sight — an edit is what the run changed, a look shows its
 * pictures, a failure wears its mark, a job sent to the background runs on.
 */
function isQuickCall(step: WorkStep): boolean {
  if (step.state !== "done" || step.endedAt === null) return false;
  if (step.kind === "edit" || step.kind === "look") return false;
  if (step.noResult !== undefined || step.background !== undefined) return false;
  const took = Date.parse(step.endedAt) - Date.parse(step.startedAt);
  return Number.isFinite(took) && took >= 0 && took < QUICK_CALL_MS;
}

/**
 * Whether a quick call goes on the run `before` ends: it started within a
 * second of that one ending — where an engine says a call only as it returns,
 * the two returned within a second of each other. Two quick calls a minute
 * apart with nothing said between them are two rows.
 */
function joinsRun(before: WorkStep, step: WorkStep): boolean {
  if (before.endedAt === null) return false;
  const gap = Date.parse(step.startedAt) - Date.parse(before.endedAt);
  return Number.isFinite(gap) && gap < QUICK_RUN_GAP_MS;
}

/** Quick calls folded into one row, keyed by its first: a call joining it never re-keys it. */
interface QuickCalls<Line> {
  readonly key: string;
  readonly quick: ReadonlyArray<Line>;
}

/**
 * The lines with each run of quick calls folded: `stepOf` says which lines
 * are quick calls and `keyOf` names a line. A lone quick call stays its own
 * row; a call only ever joins the last run, at its end.
 */
export function foldQuickCalls<Line>(
  lines: ReadonlyArray<Line>,
  stepOf: (line: Line) => WorkStep | null,
  keyOf: (line: Line) => string,
): ReadonlyArray<Line | QuickCalls<Line>> {
  const folded: Array<Line | QuickCalls<Line>> = [];
  let run: Line[] = [];
  let last: WorkStep | null = null;
  const close = () => {
    if (run.length >= QUICK_CALLS_FOLD) folded.push({ key: keyOf(run[0]!), quick: run });
    else folded.push(...run);
    run = [];
    last = null;
  };
  for (const line of lines) {
    const step = stepOf(line);
    if (step === null || !isQuickCall(step)) {
      close();
      folded.push(line);
      continue;
    }
    if (last !== null && !joinsRun(last, step)) close();
    run.push(line);
    last = step;
  }
  close();
  return folded;
}

/** How many names of a kind a row says before it counts: the words stand still as the count ticks. */
const QUICK_NAMES = 2;

/** A part of a folded row's line: what it did, to what, and how many more. */
export interface QuickPart {
  readonly verb: string;
  readonly names: ReadonlyArray<string>;
  readonly more: number;
  /** The names are the code's own (a file, a pattern, an address): set in mono. */
  readonly code: boolean;
}

/**
 * A command by its program and the first word it was given that says what: "npm test",
 * "npm run lint", "ls src/routes" — past its flags, its numbers and its quoted patterns.
 */
function commandName(code: string): string {
  const [first = code, ...rest] = code.split(/\s+/u);
  const program = first.replace(/^.*\//u, "");
  const chained = rest.findIndex((word) => /^(?:\||\|\||&&|;)$/u.test(word));
  const given = (chained === -1 ? rest : rest.slice(0, chained)).filter(
    (word) => /^[\w./@][\w./@:-]*$/u.test(word) && !/^\d+$/u.test(word),
  );
  return [program, ...given.slice(0, given[0] === "run" ? 2 : 1)].join(" ");
}

/**
 * A folded row's line, a part for each kind of call it holds, in the order the first of each came
 * (the board, 2026-12-27: "Ran 4 steps" named nothing): "Read index.ts, deploys.ts +1 · searched
 * uptime · ran npm test". A call that says itself in words of its own stands by those.
 */
export function quickCallsWords(steps: ReadonlyArray<WorkStep>): ReadonlyArray<QuickPart> {
  const parts = new Map<string, { verb: string; names: string[]; code: boolean }>();
  for (const step of steps) {
    // A command by its program, never by its description.
    const { verb, names, code } =
      step.kind === "command" && step.code !== null
        ? { verb: "Ran", names: [commandName(step.code)], code: true }
        : step.phrase !== null && step.phrase.targets.length > 0
          ? { verb: step.phrase.verb, names: step.phrase.targets, code: step.phrase.code }
          : { verb: "", names: [step.words ?? "A step"], code: false };
    const part = parts.get(verb) ?? { verb, names: [], code };
    for (const name of names) if (!part.names.includes(name)) part.names.push(name);
    parts.set(verb, part);
  }
  return [...parts.values()].map(({ verb, names, code }, index) => ({
    // One sentence: only its first word is raised.
    verb: index === 0 ? verb : verb.charAt(0).toLowerCase() + verb.slice(1),
    names: names.slice(0, QUICK_NAMES),
    more: Math.max(0, names.length - QUICK_NAMES),
    code,
  }));
}

/** How long a folded row's calls took, first start to last end, in milliseconds; null where unknown. */
export function quickCallsSpanMs(steps: ReadonlyArray<WorkStep>): number | null {
  const starts = steps.map((step) => Date.parse(step.startedAt)).filter(Number.isFinite);
  const ends = steps
    .map((step) => (step.endedAt === null ? Number.NaN : Date.parse(step.endedAt)))
    .filter(Number.isFinite);
  if (starts.length === 0 || ends.length === 0) return null;
  const span = Math.max(...ends) - Math.min(...starts);
  return span >= 0 ? span : null;
}
