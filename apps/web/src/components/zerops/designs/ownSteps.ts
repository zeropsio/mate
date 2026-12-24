/**
 * The person's own steps on a canvas, as ops on element ids (SAVES-OPS.md): which of them a file
 * shown here is put together from, and the page that makes, by the same fold every Mate makes
 * (`fileNow`), so the canvas and the Mate cannot differ. Pure.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import {
  applyOps,
  diffOps,
  fileNow,
  idsOf,
  type Id,
  type IdMap,
  type IdText,
  type Op,
  type OpStep,
} from "@t3tools/shared/design/ops";
import { readTokens } from "@t3tools/shared/design/tokens";

/** A step's place in every Mate's order: its seat and its counter. */
export interface Stamp {
  readonly seat: string;
  readonly clock: number;
}

export const stampKey = (stamp: Stamp): string => `${stamp.seat}:${String(stamp.clock)}`;

/** Whether a file's elements are named by ids: a page's and a component's. */
export const hasIds = (file: string): boolean => {
  const kind = designFileKind(file);
  return kind === "screen" || kind === "part";
};

const NO_IDS: IdMap = new Map();

/**
 * The ids of a file as the Mate shows it: those it names (`DesignFile.ids`); from a Mate that
 * names none, those of the text it held before carried by likeness, else the revision's own.
 */
export function idsOfFile(
  file: string,
  told: { readonly text: string; readonly revision: string; readonly ids?: ReadonlyArray<Id> },
  held: IdText | undefined,
): IdMap {
  if (!hasIds(file)) return NO_IDS;
  if (told.ids !== undefined) return new Map(told.ids.map((id, at) => [at, id] as const));
  if (held === undefined) return idsOf(told.text, told.revision);
  if (held.text === told.text) return held.ids;
  return applyOps(
    file,
    held.text,
    held.ids,
    diffOps(held, told.text, { seat: `here~${told.revision}`, clock: 0 }),
  ).ids;
}

/** The ops a step names as taken back. */
const undoneBy = (step: OpStep): ReadonlyArray<Stamp> =>
  step.ops.flatMap((op) => (op.op === "undo" ? [op.of] : []));

/**
 * The steps a file shown here is put together from, over what the Mate shows: the person's steps
 * it has not taken yet, and the taken ones those take back or bring back (`kept`), so an undo of a
 * step the Mate holds has the step to take back. A step taken back with its undo, both untaken,
 * leaves nothing: the Mate's file never held it.
 */
export function stepsToFold(
  file: string,
  pending: ReadonlyArray<OpStep>,
  kept: ReadonlyMap<string, OpStep>,
): ReadonlyArray<OpStep> {
  const mine = pending.filter((step) => step.file === file);
  if (mine.length === 0) return mine;
  const unsent = new Set(mine.map(stampKey));
  const reached = new Map<string, OpStep>();
  const reach = (step: OpStep) => {
    for (const stamp of undoneBy(step)) {
      const key = stampKey(stamp);
      if (unsent.has(key) || reached.has(key)) continue;
      const one = kept.get(key);
      if (one === undefined || one.file !== file) continue;
      reached.set(key, one);
      reach(one);
    }
  };
  for (const step of mine) reach(step);
  // Untaken undos of untaken steps, newest first: a pair that cancels goes whole.
  const steps = [...reached.values(), ...mine];
  const cancelled = new Set<string>();
  for (const step of steps.toSorted((a, b) => b.clock - a.clock)) {
    if (cancelled.has(stampKey(step))) continue;
    for (const stamp of undoneBy(step)) cancelled.add(stampKey(stamp));
  }
  const gone = new Set<string>();
  for (const step of mine) {
    const key = stampKey(step);
    if (!cancelled.has(key)) continue;
    // Taken back before the Mate had it: neither it nor what takes it back reaches the page.
    gone.add(key);
    for (const undo of mine)
      if (undoneBy(undo).some((stamp) => stampKey(stamp) === key)) gone.add(stampKey(undo));
  }
  return steps
    .filter((step) => !gone.has(stampKey(step)))
    .toSorted((a, b) => a.clock - b.clock || (a.seat < b.seat ? -1 : 1));
}

/** A file as shown here: the Mate's (null: none) with `steps` put on it by every Mate's rules. */
export function foldFile(
  file: string,
  base: IdText | null,
  steps: ReadonlyArray<OpStep>,
  theme: string | null,
): { readonly file: IdText | null; readonly lost: ReadonlyArray<Op> } {
  if (steps.length === 0) return { file: base, lost: [] };
  return fileNow(file, base, steps, { theme });
}

/** Whether a step only sets values: the elements and their ids stand as they were. */
export const setsValuesOnly = (ops: ReadonlyArray<Op>): boolean =>
  ops.every(
    (op) =>
      op.op === "style" ||
      op.op === "class" ||
      op.op === "attr" ||
      op.op === "head" ||
      op.op === "token" ||
      op.op === "entry",
  );

/**
 * One run of the same act on the same things (an arrow held, a value scrubbed, words typed) as
 * one step while it is not sent: the later op on a value takes the place of the earlier, which
 * keeps what stood before it (`from`).
 */
export function runOn(
  earlier: ReadonlyArray<Op>,
  later: ReadonlyArray<Op>,
): ReadonlyArray<Op> | null {
  const keyOf = (op: Op) =>
    op.op === "style"
      ? `${op.id}|style|${op.prop}|${op.when?.prop ?? ""}=${op.when?.value ?? ""}`
      : op.op === "text" || op.op === "runs"
        ? `${op.id}|words`
        : null;
  const keys = later.map(keyOf);
  if (keys.some((key) => key === null)) return null;
  const firstOf = new Map<string, Op>();
  for (const op of earlier) {
    const key = keyOf(op);
    if (key === null) return null;
    if (!firstOf.has(key)) firstOf.set(key, op);
  }
  const merged = later.map((op, at) => {
    const was = firstOf.get(keys[at]!);
    if (was === undefined) return op;
    return { ...op, from: (was as { readonly from: unknown }).from } as Op;
  });
  const replaced = new Set(keys);
  return [...earlier.filter((op) => !replaced.has(keyOf(op)!)), ...merged];
}

// ── What a change that is no screen edit did, as ops ───────────────────────────────────────────

/** A theme's tokens by their id, `t:--name` for the base value and `t:--name@dark` for a theme's. */
const tokensOf = (text: string): ReadonlyMap<string, string> => {
  const found = new Map<string, string>();
  for (const token of readTokens(text).tokens) {
    if (token.value !== "") found.set(`t:${token.name}`, token.value);
    for (const [theme, value] of Object.entries(token.themes))
      found.set(`t:${token.name}@${theme}`, value);
  }
  return found;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const readJson = (text: string): Record<string, unknown> | null => {
  try {
    const json: unknown = JSON.parse(text === "" ? "{}" : text);
    return isObject(json) ? json : null;
  } catch {
    return null;
  }
};
const pathPart = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1");
/** `design.json`'s entries by their path: a key, and an object's keys one deeper. */
const entriesOf = (json: Record<string, unknown>): ReadonlyMap<string, unknown> =>
  new Map(
    Object.entries(json).flatMap(([key, value]) =>
      isObject(value)
        ? Object.entries(value).map(
            ([inner, one]) => [`/${pathPart(key)}/${pathPart(inner)}`, one] as const,
          )
        : [[`/${pathPart(key)}`, value] as const],
    ),
  );

/**
 * What a change of `file` did, as ops: `before` the file as shown with its ids (null: none),
 * `after` what the change left (null: it took the file away). New elements take the step's ids.
 */
export function changeOps(
  file: string,
  before: IdText | null,
  after: string | null,
  stamp: Stamp,
): ReadonlyArray<Op> {
  if (before === null) return after === null ? [] : [{ op: "make", file, text: after }];
  if (after === null) return [{ op: "drop", file, was: before.text }];
  if (before.text === after) return [];
  if (hasIds(file)) return diffOps(before, after, stamp);
  const kind = designFileKind(file);
  if (kind === "theme") {
    const [was, now] = [tokensOf(before.text), tokensOf(after)];
    return [...new Set([...was.keys(), ...now.keys()])].flatMap((id): ReadonlyArray<Op> => {
      const [from, to] = [was.get(id) ?? null, now.get(id) ?? null];
      return from === to ? [] : [{ op: "token", id, to, from }];
    });
  }
  if (kind === "manifest") {
    const [a, b] = [readJson(before.text), readJson(after)];
    if (a === null || b === null) return [{ op: "whole", file, to: after, from: before.text }];
    const [was, now] = [entriesOf(a), entriesOf(b)];
    return [...new Set([...was.keys(), ...now.keys()])].flatMap((id): ReadonlyArray<Op> => {
      const [from, to] = [was.get(id) ?? null, now.get(id) ?? null];
      return JSON.stringify(from) === JSON.stringify(to) ? [] : [{ op: "entry", id, to, from }];
    });
  }
  return [{ op: "whole", file, to: after, from: before.text }];
}
