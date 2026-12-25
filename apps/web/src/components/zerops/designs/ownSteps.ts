/**
 * The person's own steps on a canvas, as ops on element ids (SAVES-OPS.md): which of them a file
 * shown here is put together from, and the page that makes, by the same fold every Mate makes
 * (`fileNow`), so the canvas and the Mate cannot differ. Pure.
 */
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { elementOrder, followNodes } from "@t3tools/shared/design/tree";
import {
  fileNow,
  type IdText,
  type LostOp,
  type Op,
  type OpStep,
} from "@t3tools/shared/design/ops";

/** A step's place in every Mate's order: its seat and its counter. */
export type StepStamp = Pick<OpStep, "seat" | "clock">;

export const stampKey = (stamp: StepStamp): string => `${stamp.seat}:${String(stamp.clock)}`;

/** The ops a step names as taken back. */
const undoneBy = (step: OpStep): ReadonlyArray<StepStamp> =>
  step.ops.flatMap((op) => (op.op === "undo" ? [op.of] : []));

/**
 * The steps a file shown here is put together from, over what the Mate shows: the person's steps
 * it has not taken yet, and the taken ones those take back or bring back (`kept`), so an undo of a
 * step the Mate holds has the step to take back. A step taken back with its undo, both untaken,
 * leaves nothing: the Mate's file never held it. One the file may hold already (`sent`) is folded
 * with its undo.
 */
export function stepsToFold(
  file: string,
  pending: ReadonlyArray<OpStep>,
  kept: ReadonlyMap<string, OpStep>,
  /** Steps sent to the Mate that what the file stands on may hold already (its word came first). */
  sent: ReadonlySet<string> = new Set(),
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
    const undos = mine.filter((undo) => undoneBy(undo).some((stamp) => stampKey(stamp) === key));
    // Taken back before the Mate's word of it: neither it nor what takes it back reaches the page.
    // An undo of a step the Mate holds, or whose word may have come already (`sent`), stays with all
    // it takes back: folding both gives the page as before it, whether the file holds it or not.
    const takesHeld = undos.some((undo) =>
      undoneBy(undo).some((stamp) => !unsent.has(stampKey(stamp)) || sent.has(stampKey(stamp))),
    );
    if (takesHeld) continue;
    gone.add(key);
    for (const undo of undos) gone.add(stampKey(undo));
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
): { readonly file: IdText | null; readonly lost: ReadonlyArray<LostOp> } {
  if (steps.length === 0) return { file: base, lost: [] };
  return fileNow(file, base, steps);
}

/** Whether a step only sets values: the elements and their ids stand as they were. */
export const setsValuesOnly = (ops: ReadonlyArray<Op>): boolean =>
  ops.every(
    (op) =>
      op.op === "style" ||
      op.op === "class" ||
      op.op === "attr" ||
      op.op === "head" ||
      // What stands outside the elements (the head, a style or comment in the body): no element moves.
      op.op === "outer" ||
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
    // What both say one after the other: what stood before the run is taken away, what it ends
    // on is written; a token of a press in between, which no Mate ever held, is neither.
    if (op.op === "style" && was.op === "style") {
      const drop = [...was.drop, ...op.drop.filter((token) => !was.add.includes(token))];
      const add = [...op.add, ...was.add.filter((token) => !op.drop.includes(token))];
      // A class in both: the run ends where it began, and leaves the file as it was. An inline
      // declaration in both is a value changed in place (its value is `to`), unless it is back.
      const back = (token: string) =>
        add.includes(token) &&
        drop.includes(token) &&
        (!token.startsWith("style:") || op.to === was.from);
      return {
        ...op,
        from: was.from,
        add: [...new Set(add.filter((token) => !back(token)))],
        drop: [...new Set(drop.filter((token) => !back(token)))],
      };
    }
    return { ...op, from: (was as { readonly from: unknown }).from } as Op;
  });
  const replaced = new Set(keys);
  return [...earlier.filter((op) => !replaced.has(keyOf(op)!)), ...merged];
}

/**
 * Elements of one text found in the next by their ids, never by likeness: what is selected stays
 * on the same element whatever moved around it. An element inside an instance keeps its place in
 * it (`n4/2`); one that is gone has no answer. Null where either text has no ids: follow by likeness.
 */
export function followByIds(
  was: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  now: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  nodes: ReadonlyArray<NodeId>,
): ReadonlyMap<NodeId, NodeId> | null {
  if (was.ids === undefined || now.ids === undefined) return null;
  // The same elements in the same order (a look changed): each stands where it stood.
  if (was.ids.length === now.ids.length && was.ids.every((id, at) => now.ids![at] === id))
    return new Map(
      nodes.flatMap((node) => (now.tree.nodes.has(node.split("/")[0]!) ? [[node, node]] : [])),
    );
  const [before, after] = [elementOrder(was.tree), elementOrder(now.tree)];
  if (before.length !== was.ids.length || after.length !== now.ids.length) return null;
  const followed = new Map<NodeId, NodeId>();
  for (const node of nodes) {
    const [own, ...inside] = node.split("/");
    const at = own === was.tree.body ? -1 : before.indexOf(own!);
    const there =
      own === was.tree.body
        ? now.tree.body
        : at < 0
          ? undefined
          : after[now.ids.indexOf(was.ids[at]!)];
    if (there !== undefined) followed.set(node, [there, ...inside].join("/"));
  }
  return followed;
}

/**
 * Elements of one text found in the next: by their ids, where both texts have them, so a hand, a
 * box or a choice stays on the very element whatever moved, went or came beside it; by likeness
 * only where a text has none.
 */
export const followAcross = (
  was: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  now: { readonly tree: ScreenTree; readonly ids: ReadonlyArray<string> | undefined },
  nodes: ReadonlyArray<NodeId>,
): ReadonlyMap<NodeId, NodeId> =>
  followByIds(was, now, nodes) ?? followNodes(was.tree, now.tree, nodes);
