/**
 * A step of a design's file, and the three things done with one wherever it is: carried onto the
 * file as it stands (a save, a colleague's page), taken back (undo), and whether it stands on
 * something another made that is not saved yet. One function each, the canvas's undo and the
 * Mate's save alike, so the two never differ.
 *
 * A step is one write as it was made: the text it was made on and the text it left (null: no
 * file). What it changed is what the page merge (`joinFile`) finds between those two, thing by
 * thing and value by value. Pure.
 */
import { designFileKind } from "./format.ts";
import { joinFile, type DesignMet } from "./join.ts";
import type { NodeId, ScreenTree } from "./model.ts";
import { followNodes, readScreen } from "./tree.ts";

export interface FileStep {
  readonly before: string | null;
  readonly after: string | null;
}

/** Whether the page merge reads this kind of file; any other is taken whole. */
export const joinsByThing = (file: string): boolean => {
  const kind = designFileKind(file);
  return kind === "screen" || kind === "part" || kind === "manifest" || kind === "theme";
};

/** The whole file gone from under a step. */
const gone = (file: string): DesignMet => ({ file, of: "all", label: "", removal: true });

/**
 * One step carried onto a file as it stands. Where both changed one value, the later stands: the
 * step's unless `newer` says the file's is. A deletion stands against any change, whichever came
 * first: where somebody took away what the step changed, that stays away and the step's thing is
 * `lost`; what the step took away goes, whatever was changed on it. `made`: the step made a file
 * where somebody else made one by that name meanwhile.
 */
export function carryStep(
  file: string,
  step: FileStep,
  now: string | null,
  newer: "step" | "file" = "step",
): {
  readonly text: string | null;
  readonly lost: ReadonlyArray<DesignMet>;
  readonly made?: true;
} {
  const { before, after } = step;
  if (now === after) return { text: now, lost: [] };
  if (now === before) return { text: after, lost: [] };
  if (before === null) return { text: now, lost: [], made: true };
  if (after === null) return { text: null, lost: [] };
  if (now === null) return { text: null, lost: [gone(file)] };
  if (!joinsByThing(file)) return { text: newer === "step" ? after : now, lost: [] };
  // The later text second, its value standing; what the second took away goes all the same.
  const put =
    newer === "step"
      ? joinFile(file, before, now, after, "stand")
      : joinFile(file, before, after, now, "stand");
  if (put === null) return { text: now, lost: [gone(file)] };
  const removed = put.met.filter(({ removal }) => removal);
  if (removed.length === 0) return { text: put.text, lost: [] };
  // The first took away what the second changed. Their deletion stays, and the step's thing is
  // lost; the step's own deletion goes on.
  if (newer === "step") {
    const kept = joinFile(file, before, after, now, "stand");
    return { text: kept?.text ?? now, lost: removed };
  }
  return { text: joinFile(file, before, now, after, "stand")?.text ?? now, lost: [] };
}

/**
 * Undo: a new step, made now, that sets back only the values `step` set, on the file as it
 * stands. What somebody set later stays; what somebody took away meanwhile stays away and is in
 * `gone`, to be told once. A whole thing comes back only where `step` took it away. `refused`:
 * it cannot be taken back at all (a page it made that somebody drew on since, a file another
 * made where it deleted one), and nothing changes.
 */
export function undoStep(
  file: string,
  step: FileStep,
  now: string | null,
):
  | { readonly text: string | null; readonly gone: ReadonlyArray<DesignMet> }
  | { readonly refused: ReadonlyArray<DesignMet> } {
  const { before, after } = step;
  if (now === after) return { text: before, gone: [] };
  if (before === null || after === null) return { refused: [gone(file)] };
  if (now === null) return { text: null, gone: [gone(file)] };
  if (!joinsByThing(file)) return { refused: [gone(file)] };
  const back = joinFile(file, after, before, now, "stand");
  if (back === null) return { refused: [gone(file)] };
  // Kept apart from what somebody took away, the undo differs from one that would bring it back.
  const whole = joinFile(file, after, before, now);
  const away: ReadonlyArray<DesignMet> =
    whole !== null && whole.text !== back.text ? [{ ...gone(file), of: "words" }] : [];
  // Everything it set was set again since, or taken away: nothing changes, and that is said.
  if (back.text === now && away.length === 0)
    return { refused: [{ file, of: "words", label: "" }] };
  return { text: back.text, gone: away };
}

const plain = (text: string) => text.replace(/\s+/gu, " ").trim();
const sourceOf = (text: string, tree: ScreenTree, node: NodeId) => {
  const found = tree.nodes.get(node);
  return found === undefined ? "" : plain(text.slice(found.range[0], found.range[1]));
};

/** Each element of `before` followed into `after`, by their texts; `added`: those new in `after`. */
function followed(before: string | null, after: string | null) {
  const changed = new Map<string, string>();
  if (after === null) return { changed, added: new Set<string>() };
  const made = readScreen(after);
  if (before === null)
    return {
      changed,
      added: new Set([...made.nodes.keys()].map((id) => sourceOf(after, made, id))),
    };
  const was = readScreen(before);
  const to = followNodes(was, made, [...was.nodes.keys()]);
  for (const [from, into] of to)
    changed.set(sourceOf(before, was, from), sourceOf(after, made, into));
  const kept = new Set(to.values());
  return {
    changed,
    added: new Set(
      [...made.nodes.keys()].flatMap((id) =>
        kept.has(id) || id === made.body ? [] : [sourceOf(after, made, id)],
      ),
    ),
  };
}

/**
 * Whether `mine` stands on something another made with `theirs`, steps of theirs not saved yet,
 * each by itself in their order: it changes, deletes or writes in an element one of them added
 * (as the later ones left it, or inside one), puts one of those back, or works in a file one of
 * them made. Such a step goes with the project only once the project holds theirs.
 */
export function standsOn(file: string, mine: FileStep, theirs: ReadonlyArray<FileStep>): boolean {
  if (theirs.some(({ before, after }) => before === null && after !== null)) return true;
  const kind = designFileKind(file);
  if ((kind !== "screen" && kind !== "part") || mine.before === null) return false;
  // Their additions, followed through their later steps as each left them.
  const made = new Set<string>();
  for (const step of theirs) {
    const { changed, added } = followed(step.before, step.after);
    for (const [was, now] of changed) if (made.has(was)) made.add(now);
    for (const one of added) made.add(one);
  }
  if (made.size === 0) return false;
  const was = readScreen(mine.before);
  const { changed, added } = followed(mine.before, mine.after);
  const theirsHere = (id: NodeId) => {
    for (let at: NodeId | null = id; at !== null; at = was.nodes.get(at)?.parent ?? null)
      if (made.has(sourceOf(mine.before!, was, at))) return true;
    return false;
  };
  for (const id of was.nodes.keys()) {
    if (id === was.body) continue;
    const text = sourceOf(mine.before, was, id);
    if (changed.get(text) !== text && theirsHere(id)) return true;
  }
  // Put back by this step: an undo of their element's deletion.
  return [...added].some((one) => made.has(one));
}
