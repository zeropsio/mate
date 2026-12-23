/**
 * The same words drawn twice for effect are one text: a misregistered print (`Riso`'s pink words
 * and their blue copy laid over them, `aria-hidden`), a drawing's word and its offset shadow
 * (`<text>` beside `<text>` a few units off). Writing in one writes in all of them, each in its
 * own look; the copy a reader never hears is never the one written in.
 */
import type {
  NodeId,
  ScreenEdit,
  ScreenNode,
  ScreenTree,
  WordRun,
} from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";

/** How far apart a drawing's two `<text>`s may stand and still be one word printed twice. */
const OFFSET_MOST = 8;

const wordsOf = (text: string, tree: ScreenTree, id: NodeId) =>
  nodeSource(text, tree, id)
    .replace(/<br\b[^>]*>/giu, "\n")
    .replace(/<[^>]*>/gu, "")
    .replace(/\s+/gu, " ")
    .trim();

const hidden = (node: ScreenNode) => node.attributes.get("aria-hidden") === "true";

const offsetOf = (node: ScreenNode) => [
  Number.parseFloat(node.attributes.get("x") ?? ""),
  Number.parseFloat(node.attributes.get("y") ?? ""),
];

/** Whether two siblings with the same words are one word drawn twice. */
const drawnTwice = (a: ScreenNode, b: ScreenNode) => {
  if (hidden(a) !== hidden(b)) return true;
  if (a.tag !== "text" || b.tag !== "text") return false;
  const [ax, ay] = offsetOf(a);
  const [bx, by] = offsetOf(b);
  return (
    [ax, ay, bx, by].every(Number.isFinite) &&
    Math.abs(ax! - bx!) <= OFFSET_MOST &&
    Math.abs(ay! - by!) <= OFFSET_MOST
  );
};

/**
 * The text a press on `id` writes in, and the copies that follow it: `id` itself and none when it
 * is drawn once. The one written in is the one a reader hears (not `aria-hidden`), else the first.
 */
export function twinsOf(
  text: string,
  tree: ScreenTree,
  id: NodeId,
): { readonly node: NodeId; readonly twins: ReadonlyArray<NodeId> } {
  // A headline that holds its words twice (its inks in a wrapper, `h1 > span > span + span`)
  // is written in the copies inside it.
  const inside = copiesInside(text, tree, id);
  if (inside !== null) return inside;
  return twinsAmong(text, tree, id);
}

/** The copies an element holds as all it says, through wrappers of one element each; null for none. */
function copiesInside(
  text: string,
  tree: ScreenTree,
  id: NodeId,
): { readonly node: NodeId; readonly twins: ReadonlyArray<NodeId> } | null {
  const words = wordsOf(text, tree, id);
  if (words === "") return null;
  for (let at = tree.nodes.get(id); at !== undefined;) {
    const children = at.children.flatMap((child) => tree.nodes.get(child) ?? []);
    if (children.length === 1) {
      at = children[0];
      continue;
    }
    const first = children[0];
    if (first === undefined) return null;
    const found = twinsAmong(text, tree, first.id);
    // Every element it holds is one copy, and the copies are all it says.
    if (
      found.twins.length === children.length - 1 &&
      wordsOf(text, tree, found.node) === words.slice(0, wordsOf(text, tree, found.node).length) &&
      children.every((child) => child.id === found.node || found.twins.includes(child.id))
    )
      return found;
    return null;
  }
  return null;
}

function twinsAmong(
  text: string,
  tree: ScreenTree,
  id: NodeId,
): { readonly node: NodeId; readonly twins: ReadonlyArray<NodeId> } {
  const node = tree.nodes.get(id);
  const parent = node?.parent == null ? undefined : tree.nodes.get(node.parent);
  if (node === undefined || parent === undefined) return { node: id, twins: [] };
  const words = wordsOf(text, tree, id);
  if (words === "") return { node: id, twins: [] };
  const same = parent.children.flatMap((child) => {
    const other = tree.nodes.get(child);
    return other !== undefined &&
      child !== id &&
      other.tag === node.tag &&
      drawnTwice(node, other) &&
      wordsOf(text, tree, child) === words
      ? [other]
      : [];
  });
  if (same.length === 0) return { node: id, twins: [] };
  const all = [node, ...same].toSorted(
    (a, b) => parent.children.indexOf(a.id) - parent.children.indexOf(b.id),
  );
  const written = all.find((each) => !hidden(each)) ?? all[0]!;
  return {
    node: written.id,
    twins: all.filter((each) => each !== written).map((each) => each.id),
  };
}

const inReadingOrder = (tree: ScreenTree, id: NodeId): NodeId[] => {
  const out: NodeId[] = [];
  const visit = (at: NodeId) => {
    for (const child of tree.nodes.get(at)?.children ?? []) {
      out.push(child);
      visit(child);
    }
  };
  visit(id);
  return out;
};

/**
 * The words written in `from`, as its twin `to` takes them: each element of `from` among the
 * words stands for the element of `to` at the same place in reading order; one `to` has not is
 * its words alone (a line break stays one).
 */
export function twinRuns(
  tree: ScreenTree,
  from: NodeId,
  to: NodeId,
  runs: ReadonlyArray<WordRun>,
): ReadonlyArray<WordRun> {
  const mine = inReadingOrder(tree, from);
  const theirs = inReadingOrder(tree, to);
  const named = new Map(mine.map((node, index) => [node, theirs[index]]));
  const map = (each: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
    each.flatMap((run): ReadonlyArray<WordRun> => {
      if (typeof run === "string" || "break" in run) return [run];
      const node = named.get(run.node);
      if (node !== undefined && tree.nodes.get(node)?.tag === tree.nodes.get(run.node)?.tag)
        return [{ ...run, node, runs: map(run.runs) }];
      if (tree.nodes.get(run.node)?.tag === "br") return [{ break: true }];
      return map(run.runs);
    });
  return map(runs);
}

/** An element's place in its file: elements are named in reading order (`n12`). */
const placeOf = (node: NodeId) => Number(/^n(\d+)$/u.exec(node)?.[1] ?? Number.NaN);

/**
 * A person's edits with the words written in a text drawn twice written in its copies too: each
 * copy's words edit beside the one written, all of them from the last in the file to the first,
 * so no edit renames an element another still names. An edit of anything else stands as it is.
 */
export function withTwinWords(
  text: string,
  tree: ScreenTree | null,
  edits: ReadonlyArray<ScreenEdit>,
): ReadonlyArray<ScreenEdit> {
  if (tree === null || !edits.some((edit) => edit.kind === "words")) return edits;
  return edits.flatMap((edit): ReadonlyArray<ScreenEdit> => {
    if (edit.kind !== "words") return [edit];
    const found = twinsOf(text, tree, edit.node);
    if (found.node !== edit.node || found.twins.length === 0) return [edit];
    const all: ScreenEdit[] = [
      edit,
      ...found.twins.map((twin): ScreenEdit => ({
        kind: "words",
        node: twin,
        runs: twinRuns(tree, edit.node, twin, edit.runs),
      })),
    ];
    if (all.some((each) => each.kind === "words" && !Number.isFinite(placeOf(each.node))))
      return [edit];
    return all.toSorted(
      (a, b) =>
        placeOf((b as { readonly node: NodeId }).node) -
        placeOf((a as { readonly node: NodeId }).node),
    );
  });
}
