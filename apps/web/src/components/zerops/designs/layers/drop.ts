/**
 * Where rows dragged in the layers list land: the gap between two rows, at the depth the pointer
 * stands at, or into the row under it. Pure; the panel draws the answer and the canvas shows the
 * same place (`CanvasDrag.drop`).
 *
 * The list leaves wrappers out (`naming.ts`), so a gap between two rows is not always a gap
 * between two siblings of the file. A row dropped beside another goes beside the outermost box
 * that only stands around it; a row dropped into another goes into the inner box that holds what
 * the list shows under it.
 */
import type { NodeId, ScreenNode, ScreenTree } from "@t3tools/shared/design/model";

import type { LayerRow, RowIdentity } from "./outline";

/** The indent of one level, in pixels: the pointer's x picks a depth by it. */
export const INDENT = 12;

export interface LayerDrop {
  readonly screen: string;
  /** The element of the file it goes into, and the gap among its children before the move. */
  readonly parent: NodeId;
  readonly index: number;
  /** The gap as the list draws it: its height in the list and the depth it lands at. */
  readonly line: { readonly top: number; readonly depth: number } | null;
  /** The row it goes into, ringed; null for a gap. */
  readonly into: string | null;
}

const HOLDERS = new Set(["row", "column", "wrap", "grid", "group", "table"]);

/** Whether an element can take others: a container, or a press that holds more than words. */
const holds = (node: ScreenNode) =>
  HOLDERS.has(node.layer.kind) ||
  ((node.layer.kind === "link" || node.layer.kind === "button") && !node.typable);

/** The outermost box that only stands around an element: what moves or makes room with it. */
function outerOf(tree: ScreenTree, node: NodeId, everything: boolean): NodeId {
  let at = node;
  if (everything) return at;
  for (;;) {
    const parent = tree.nodes.get(tree.nodes.get(at)?.parent ?? "");
    if (!parent || parent.id === tree.body) break;
    if (parent.layer.folded !== "wrapper" || parent.children.length !== 1) break;
    at = parent.id;
  }
  return at;
}

/** The box that holds what the list shows under an element: itself, or the one wrapper all of it is. */
function innerOf(tree: ScreenTree, node: NodeId, everything: boolean): NodeId {
  if (everything) return node;
  let at = tree.nodes.get(node);
  let inner = node;
  while (at && at.children.length === 1) {
    const only = tree.nodes.get(at.children[0]!);
    if (!only || only.layer.folded !== "wrapper") break;
    if (only.children.length > 1) inner = only.id;
    at = only;
  }
  return inner;
}

const within = (tree: ScreenTree, node: NodeId, ancestors: ReadonlySet<NodeId>) => {
  for (let at: NodeId | null = node; at !== null; at = tree.nodes.get(at)?.parent ?? null) {
    if (ancestors.has(at)) return true;
  }
  return false;
};

const besideOf = (
  tree: ScreenTree,
  screen: string,
  node: NodeId,
  after: boolean,
  everything: boolean,
): Pick<LayerDrop, "screen" | "parent" | "index"> | null => {
  const outer = outerOf(tree, node, everything);
  const parent = tree.nodes.get(outer)?.parent ?? null;
  if (parent === null) return null;
  const at = tree.nodes.get(parent)?.children.indexOf(outer) ?? -1;
  return at < 0 ? null : { screen, parent, index: at + (after ? 1 : 0) };
};

export interface DropInput {
  readonly rows: ReadonlyArray<LayerRow>;
  /** The row under the pointer, how far down it the pointer is (0 to 1), and the depth its x stands at. */
  readonly at: number;
  readonly down: number;
  readonly depth: number;
  readonly identity: (screen: string) => RowIdentity | null;
  readonly everything: boolean;
  /** What is dragged: nothing lands in itself. */
  readonly moved: { readonly screen: string; readonly nodes: ReadonlySet<NodeId> };
}

export function dropAt(input: DropInput): LayerDrop | null {
  const row = input.rows[input.at];
  const tree = row ? input.identity(row.screen)?.tree : undefined;
  if (!row || !tree) return null;
  const inMoved = (node: NodeId) =>
    row.screen === input.moved.screen && within(tree, node, input.moved.nodes);

  if (row.node === null) {
    const index = tree.nodes.get(tree.body)?.children.length ?? 0;
    return { screen: row.screen, parent: tree.body, index, line: null, into: row.key };
  }
  const node = tree.nodes.get(row.node);
  if (!node || inMoved(row.node)) return null;
  const takes = holds(node);
  const edge = takes ? 0.25 : 0.5;

  if (input.down < edge) {
    const beside = besideOf(tree, row.screen, row.node, false, input.everything);
    return beside && { ...beside, line: { top: row.top, depth: row.depth }, into: null };
  }
  if (takes && (input.down <= 1 - edge || (row.open && row.hasChildren))) {
    const inner = innerOf(tree, row.node, input.everything);
    const children = tree.nodes.get(inner)?.children.length ?? 0;
    // Under an open row the gap is before its first child; on a closed one it goes in at the end.
    return row.open && row.hasChildren && input.down > 1 - edge
      ? {
          screen: row.screen,
          parent: inner,
          index: 0,
          line: { top: row.top + row.height, depth: row.depth + 1 },
          into: null,
        }
      : { screen: row.screen, parent: inner, index: children, line: null, into: row.key };
  }
  // After this row: beside it, or beside one of the rows it is the last inside, by the pointer's depth.
  const next = input.rows[input.at + 1];
  const own = input.rows.findLast((each, index) => index <= input.at && each.node === null);
  const shallowest =
    next && next.screen === row.screen && next.node !== null ? next.depth : (own?.depth ?? 0) + 1;
  const depth = Math.max(shallowest, Math.min(row.depth, input.depth));
  let target: LayerRow = row;
  for (let back = input.at; back >= 0 && target.depth > depth; back -= 1) {
    const above = input.rows[back]!;
    if (above.depth < target.depth) target = above;
  }
  if (target.node === null || inMoved(target.node)) return null;
  const beside = besideOf(tree, row.screen, target.node, true, input.everything);
  return (
    beside && { ...beside, line: { top: row.top + row.height, depth: target.depth }, into: null }
  );
}

/** The dragged elements that move: those none of the others holds, in the file's order. */
export function movedNodes(tree: ScreenTree, nodes: ReadonlyArray<NodeId>): ReadonlyArray<NodeId> {
  const all = new Set(nodes);
  return [...tree.nodes.keys()].filter((id) => {
    if (!all.has(id)) return false;
    const parent = tree.nodes.get(id)?.parent ?? null;
    return parent === null || !within(tree, parent, all);
  });
}

/**
 * What moves in the file for a row: the outermost box that only stands around its element, so a
 * moved card takes its wrapper with it.
 */
export const movedWhole = (tree: ScreenTree, node: NodeId, everything: boolean) =>
  outerOf(tree, node, everything);

/** Where a dragged screen's row lands: before another screen's row, or after the last. */
export interface ScreenDrop {
  /** The screen it lands before; null: after the last one. */
  readonly before: string | null;
  /** The gap's height in the list. */
  readonly top: number;
}

/**
 * The gap a dragged screen would take: above the screen whose rows the pointer is in when it is
 * over the upper half of that screen's own row, else below all that screen's rows.
 */
export function screenDropAt(
  rows: ReadonlyArray<LayerRow>,
  at: number,
  down: number,
  moved: string,
  /** A screen that stands with another wherever that goes: a phone's after its desktop's. */
  follows: (screen: string) => boolean,
): ScreenDrop | null {
  const own = rows.findLastIndex((row, index) => index <= at && row.node === null);
  if (own < 0) return null;
  // A version stands under its screen and a phone's screen after its desktop's wherever those go:
  // the gaps are between screens of their own, so what is shown is where the drop lands.
  const free = (row: LayerRow) => row.node === null && !row.version && !follows(row.screen);
  const next = rows.findIndex((row, index) => index > own && free(row));
  const above = at === own && down < 0.5 && free(rows[own]!);
  const target = above ? rows[own]! : next < 0 ? null : rows[next]!;
  const last = rows.at(-1)!;
  if (target?.screen === moved || (!above && rows[own]!.screen === moved)) return null;
  return {
    before: target?.screen ?? null,
    top: target?.top ?? last.top + last.height,
  };
}
