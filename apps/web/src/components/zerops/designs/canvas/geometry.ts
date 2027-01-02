/**
 * The canvas's arithmetic: where a point lies, which element a press picks, where a dragged
 * element lands and what it snaps to. Pure, over boxes the frames measured.
 */
import type { CSSProperties } from "react";
import type { Box, NodeId, Point, ScreenTree } from "@t3tools/shared/design/model";

import type { CanvasGuide, CanvasSelection, CanvasView } from "../designSession";
import type { SeenBox } from "../frame/protocol";

/** A world box placed and sized on the stage through the view's variables. */
export const worldBox = (box: Box): CSSProperties => ({
  transform: `translate(calc(var(--vx) * 1px + ${box.x}px * var(--vz)), calc(var(--vy) * 1px + ${box.y}px * var(--vz)))`,
  width: `calc(${box.width}px * var(--vz))`,
  height: `calc(${box.height}px * var(--vz))`,
});

/** A world point on the stage, for marks that keep their own size. */
export const worldPoint = (x: number, y: number): CSSProperties => ({
  transform: `translate(calc(var(--vx) * 1px + ${x}px * var(--vz)), calc(var(--vy) * 1px + ${y}px * var(--vz)))`,
});

export const toWorld = (view: CanvasView, point: Point): Point => ({
  x: (point.x - view.x) / view.zoom,
  y: (point.y - view.y) / view.zoom,
});

export const toScreen = (view: CanvasView, point: Point): Point => ({
  x: view.x + point.x * view.zoom,
  y: view.y + point.y * view.zoom,
});

export const contains = (box: Box, point: Point) =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

export const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const boxBetween = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});

export function unionOf(boxes: ReadonlyArray<Box>): Box | null {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Whether `node` is `ancestor` or stands inside it. */
export function isWithin(tree: ScreenTree, node: NodeId, ancestor: NodeId): boolean {
  for (
    let current: NodeId | null = node;
    current;
    current = tree.nodes.get(current)?.parent ?? null
  ) {
    if (current === ancestor) return true;
  }
  return false;
}

/** A locked element and everything in it cannot be picked on the canvas. */
export function isLocked(tree: ScreenTree, node: NodeId): boolean {
  for (
    let current: NodeId | null = node;
    current;
    current = tree.nodes.get(current)?.parent ?? null
  ) {
    if (tree.nodes.get(current)?.attributes.has("data-locked")) return true;
  }
  return false;
}

/** Within this many pixels on every side, a box is the same as another. */
const SAME_BOX = 4;

const sameBox = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) <= SAME_BOX &&
  Math.abs(a.y - b.y) <= SAME_BOX &&
  Math.abs(a.x + a.width - (b.x + b.width)) <= SAME_BOX &&
  Math.abs(a.y + a.height - (b.y + b.height)) <= SAME_BOX;

/**
 * The elements a press can stop at, outermost first: a wrapper that says nothing of its own is
 * passed over. That is an element filling most of the screen (a page's `main`), and one whose
 * only child stands in nearly its whole box. The layers list still shows every level.
 */
export function pressable(
  chain: ReadonlyArray<{ readonly node: NodeId; readonly box: Box }>,
  tree: ScreenTree,
  screen: { readonly width: number; readonly height: number },
): ReadonlyArray<NodeId> {
  const open = chain.filter((entry) => !isLocked(tree, entry.node));
  return open
    .filter((entry, index) => {
      const next = open[index + 1];
      if (!next) return true;
      const fills =
        entry.box.width >= screen.width * 0.75 && entry.box.height >= screen.height * 0.5;
      const onlyChild =
        tree.nodes.get(entry.node)?.children.length === 1 &&
        tree.nodes.get(next.node)?.parent === entry.node &&
        sameBox(entry.box, next.box);
      return !fills && !onlyChild;
    })
    .map((entry) => entry.node);
}

/**
 * What a press picks from the elements under it (`pressable`, outermost first). A plain press
 * picks the outermost that does not hold what is selected: beside a word chosen in a row, another
 * word of that row, and on the next row that row. The person went in, and stays in. On the empty
 * ground of what holds it the press picks that. `in` is a second press on what is selected: exactly one level
 * in from it, towards the pointer, and nothing when it holds nothing there. `deeper` goes one
 * level in from the selection (a double press): the step that level is, its words only where that
 * level is words; with nothing on the way chosen, the words under the pointer. `deepest` takes the
 * innermost (⌘).
 */
export function pickNode(input: {
  readonly chain: ReadonlyArray<NodeId>;
  readonly selection: CanvasSelection;
  readonly screen: string;
  readonly tree: ScreenTree;
  readonly mode: "outer" | "in" | "deeper" | "deepest";
}): NodeId | null {
  const chain = input.chain;
  if (chain.length === 0) return null;
  if (input.mode === "deepest") return chain.at(-1)!;
  const selected =
    input.selection.kind === "nodes" && input.selection.screen === input.screen
      ? input.selection.nodes
      : [];
  if (input.mode === "in") {
    const at = chain.findIndex((node) => selected.includes(node));
    return at === -1 ? null : (chain[at + 1] ?? null);
  }
  if (input.mode === "deeper") {
    const at = chain.findIndex((node) => selected.includes(node));
    // Words already selected stay selected: the press types in them.
    if (at !== -1 && input.tree.nodes.get(chain[at]!)?.typable) return chain[at]!;
    // The whole line the pointer is in: a slanted word or a link is part of its text.
    const words = chain.find((node) => {
      const held = input.tree.nodes.get(node);
      return held?.typable === true || held?.mixed === true;
    });
    if (at === -1) return words ?? chain[0]!;
    // One level in from what is chosen, never past it to the words further in (a list's item of a
    // chosen section, not the item's words): words only where they are that level.
    return chain[at + 1] ?? chain[at]!;
  }
  // Already selected under the pointer: keep it, so a drag takes all of the selection.
  for (const node of chain) if (selected.includes(node)) return node;
  return (
    chain.find((node) => !selected.some((each) => isWithin(input.tree, each, node))) ??
    chain.at(-1)!
  );
}

/**
 * `node` chosen besides `chosen` (⇧ on the canvas, ⌘ in the layers). A thing is never chosen
 * together with what holds it: what holds `node` and what it holds leave.
 */
export const withAlso = (
  tree: ScreenTree,
  chosen: ReadonlyArray<NodeId>,
  node: NodeId,
): ReadonlyArray<NodeId> => [
  ...chosen.filter((each) => !isWithin(tree, each, node) && !isWithin(tree, node, each)),
  node,
];

/**
 * How things lie, read from their boxes: side by side (a row) when their middles spread wider
 * than tall, else one under another, and the room between neighbours along that line (the middle
 * one of the gaps, never less than nothing). One thing alone lies in a column.
 */
export function lieOf(boxes: ReadonlyArray<Box>): {
  readonly direction: "row" | "column";
  readonly gap: number;
} {
  if (boxes.length < 2) return { direction: "column", gap: 0 };
  const middles = boxes.map((box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }));
  const spread = (axis: "x" | "y") =>
    Math.max(...middles.map((each) => each[axis])) - Math.min(...middles.map((each) => each[axis]));
  const row = spread("x") > spread("y");
  const start = (box: Box) => (row ? box.x : box.y);
  const end = (box: Box) => (row ? box.x + box.width : box.y + box.height);
  const along = boxes.toSorted((a, b) => start(a) - start(b));
  const gaps = along
    .slice(1)
    .map((box, index) => start(box) - end(along[index]!))
    .toSorted((a, b) => a - b);
  return {
    direction: row ? "row" : "column",
    gap: Math.max(0, Math.round(gaps[Math.floor((gaps.length - 1) / 2)]!)),
  };
}

/**
 * Where a drop judged among siblings lands among a parent's children as they are now: before the
 * sibling it was judged to go before (`at`: how many came before it), or, where that one is gone,
 * beside the nearest one that still stands: before the next, else after the one before. `siblings` are the judged
 * ones named today, null where gone; `children` are the parent's now, null where the parent is
 * gone: then there is no place, and the thing stays where it was. With none left standing it goes
 * last.
 */
export function placeAmongNow(
  siblings: ReadonlyArray<string | null>,
  at: number,
  children: ReadonlyArray<string> | null,
): number | null {
  if (children === null) return null;
  for (let far = 0; far < siblings.length; far += 1) {
    const next = siblings[at + far];
    if (next && children.includes(next)) return children.indexOf(next);
    const previous = siblings[at - 1 - far];
    if (previous && children.includes(previous)) return children.indexOf(previous) + 1;
  }
  return children.length;
}

export interface DropPlace {
  readonly index: number;
  /** The insertion line, in the screen's pixels. */
  readonly line: Box;
}

/**
 * Where a dragged element lands among its siblings, as Figma puts it: on the line of a row the
 * pointer is on (else the nearest), before the first sibling whose middle the pointer has not
 * passed the way the line reads, else after the line's last; down a column (or a row whose every
 * line holds one thing) by the middles the same way. `siblings` excludes the dragged ones but
 * keeps their indexes in the parent; `reversed`: its children read the other way along the axis
 * (right to left, or a reversed row or column).
 */
export function dropAmong(
  siblings: ReadonlyArray<{ readonly index: number; readonly box: Box }>,
  axis: "row" | "column",
  point: Point,
  parent: Box,
  reversed = false,
): DropPlace {
  const thick = 2;
  if (siblings.length === 0) {
    return {
      index: 0,
      line:
        axis === "row"
          ? {
              x: reversed ? parent.x + parent.width - 1 - thick : parent.x + 1,
              y: parent.y,
              width: thick,
              height: parent.height,
            }
          : {
              x: parent.x,
              y: reversed ? parent.y + parent.height - 1 - thick : parent.y + 1,
              width: parent.width,
              height: thick,
            },
    };
  }
  // A row's lines, in their order: a sibling below the middle of the line before starts one.
  const lines: Array<Array<(typeof siblings)[number]>> = [];
  for (const sibling of axis === "row" ? siblings : []) {
    const line = lines.at(-1);
    const bottom = line ? Math.max(...line.map((one) => one.box.y + one.box.height)) : 0;
    if (line && sibling.box.y + sibling.box.height / 2 < bottom) line.push(sibling);
    else lines.push([sibling]);
  }
  const down = axis === "column" || (lines.length > 1 && lines.every((line) => line.length === 1));
  const among = down
    ? siblings
    : lines.reduce((best, line) => {
        const distance = (one: typeof line) => {
          const top = Math.min(...one.map((each) => each.box.y));
          const bottom = Math.max(...one.map((each) => each.box.y + each.box.height));
          return point.y < top ? top - point.y : point.y > bottom ? point.y - bottom : 0;
        };
        return distance(line) < distance(best) ? line : best;
      });
  // Down a row of one thing a line the page reads top to bottom, whatever the row's direction.
  const back = reversed && !(axis === "row" && down);
  const middle = (box: Box) => (down ? box.y + box.height / 2 : box.x + box.width / 2);
  const at = down ? point.y : point.x;
  const chosen = among.find((sibling) =>
    back ? at > middle(sibling.box) : at < middle(sibling.box),
  );
  // The line stands at the side of the sibling it goes before, or after the last.
  const edge = (box: Box, leading: boolean): Box => {
    const start = leading !== back;
    return down
      ? {
          x: box.x,
          y: start ? box.y - 1 - thick : box.y + box.height + 1,
          width: box.width,
          height: thick,
        }
      : {
          x: start ? box.x - 1 - thick : box.x + box.width + 1,
          y: box.y,
          width: thick,
          height: box.height,
        };
  };
  if (chosen) return { index: chosen.index, line: edge(chosen.box, true) };
  const last = among.at(-1)!;
  return { index: last.index + 1, line: edge(last.box, false) };
}

/**
 * Whether children laid along `axis` read the other way: the first of a line of two or more
 * stands after its last (right of it, or below it).
 */
export function readsReversed(
  children: ReadonlyArray<{ readonly box: Box }>,
  axis: "row" | "column",
): boolean {
  for (const [at, child] of children.entries()) {
    const next = children[at + 1];
    if (!next) break;
    const sameLine =
      axis === "column" ||
      (next.box.y < child.box.y + child.box.height && child.box.y < next.box.y + next.box.height);
    if (!sameLine) continue;
    const ahead = axis === "row" ? next.box.x - child.box.x : next.box.y - child.box.y;
    if (ahead !== 0) return ahead < 0;
  }
  return false;
}

/**
 * Lines of the page an edge snaps to as it does to a neighbour's: its guides and its layout
 * grids' edges, in its own pixels; `x` the upright ones.
 */
export interface SnapLines {
  readonly x: ReadonlyArray<number>;
  readonly y: ReadonlyArray<number>;
}

export const NO_LINES: SnapLines = { x: [], y: [] };

/**
 * Moves `box` by up to `within` pixels so one of its edges or its middle meets another's, or one
 * of `lines`, on each axis; answers the shift and the lines it met on.
 */
export function snapBox(
  box: Box,
  others: ReadonlyArray<Box>,
  within: number,
  lines: SnapLines = NO_LINES,
): { readonly dx: number; readonly dy: number; readonly guides: ReadonlyArray<CanvasGuide> } {
  const xs = (b: Box) => [b.x, b.x + b.width / 2, b.x + b.width];
  const ys = (b: Box) => [b.y, b.y + b.height / 2, b.y + b.height];
  let dx = 0;
  let bestX = within + 1;
  let dy = 0;
  let bestY = within + 1;
  for (const other of others) {
    for (const mine of xs(box)) {
      for (const theirs of xs(other)) {
        const d = theirs - mine;
        if (Math.abs(d) < Math.abs(bestX)) {
          bestX = d;
          dx = d;
        }
      }
    }
    for (const mine of ys(box)) {
      for (const theirs of ys(other)) {
        const d = theirs - mine;
        if (Math.abs(d) < Math.abs(bestY)) {
          bestY = d;
          dy = d;
        }
      }
    }
  }
  for (const theirs of lines.x) {
    for (const mine of xs(box)) {
      const d = theirs - mine;
      if (Math.abs(d) < Math.abs(bestX)) {
        bestX = d;
        dx = d;
      }
    }
  }
  for (const theirs of lines.y) {
    for (const mine of ys(box)) {
      const d = theirs - mine;
      if (Math.abs(d) < Math.abs(bestY)) {
        bestY = d;
        dy = d;
      }
    }
  }
  if (Math.abs(bestX) > within) dx = 0;
  if (Math.abs(bestY) > within) dy = 0;
  const moved = { ...box, x: box.x + dx, y: box.y + dy };
  const guides: CanvasGuide[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  // A line of the page met: marked along the box, the line itself stands drawn already.
  if (Math.abs(bestX) <= within) {
    for (const x of xs(moved)) {
      if (lines.x.some((line) => near(line, x))) {
        guides.push({ from: { x, y: moved.y }, to: { x, y: moved.y + moved.height }, label: null });
      }
    }
  }
  if (Math.abs(bestY) <= within) {
    for (const y of ys(moved)) {
      if (lines.y.some((line) => near(line, y))) {
        guides.push({ from: { x: moved.x, y }, to: { x: moved.x + moved.width, y }, label: null });
      }
    }
  }
  for (const other of others) {
    for (const x of xs(moved)) {
      if (dx !== 0 || Math.abs(bestX) <= within) {
        if (xs(other).some((theirs) => near(theirs, x))) {
          const top = Math.min(moved.y, other.y);
          const bottom = Math.max(moved.y + moved.height, other.y + other.height);
          guides.push({ from: { x, y: top }, to: { x, y: bottom }, label: null });
        }
      }
    }
    for (const y of ys(moved)) {
      if (dy !== 0 || Math.abs(bestY) <= within) {
        if (ys(other).some((theirs) => near(theirs, y))) {
          const left = Math.min(moved.x, other.x);
          const right = Math.max(moved.x + moved.width, other.x + other.width);
          guides.push({ from: { x: left, y }, to: { x: right, y }, label: null });
        }
      }
    }
  }
  return { dx, dy, guides: guides.slice(0, 8) };
}

/** The gaps from `box` to `other` on each side where they do not overlap: ⌥ over an element. */
export function distances(box: Box, other: Box): ReadonlyArray<CanvasGuide> {
  const out: CanvasGuide[] = [];
  const midY = box.y + box.height / 2;
  const midX = box.x + box.width / 2;
  const inside =
    other.x <= box.x &&
    other.y <= box.y &&
    other.x + other.width >= box.x + box.width &&
    other.y + other.height >= box.y + box.height;
  const label = (n: number) => `${Math.round(n)}`;
  if (inside) {
    // Inside its container: the four insets.
    out.push({
      from: { x: other.x, y: midY },
      to: { x: box.x, y: midY },
      label: label(box.x - other.x),
    });
    out.push({
      from: { x: box.x + box.width, y: midY },
      to: { x: other.x + other.width, y: midY },
      label: label(other.x + other.width - box.x - box.width),
    });
    out.push({
      from: { x: midX, y: other.y },
      to: { x: midX, y: box.y },
      label: label(box.y - other.y),
    });
    out.push({
      from: { x: midX, y: box.y + box.height },
      to: { x: midX, y: other.y + other.height },
      label: label(other.y + other.height - box.y - box.height),
    });
    return out.filter((g) => g.label !== "0");
  }
  if (other.x >= box.x + box.width) {
    out.push({
      from: { x: box.x + box.width, y: midY },
      to: { x: other.x, y: midY },
      label: label(other.x - box.x - box.width),
    });
  } else if (other.x + other.width <= box.x) {
    out.push({
      from: { x: other.x + other.width, y: midY },
      to: { x: box.x, y: midY },
      label: label(box.x - other.x - other.width),
    });
  }
  if (other.y >= box.y + box.height) {
    out.push({
      from: { x: midX, y: box.y + box.height },
      to: { x: midX, y: other.y },
      label: label(other.y - box.y - box.height),
    });
  } else if (other.y + other.height <= box.y) {
    out.push({
      from: { x: midX, y: other.y + other.height },
      to: { x: midX, y: box.y },
      label: label(box.y - other.y - other.height),
    });
  }
  return out;
}

/** A resized box from the handle dragged: ⇧ keeps its ratio, ⌥ grows it about its middle. */
export function resizeBox(
  start: Box,
  handle: ResizeHandle,
  by: Point,
  keepRatio: boolean,
  fromMiddle: boolean,
): Box {
  const west = handle.includes("w");
  const east = handle.includes("e");
  const north = handle.includes("n");
  const south = handle.includes("s");
  let dw = east ? by.x : west ? -by.x : 0;
  let dh = south ? by.y : north ? -by.y : 0;
  if (fromMiddle) {
    dw *= 2;
    dh *= 2;
  }
  // Pulled past the opposite edge it turns over (as in Figma): it goes on growing the other way.
  const flipX = start.width + dw < 0;
  const flipY = start.height + dh < 0;
  let width = Math.max(1, Math.abs(start.width + dw));
  let height = Math.max(1, Math.abs(start.height + dh));
  // A box of nothing (one being drawn) keeps a square.
  const none = start.width === 0 && start.height === 0;
  if (keepRatio && ((start.width > 0 && start.height > 0) || none)) {
    const ratio = none ? 1 : start.width / start.height;
    if (!north && !south) height = width / ratio;
    else if (!east && !west) width = height * ratio;
    else if (Math.abs(dw) > Math.abs(dh) * ratio) height = width / ratio;
    else width = height * ratio;
  }
  let x = start.x;
  let y = start.y;
  if (fromMiddle) {
    x = start.x + (start.width - width) / 2;
    y = start.y + (start.height - height) / 2;
  } else {
    if (west) x = flipX ? start.x + start.width : start.x + start.width - width;
    else if (east) x = flipX ? start.x - width : start.x;
    else x = start.x + (start.width - width) / 2;
    if (north) y = flipY ? start.y + start.height : start.y + start.height - height;
    else if (south) y = flipY ? start.y - height : start.y;
    else y = start.y + (start.height - height) / 2;
  }
  return { x, y, width, height };
}

/**
 * A box drawn from `from` to `to`, by the rule a box is resized by (`resizeBox`): ⇧ keeps it
 * square, ⌥ draws it from its middle. Answered as its corner at the press's side and the one at
 * the pointer's.
 */
export function drawnCorners(
  from: Point,
  to: Point,
  keepRatio: boolean,
  fromMiddle: boolean,
): readonly [Point, Point] {
  const west = to.x < from.x;
  const north = to.y < from.y;
  const box = resizeBox(
    { x: from.x, y: from.y, width: 0, height: 0 },
    `${north ? "n" : "s"}${west ? "w" : "e"}`,
    { x: to.x - from.x, y: to.y - from.y },
    keepRatio,
    fromMiddle,
  );
  const left = box.x;
  const right = box.x + box.width;
  const top = box.y;
  const bottom = box.y + box.height;
  return [
    { x: west ? right : left, y: north ? bottom : top },
    { x: west ? left : right, y: north ? top : bottom },
  ];
}

/** A line's end held to steps of 45° from its start (⇧ with the pen), as long along that way. */
export const heldToAngle = (from: Point, to: Point): Point => {
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / step) * step;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length };
};

/**
 * A turned thing resized: its own box (`start`, before the turn) pulled by a handle on its turned
 * sides. The pointer's move counts along those sides, and its middle moves turned into the page,
 * so the side opposite the handle stays where it stands. `angle` in degrees, clockwise.
 */
export function turnedResize(
  start: Box,
  angle: number,
  handle: ResizeHandle,
  by: Point,
  keepRatio: boolean,
  fromMiddle: boolean,
): Box {
  const turn = (angle * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const along = { x: by.x * cos + by.y * sin, y: -by.x * sin + by.y * cos };
  const sized = resizeBox(start, handle, along, keepRatio, fromMiddle);
  const dx = sized.x + sized.width / 2 - (start.x + start.width / 2);
  const dy = sized.y + sized.height / 2 - (start.y + start.height / 2);
  const middle = {
    x: start.x + start.width / 2 + dx * cos - dy * sin,
    y: start.y + start.height / 2 + dx * sin + dy * cos,
  };
  return {
    x: middle.x - sized.width / 2,
    y: middle.y - sized.height / 2,
    width: sized.width,
    height: sized.height,
  };
}

/** A measured box's own box: the turned thing's size round the measured middle. */
export const ownOfSeen = (box: SeenBox): Box =>
  box.turned
    ? {
        x: box.x + box.width / 2 - box.turned.width / 2,
        y: box.y + box.height / 2 - box.turned.height / 2,
        width: box.turned.width,
        height: box.turned.height,
      }
    : box;

/** A box's corner, as its handles name it. */
export type Corner = "nw" | "ne" | "se" | "sw";
export const BOX_CORNERS: ReadonlyArray<Corner> = ["nw", "ne", "se", "sw"];

/** A point of the page in a box's own space (before its turn of `angle` degrees round its middle). */
export const intoOwn = (box: Box, angle: number, at: Point): Point => {
  const turn = (-angle * Math.PI) / 180;
  const mx = box.x + box.width / 2;
  const my = box.y + box.height / 2;
  const dx = at.x - mx;
  const dy = at.y - my;
  return {
    x: mx + dx * Math.cos(turn) - dy * Math.sin(turn),
    y: my + dx * Math.sin(turn) + dy * Math.cos(turn),
  };
};

/** The corner's point in the box's own space, and which way is inward from it. */
const cornerOf = (box: Box, corner: Corner) => ({
  x: corner.includes("w") ? box.x : box.x + box.width,
  y: corner.includes("n") ? box.y : box.y + box.height,
  inX: corner.includes("w") ? 1 : -1,
  inY: corner.includes("n") ? 1 : -1,
});

/**
 * How round a corner pulled to `at` makes a box (its own box, turned `angle` degrees): its handle
 * stands as far in from the corner across as down, so the radius is the pull's mean way inward,
 * from 0 to half the shorter side, where the box is as round as it gets.
 */
export function cornerPull(box: Box, angle: number, corner: Corner, at: Point): number {
  const own = intoOwn(box, angle, at);
  const { x, y, inX, inY } = cornerOf(box, corner);
  const radius = ((own.x - x) * inX + (own.y - y) * inY) / 2;
  return Math.min(Math.max(radius, 0), Math.min(box.width, box.height) / 2);
}

/** A radius as it is written: a theme's radius by its name, full, or a length in pixels. */
export type HeldRadius =
  | { readonly kind: "length"; readonly px: number }
  | { readonly kind: "token"; readonly px: number; readonly name: string }
  | { readonly kind: "full"; readonly px: number };

/**
 * A pulled radius held to what is near: none (0), the theme's radii and full (half the shorter
 * side), each within `reach` of it, the nearest first; else the whole pixels pulled.
 */
export function snappedRadius(
  radius: number,
  radii: ReadonlyArray<{ readonly name: string; readonly px: number }>,
  full: number,
  reach: number,
): HeldRadius {
  const near: Array<{ readonly held: HeldRadius; readonly off: number }> = [
    { held: { kind: "length" as const, px: 0 }, off: Math.abs(radius) },
    { held: { kind: "full" as const, px: full }, off: Math.abs(full - radius) },
    ...radii
      .filter(({ px }) => px > 0 && px < full)
      .map(({ name, px }) => ({
        held: { kind: "token" as const, px, name },
        off: Math.abs(px - radius),
      })),
  ].filter(({ off }) => off <= reach);
  const nearest = near.toSorted((a, b) => a.off - b.off)[0];
  return nearest?.held ?? { kind: "length", px: Math.round(radius) };
}

/** Within how many degrees a turn catches at 0, 90, 180 and 270 by itself. */
export const TURN_CATCH = 3;

/**
 * The turn of a thing turned `start` degrees whose turning handle is pulled from `from` to `to`
 * round its `middle`: in whole degrees, in -180..180; ⇧ holds it to 15°, and near a quarter turn
 * it catches by itself.
 */
export function turnAngle(
  middle: Point,
  from: Point,
  to: Point,
  start: number,
  steps: boolean,
): number {
  const by =
    (Math.atan2(to.y - middle.y, to.x - middle.x) -
      Math.atan2(from.y - middle.y, from.x - middle.x)) *
    (180 / Math.PI);
  const free = start + by;
  const quarter = Math.round(free / 90) * 90;
  const held = steps
    ? Math.round(free / 15) * 15
    : Math.abs(free - quarter) <= TURN_CATCH
      ? quarter
      : Math.round(free);
  const turned = ((((held + 180) % 360) + 360) % 360) - 180;
  return turned === -180 ? 180 : turned;
}

/**
 * Where a corner's handle stands in the box's own space: as far in across as down, at the radius
 * where it is round, never nearer the corner than `inset`, nor past the middle.
 */
export function cornerHandleAt(box: Box, corner: Corner, radius: number, inset: number): Point {
  const { x, y, inX, inY } = cornerOf(box, corner);
  const into = Math.min(Math.max(radius, inset), Math.min(box.width, box.height) / 2);
  return { x: x + inX * into, y: y + inY * into };
}

/**
 * How large a box's shorter side stands on screen before its corners' handles show: under it they
 * would stand within a finger of the resize handles, which win.
 */
export const CORNERS_SHOWN_FROM = 64;
/** Whether a box shows its corners' handles: large enough on screen to pull one without the others. */
export const showsCorners = (box: Box, zoom: number): boolean =>
  Math.min(box.width, box.height) * zoom >= CORNERS_SHOWN_FROM;

/** What may hold a picture or a field of its own: round where it is drawn, whatever its ground. */
const ROUND_ANYWAY = new Set([
  "img",
  "picture",
  "video",
  "canvas",
  "svg",
  "iframe",
  "input",
  "button",
  "textarea",
  "select",
]);
/** A table's rows and cells: a corner of theirs rounds nothing that is seen. */
const NEVER_ROUND = new Set([
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "col",
  "colgroup",
]);

/**
 * Whether rounding an element's corners shows: one with a ground of its own (a colour, a picture,
 * a border) or one that holds a picture or a field; never a line of words with none, nor a
 * table's row or cell. `style`: its computed look, by CSS name.
 */
export function roundable(tag: string, style: Readonly<Record<string, string>>): boolean {
  const name = tag.toLowerCase();
  if (NEVER_ROUND.has(name)) return false;
  if (ROUND_ANYWAY.has(name)) return true;
  const colour = (style["background-color"] ?? "").replace(/\s/gu, "");
  const painted =
    colour !== "" && colour !== "transparent" && !/^rgba\(\d+,\d+,\d+,0\)$/u.test(colour);
  const picture = (style["background-image"] ?? "none") !== "none";
  const border = Number.parseFloat(style["border-top-width"] ?? "0") > 0;
  return painted || picture || border;
}

export type ResizeHandle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
export const RESIZE_HANDLES: ReadonlyArray<ResizeHandle> = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];

/**
 * Where each child of a parent eases to while a drag makes room in it: `children` are all its
 * children in their order with their boxes, the dragged ones too; `at` is the place they would
 * drop (a gap among the children as they stand), or null when they are leaving this parent.
 *
 * On one line (a row, a column, plain flow) the children pack along it at their own sizes with
 * the gap they had, the dragged ones' room among them. Wrapped rows and grids take the cells as
 * they stand: each child moves into the cell of its new place. What stands free (absolute,
 * fixed) is in no line: dragged or standing, it takes no room and makes none.
 */
export function roomOffsets(
  children: ReadonlyArray<{ readonly node: NodeId; readonly box: Box; readonly free: boolean }>,
  dragged: ReadonlySet<NodeId>,
  at: number | null,
  axis: "row" | "column",
): Readonly<Record<NodeId, readonly [number, number]>> {
  const slots = children.filter((slot) => !slot.free);
  const staying = slots.filter((slot) => !dragged.has(slot.node));
  const moving = slots.filter((slot) => dragged.has(slot.node));
  const before =
    at === null
      ? staying.length
      : children.slice(0, at).filter((s) => !s.free && !dragged.has(s.node)).length;
  const out: Record<NodeId, readonly [number, number]> = {};
  const start = (box: Box) => (axis === "row" ? box.x : box.y);
  const size = (box: Box) => (axis === "row" ? box.width : box.height);
  // One line, read either way: forward, or backward (right to left, a reversed row or column),
  // where each stands before the one ahead of it and the room opens from the far end.
  const oneLine = slots.every(
    (slot, index) => index === 0 || start(slot.box) >= start(slots[index - 1]!.box) - 0.5,
  );
  const backward =
    !oneLine &&
    slots.every(
      (slot, index) => index === 0 || start(slot.box) <= start(slots[index - 1]!.box) + 0.5,
    );
  if ((oneLine || backward) && slots.length > 0) {
    const end = (box: Box) => start(box) + size(box);
    const gaps = slots
      .slice(1)
      .map((slot, index) =>
        backward
          ? start(slots[index]!.box) - end(slot.box)
          : start(slot.box) - end(slots[index]!.box),
      );
    const gap = gaps.length > 0 ? Math.max(0, gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0;
    const room =
      at === null ? 0 : moving.reduce((sum, slot) => sum + size(slot.box), 0) + gap * moving.length;
    const way = backward ? -1 : 1;
    let cursor = backward ? end(slots[0]!.box) : start(slots[0]!.box);
    staying.forEach((slot, index) => {
      if (index === before) cursor += way * room;
      const shift = (backward ? cursor - size(slot.box) : cursor) - start(slot.box);
      if (Math.abs(shift) > 0.5) out[slot.node] = axis === "row" ? [shift, 0] : [0, shift];
      cursor += way * (size(slot.box) + gap);
    });
    return out;
  }
  // Cells: the children's new order, the dragged ones' cells kept for them where they drop.
  const order: Array<string | null> = staying.map((slot) => slot.node);
  if (at !== null) order.splice(before, 0, ...moving.map(() => null));
  order.forEach((node, index) => {
    if (node === null) return;
    const own = slots.find((slot) => slot.node === node)!.box;
    const cell = slots[index]!.box;
    const dx = cell.x - own.x;
    const dy = cell.y - own.y;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) out[node] = [dx, dy];
  });
  return out;
}

/**
 * A box being resized, its moving edges snapped to the others' edges and middles or to `lines`,
 * or its size to an other's size, within `within` pixels; with the lines it met on. Only the edges the handle
 * moves snap.
 */
export function snapResize(
  box: Box,
  handle: ResizeHandle,
  others: ReadonlyArray<Box>,
  within: number,
  lines: SnapLines = NO_LINES,
): { readonly box: Box; readonly guides: ReadonlyArray<CanvasGuide> } {
  let { x, y, width, height } = box;
  const guides: CanvasGuide[] = [];
  const nearest = (value: number, candidates: ReadonlyArray<number>) => {
    let best: number | null = null;
    for (const candidate of candidates) {
      if (
        Math.abs(candidate - value) <= within &&
        (best === null || Math.abs(candidate - value) < Math.abs(best - value))
      ) {
        best = candidate;
      }
    }
    return best;
  };
  const xs = [...others.flatMap((b) => [b.x, b.x + b.width / 2, b.x + b.width]), ...lines.x];
  const ys = [...others.flatMap((b) => [b.y, b.y + b.height / 2, b.y + b.height]), ...lines.y];
  const span = (axis: "x" | "y", at: number) => {
    const touching = others.filter((b) =>
      axis === "x"
        ? [b.x, b.x + b.width / 2, b.x + b.width].some((v) => Math.abs(v - at) < 0.5)
        : [b.y, b.y + b.height / 2, b.y + b.height].some((v) => Math.abs(v - at) < 0.5),
    );
    const all = [...touching, { x, y, width, height }];
    return axis === "x"
      ? { from: Math.min(...all.map((b) => b.y)), to: Math.max(...all.map((b) => b.y + b.height)) }
      : { from: Math.min(...all.map((b) => b.x)), to: Math.max(...all.map((b) => b.x + b.width)) };
  };
  if (handle.includes("e")) {
    const edge = nearest(x + width, xs);
    const size =
      edge === null
        ? nearest(
            width,
            others.map((b) => b.width),
          )
        : null;
    if (edge !== null) width = edge - x;
    else if (size !== null) width = size;
  } else if (handle.includes("w")) {
    const edge = nearest(x, xs);
    const size =
      edge === null
        ? nearest(
            width,
            others.map((b) => b.width),
          )
        : null;
    const right = x + width;
    if (edge !== null) x = edge;
    else if (size !== null) x = right - size;
    width = right - x;
  }
  if (handle.includes("s")) {
    const edge = nearest(y + height, ys);
    const size =
      edge === null
        ? nearest(
            height,
            others.map((b) => b.height),
          )
        : null;
    if (edge !== null) height = edge - y;
    else if (size !== null) height = size;
  } else if (handle.includes("n")) {
    const edge = nearest(y, ys);
    const size =
      edge === null
        ? nearest(
            height,
            others.map((b) => b.height),
          )
        : null;
    const bottom = y + height;
    if (edge !== null) y = edge;
    else if (size !== null) y = bottom - size;
    height = bottom - y;
  }
  const moved = { x, y, width, height };
  // Lines only where a moving edge met one.
  const movingX = [
    handle.includes("w") ? moved.x : null,
    handle.includes("e") ? moved.x + moved.width : null,
  ];
  const movingY = [
    handle.includes("n") ? moved.y : null,
    handle.includes("s") ? moved.y + moved.height : null,
  ];
  for (const at of movingX) {
    if (at !== null && xs.some((v) => Math.abs(v - at) < 0.5)) {
      const { from, to } = span("x", at);
      guides.push({ from: { x: at, y: from }, to: { x: at, y: to }, label: null });
    }
  }
  for (const at of movingY) {
    if (at !== null && ys.some((v) => Math.abs(v - at) < 0.5)) {
      const { from, to } = span("y", at);
      guides.push({ from: { x: from, y: at }, to: { x: to, y: at }, label: null });
    }
  }
  // A size met: its figure under the box, as a measured distance.
  if (
    others.some((b) => Math.abs(b.width - width) < 0.5) &&
    (handle.includes("e") || handle.includes("w"))
  ) {
    guides.push({
      from: { x, y: y + height + 8 },
      to: { x: x + width, y: y + height + 8 },
      label: `${Math.round(width)}`,
    });
  }
  if (
    others.some((b) => Math.abs(b.height - height) < 0.5) &&
    (handle.includes("n") || handle.includes("s"))
  ) {
    guides.push({
      from: { x: x + width + 8, y },
      to: { x: x + width + 8, y: y + height },
      label: `${Math.round(height)}`,
    });
  }
  return { box: moved, guides: guides.slice(0, 8) };
}

// ── Pen paths ─────────────────────────────────────────────────────────────────────────────────

/** A pen point: absolute, with its curve handles (`PenPoint` of the session). */
export interface PathPoint {
  readonly x: number;
  readonly y: number;
  readonly in: Point | null;
  readonly out: Point | null;
}

const figure = (value: number) => `${Math.round(value * 100) / 100}`;

/**
 * A path's `d` through the points, less `origin`: a straight line where neither end has a
 * handle, a cubic curve where one has; closed, back to the first point and `Z`.
 */
export function pathData(points: ReadonlyArray<PathPoint>, closed: boolean, origin: Point): string {
  if (points.length === 0) return "";
  const at = (p: Point) => `${figure(p.x - origin.x)} ${figure(p.y - origin.y)}`;
  const segment = (from: PathPoint, to: PathPoint) =>
    from.out || to.in ? `C ${at(from.out ?? from)} ${at(to.in ?? to)} ${at(to)}` : `L ${at(to)}`;
  const parts = [`M ${at(points[0]!)}`];
  for (let index = 1; index < points.length; index += 1) {
    parts.push(segment(points[index - 1]!, points[index]!));
  }
  if (closed && points.length > 1) {
    const last = points.at(-1)!;
    const first = points[0]!;
    if (last.out || first.in) parts.push(segment(last, first));
    parts.push("Z");
  }
  return parts.join(" ");
}

/** Where a cubic's coordinate turns back, as fractions of the way along it (0 < t < 1). */
const turnsOf = (a: number, b: number, c: number, d: number): ReadonlyArray<number> => {
  // The derivative's coefficients: 3(-a + 3b - 3c + d)t² + 6(a - 2b + c)t + 3(b - a).
  const qa = -a + 3 * b - 3 * c + d;
  const qb = 2 * (a - 2 * b + c);
  const qc = b - a;
  const inside = (t: number) => t > 0 && t < 1;
  if (Math.abs(qa) < 1e-12) return Math.abs(qb) < 1e-12 ? [] : [-qc / qb].filter(inside);
  const disc = qb * qb - 4 * qa * qc;
  if (disc < 0) return [];
  const root = Math.sqrt(disc);
  return [(-qb + root) / (2 * qa), (-qb - root) / (2 * qa)].filter(inside);
};

/** Where on a cubic a fraction `t` of the way along it stands, on one axis. */
const cubicAt = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/**
 * The box a path's own line stands in: its points and where each curve turns back, never its
 * handles, which reach past the line.
 */
export function pathBounds(points: ReadonlyArray<PathPoint>, closed = false): Box {
  const along: Point[] = [...points];
  const segment = (from: PathPoint, to: PathPoint) => {
    if (!from.out && !to.in) return;
    const one = from.out ?? from;
    const two = to.in ?? to;
    for (const t of [
      ...turnsOf(from.x, one.x, two.x, to.x),
      ...turnsOf(from.y, one.y, two.y, to.y),
    ])
      along.push({
        x: cubicAt(from.x, one.x, two.x, to.x, t),
        y: cubicAt(from.y, one.y, two.y, to.y, t),
      });
  };
  for (let index = 1; index < points.length; index += 1)
    segment(points[index - 1]!, points[index]!);
  if (closed && points.length > 1) segment(points.at(-1)!, points[0]!);
  return (
    unionOf(along.map((p) => ({ x: p.x, y: p.y, width: 0, height: 0 }))) ?? {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    }
  );
}

/**
 * A path's data in absolute M, L, C and Z, as the pen writes it: relative steps made absolute,
 * lines across and down (H, V) as lines, smooth and quadratic curves (S, Q, T) as cubic ones.
 * Null for an arc or anything else the pen cannot hold.
 */
export function absolutePathData(d: string): string | null {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gu);
  if (!tokens) return null;
  const out: string[] = [];
  let index = 0;
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  // The last curve's second control, for a smooth curve's mirrored first.
  const last: { cubic: Point | null; quadratic: Point | null } = { cubic: null, quadratic: null };
  const at = (value: number) => Math.round(value * 1000) / 1000;
  const number = () => {
    const value = Number(tokens[index++]);
    if (!Number.isFinite(value)) throw new Error("not a number");
    return value;
  };
  const curve = (c1x: number, c1y: number, c2x: number, c2y: number, ex: number, ey: number) => {
    out.push(`C${at(c1x)} ${at(c1y)} ${at(c2x)} ${at(c2y)} ${at(ex)} ${at(ey)}`);
    last.cubic = { x: c2x, y: c2y };
    x = ex;
    y = ey;
  };
  try {
    let command = "";
    while (index < tokens.length) {
      if (/^[a-zA-Z]$/u.test(tokens[index]!)) command = tokens[index++]!;
      else if (command === "" || /^[zZ]$/u.test(command)) return null;
      const relative = command === command.toLowerCase();
      const ox = relative ? x : 0;
      const oy = relative ? y : 0;
      const kind = command.toUpperCase();
      const wasCubic = last.cubic;
      const wasQuadratic = last.quadratic;
      last.cubic = null;
      if (kind !== "Q" && kind !== "T") last.quadratic = null;
      if (kind === "M") {
        x = ox + number();
        y = oy + number();
        startX = x;
        startY = y;
        out.push(`M${at(x)} ${at(y)}`);
        // Further pairs after a move are lines.
        command = relative ? "l" : "L";
      } else if (kind === "L") {
        x = ox + number();
        y = oy + number();
        out.push(`L${at(x)} ${at(y)}`);
      } else if (kind === "H") {
        x = ox + number();
        out.push(`L${at(x)} ${at(y)}`);
      } else if (kind === "V") {
        y = oy + number();
        out.push(`L${at(x)} ${at(y)}`);
      } else if (kind === "C") {
        const c1x = ox + number();
        const c1y = oy + number();
        const c2x = ox + number();
        const c2y = oy + number();
        curve(c1x, c1y, c2x, c2y, ox + number(), oy + number());
      } else if (kind === "S") {
        const c1x = wasCubic ? 2 * x - wasCubic.x : x;
        const c1y = wasCubic ? 2 * y - wasCubic.y : y;
        const c2x = ox + number();
        const c2y = oy + number();
        curve(c1x, c1y, c2x, c2y, ox + number(), oy + number());
      } else if (kind === "Q" || kind === "T") {
        const qx = kind === "Q" ? ox + number() : wasQuadratic ? 2 * x - wasQuadratic.x : x;
        const qy = kind === "Q" ? oy + number() : wasQuadratic ? 2 * y - wasQuadratic.y : y;
        const ex = ox + number();
        const ey = oy + number();
        const [sx, sy] = [x, y];
        curve(
          sx + (2 / 3) * (qx - sx),
          sy + (2 / 3) * (qy - sy),
          ex + (2 / 3) * (qx - ex),
          ey + (2 / 3) * (qy - ey),
          ex,
          ey,
        );
        last.quadratic = { x: qx, y: qy };
      } else if (kind === "Z") {
        out.push("Z");
        x = startX;
        y = startY;
      } else return null;
    }
  } catch {
    return null;
  }
  return out.join(" ");
}

/**
 * The points of a path, its data read as the pen writes it (`absolutePathData`), scaled and
 * moved by `place`; null for a path the pen does not edit (an arc, several outlines).
 */
export function readPathData(
  written: string,
  place: { readonly x: number; readonly y: number; readonly scale: number },
): { readonly points: ReadonlyArray<PathPoint>; readonly closed: boolean } | null {
  const d = absolutePathData(written);
  if (d === null) return null;
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/giu);
  if (!tokens || tokens.some((t) => /[a-z]/u.test(t) && !/^[MLCZ]$/u.test(t))) return null;
  const points: Array<{ x: number; y: number; in: Point | null; out: Point | null }> = [];
  let closed = false;
  let index = 0;
  const number = () => {
    const value = Number(tokens[index++]);
    if (!Number.isFinite(value)) throw new Error("not a number");
    return value;
  };
  const point = () => {
    const x = number();
    const y = number();
    return { x: place.x + x * place.scale, y: place.y + y * place.scale };
  };
  try {
    while (index < tokens.length) {
      const command = tokens[index++];
      if (command === "M" || command === "L") {
        if (command === "M" && points.length > 0) return null;
        points.push({ ...point(), in: null, out: null });
      } else if (command === "C") {
        const previous = points.at(-1);
        if (!previous) return null;
        // A control standing on its own point is no handle: the pen writes it for a sharp end.
        const same = (a: Point, b: Point) =>
          Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
        const out = point();
        previous.out = same(out, previous) ? null : out;
        const control = point();
        const end = point();
        const handle = same(control, end) ? null : control;
        const first = points[0]!;
        // A curve back onto the first point closes the path: its handle is the first point's.
        if (
          Math.abs(end.x - first.x) < 0.01 &&
          Math.abs(end.y - first.y) < 0.01 &&
          points.length > 1
        ) {
          first.in = handle;
        } else points.push({ ...end, in: handle, out: null });
      } else if (command === "Z" || command === "z") {
        closed = true;
      } else return null;
    }
  } catch {
    return null;
  }
  return points.length > 0 ? { points, closed } : null;
}

/**
 * A polygon's or a star's points in a box from its top left: `count` corners round the middle,
 * the first at the top; a star's inner corners at `inner` (0 to 1) of the way out between them.
 */
export const shapePoints = (
  width: number,
  height: number,
  count: number,
  inner: number | null,
): string => {
  const corners = Math.max(3, Math.min(60, Math.round(count)));
  const rx = width / 2;
  const ry = height / 2;
  const steps = inner === null ? corners : corners * 2;
  const points: string[] = [];
  for (let index = 0; index < steps; index += 1) {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / steps;
    const reach = inner !== null && index % 2 === 1 ? Math.max(0, Math.min(1, inner)) : 1;
    const x = rx + Math.cos(angle) * rx * reach;
    const y = ry + Math.sin(angle) * ry * reach;
    points.push(`${(Math.round(x * 10) / 10).toString()},${(Math.round(y * 10) / 10).toString()}`);
  }
  return points.join(" ");
};

/**
 * A move held to one axis (⇧ while dragging): the one it went further along. `along` names the
 * axis when the move itself has been changed since (snapped), so it keeps the axis it was held to.
 */
export const heldToAxis = (by: Point, held: boolean, along: Point = by): Point =>
  !held ? by : Math.abs(along.x) >= Math.abs(along.y) ? { x: by.x, y: 0 } : { x: 0, y: by.y };

/** The room between two children of a layout, along the axis it lies across. */
export interface LayoutGapSpan {
  readonly axis: "x" | "y";
  readonly box: Box;
}

/**
 * The gaps between children laid out side by side (`x`) or one under another (`y`): between each
 * child and the nearest one after it on that axis whose span across it meets its own.
 */
export function gapsBetween(
  children: ReadonlyArray<Box>,
  axes: { readonly x: boolean; readonly y: boolean },
): ReadonlyArray<LayoutGapSpan> {
  const spans: LayoutGapSpan[] = [];
  for (const axis of ["x", "y"] as const) {
    if (!axes[axis]) continue;
    const across = axis === "x" ? "y" : "x";
    const size = axis === "x" ? "width" : "height";
    const side = axis === "x" ? "height" : "width";
    for (const a of children) {
      const end = a[axis] + a[size];
      const next = children
        .filter(
          (b) =>
            b !== a &&
            b[axis] >= end - 0.5 &&
            b[across] < a[across] + a[side] &&
            a[across] < b[across] + b[side],
        )
        .toSorted((p, q) => p[axis] - q[axis])[0];
      if (!next) continue;
      const from = Math.max(a[across], next[across]);
      const to = Math.min(a[across] + a[side], next[across] + next[side]);
      const length = Math.max(0, next[axis] - end);
      spans.push({
        axis,
        box:
          axis === "x"
            ? { x: end, y: from, width: length, height: to - from }
            : { x: from, y: end, width: to - from, height: length },
      });
    }
  }
  return spans;
}
