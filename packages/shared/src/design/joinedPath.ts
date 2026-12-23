/**
 * The outline of a joined shape (`joined.ts`), computed from its parts as the file holds them:
 * lines, béziers and arcs stay what they are (`path-bool`), never a polygon of many points. Loaded
 * only where a joined shape is: it brings the library with it.
 */
import {
  arcSegmentToCubics,
  FillRule,
  PathBoolean,
  PathBooleanOperation,
  pathFromPathData,
  pathSegmentBoundingBox,
  type Path,
} from "path-bool";

import { applyEdit } from "./edit.ts";
import { isJoinedOutline, joinKindOf, joinPartsOf, type JoinKind } from "./joined.ts";
import type { Box, NodeId, ScreenEdit, ScreenNode, ScreenTree } from "./model.ts";
import { readScreenSource } from "./tree.ts";

type Segment = Path[number];
type Vector = [number, number];

/** An affine matrix as SVG writes one: `matrix(a b c d e f)`. */
export type Matrix = readonly [number, number, number, number, number, number];
export const NO_TRANSFORM: Matrix = [1, 0, 0, 1, 0, 0];

/** `outer` after `inner`: a point goes through `inner` first. */
export const multiply = (outer: Matrix, inner: Matrix): Matrix => {
  const [a, b, c, d, e, f] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [
    a * a2 + c * b2,
    b * a2 + d * b2,
    a * c2 + c * d2,
    b * c2 + d * d2,
    a * e2 + c * f2 + e,
    b * e2 + d * f2 + f,
  ];
};

export const translation = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];

export const invert = (m: Matrix): Matrix | null => {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
};

const isIdentityLinear = (m: Matrix) =>
  Math.abs(m[0] - 1) < 1e-9 && Math.abs(m[3] - 1) < 1e-9 && m[1] === 0 && m[2] === 0;

const apply = (m: Matrix, [x, y]: readonly [number, number]): Vector => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

const DEGREES = Math.PI / 180;
const numbersIn = (text: string) =>
  (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu) ?? []).map(Number);

/** An SVG `transform` attribute as one matrix; identity for none or what it cannot read. */
export const readTransform = (text: string | undefined): Matrix => {
  let matrix = NO_TRANSFORM;
  for (const [, name, args] of (text ?? "").matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/gu)) {
    const n = numbersIn(args ?? "");
    let step: Matrix = NO_TRANSFORM;
    switch (name) {
      case "matrix":
        if (n.length === 6) step = n as unknown as Matrix;
        break;
      case "translate":
        step = translation(n[0] ?? 0, n[1] ?? 0);
        break;
      case "scale":
        step = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const angle = (n[0] ?? 0) * DEGREES;
        const [cx = 0, cy = 0] = [n[1], n[2]];
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        step = multiply(
          translation(cx, cy),
          multiply([cos, sin, -sin, cos, 0, 0], translation(-cx, -cy)),
        );
        break;
      }
      case "skewX":
        step = [1, 0, Math.tan((n[0] ?? 0) * DEGREES), 1, 0, 0];
        break;
      case "skewY":
        step = [1, Math.tan((n[0] ?? 0) * DEGREES), 0, 1, 0, 0];
        break;
    }
    matrix = multiply(matrix, step);
  }
  return matrix;
};

/** A number as the file writes it: two decimals at most, no trailing zeros. */
export const short = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
};

/** A matrix as a `transform` attribute; null for identity. */
export const writeTransform = (m: Matrix): string | null => {
  if (isIdentityLinear(m) && Math.abs(m[4]) < 0.005 && Math.abs(m[5]) < 0.005) return null;
  if (isIdentityLinear(m)) return `translate(${short(m[4])} ${short(m[5])})`;
  // A turn alone reads as one, about the point it turns around: (I − R)·c = (e, f).
  const [a, b, c, d, e, f] = m;
  if (Math.abs(a - d) < 1e-9 && Math.abs(b + c) < 1e-9 && Math.abs(a * a + b * b - 1) < 1e-9) {
    const det = (1 - a) * (1 - a) + b * b;
    const cx = ((1 - a) * e - b * f) / det;
    const cy = (b * e + (1 - a) * f) / det;
    const angle = (Math.atan2(b, a) * 180) / Math.PI;
    return `rotate(${short(angle)} ${short(cx)} ${short(cy)})`;
  }
  return `matrix(${m.map((value) => String(Math.round(value * 10000) / 10000)).join(" ")})`;
};

// ── Segments ──────────────────────────────────────────────────────────────────────────────────

const near = (a: readonly number[], b: readonly number[]) =>
  Math.abs(a[0]! - b[0]!) < 1e-6 && Math.abs(a[1]! - b[1]!) < 1e-6;

const startOf = (segment: Segment): Vector => segment[1];
const endOf = (segment: Segment): Vector =>
  segment[0] === "A" ? segment[7] : (segment[segment.length - 1] as Vector);

/** Path data as segments, every open subpath closed as a fill closes it; null when unreadable. */
const segmentsOf = (d: string): Segment[] | null => {
  let read: Path;
  try {
    read = pathFromPathData(d);
  } catch {
    return null;
  }
  const out: Segment[] = [];
  let first: Vector | null = null;
  let last: Vector | null = null;
  const close = () => {
    if (first !== null && last !== null && !near(first, last)) out.push(["L", last, first]);
  };
  for (const segment of read) {
    if (last === null || !near(startOf(segment), last)) {
      close();
      first = startOf(segment);
    }
    out.push(segment);
    last = endOf(segment);
  }
  close();
  return out;
};

const mapSegment = (m: Matrix, segment: Segment): Segment[] => {
  switch (segment[0]) {
    case "L":
      return [["L", apply(m, segment[1]), apply(m, segment[2])]];
    case "Q":
      return [["Q", apply(m, segment[1]), apply(m, segment[2]), apply(m, segment[3])]];
    case "C":
      return [
        [
          "C",
          apply(m, segment[1]),
          apply(m, segment[2]),
          apply(m, segment[3]),
          apply(m, segment[4]),
        ],
      ];
    case "A": {
      // An arc keeps itself under a move and an even scale; else it turns into the cubics that
      // draw it, still curves.
      const [a, b, c, d] = m;
      const even = b === 0 && c === 0 && Math.abs(a - d) < 1e-9 && a > 0;
      if (even) {
        const [, start, rx, ry, phi, large, sweep, end] = segment;
        return [["A", apply(m, start), rx * a, ry * a, phi, large, sweep, apply(m, end)]];
      }
      return arcSegmentToCubics(segment).flatMap((each) => mapSegment(m, each));
    }
  }
};

const mapped = (m: Matrix, segments: ReadonlyArray<Segment>): Segment[] =>
  m === NO_TRANSFORM ? [...segments] : segments.flatMap((segment) => mapSegment(m, segment));

const attribute = (node: ScreenNode, name: string): number => {
  const value = Number.parseFloat(node.attributes.get(name) ?? "");
  return Number.isFinite(value) ? value : 0;
};

/** A rectangle's outline with SVG's corner rules: a missing radius is the other one. */
const rectData = (node: ScreenNode): string | null => {
  const x = attribute(node, "x");
  const y = attribute(node, "y");
  const width = attribute(node, "width");
  const height = attribute(node, "height");
  if (width <= 0 || height <= 0) return null;
  const given = (name: string) => {
    const value = Number.parseFloat(node.attributes.get(name) ?? "");
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  const rxGiven = given("rx");
  const ryGiven = given("ry");
  const rx = Math.min(rxGiven ?? ryGiven ?? 0, width / 2);
  const ry = Math.min(ryGiven ?? rxGiven ?? 0, height / 2);
  return roundedRectData(x, y, width, height, [
    [rx, ry],
    [rx, ry],
    [rx, ry],
    [rx, ry],
  ]);
};

/**
 * A box with four corners of their own (top left, top right, bottom right, bottom left; each
 * its horizontal and vertical radius), as path data: lines and quarter arcs.
 */
export const roundedRectData = (
  x: number,
  y: number,
  width: number,
  height: number,
  corners: ReadonlyArray<readonly [number, number]>,
): string => {
  const [tl = [0, 0], tr = [0, 0], br = [0, 0], bl = [0, 0]] = corners;
  const arc = ([rx, ry]: readonly [number, number], toX: number, toY: number) =>
    rx > 0 && ry > 0 ? `A${short(rx)} ${short(ry)} 0 0 1 ${short(toX)} ${short(toY)}` : "";
  return [
    `M${short(x + tl[0])} ${short(y)}`,
    `H${short(x + width - tr[0])}`,
    arc(tr, x + width, y + tr[1]),
    `V${short(y + height - br[1])}`,
    arc(br, x + width - br[0], y + height),
    `H${short(x + bl[0])}`,
    arc(bl, x, y + height - bl[1]),
    `V${short(y + tl[1])}`,
    arc(tl, x + tl[0], y),
    "Z",
  ]
    .filter(Boolean)
    .join("");
};

export const ellipseData = (cx: number, cy: number, rx: number, ry: number): string =>
  `M${short(cx - rx)} ${short(cy)}A${short(rx)} ${short(ry)} 0 1 0 ${short(cx + rx)} ${short(cy)}A${short(rx)} ${short(ry)} 0 1 0 ${short(cx - rx)} ${short(cy)}Z`;

const pointsData = (points: string) => {
  const n = numbersIn(points);
  if (n.length < 6) return null;
  let d = `M${n[0]} ${n[1]}`;
  for (let i = 2; i + 1 < n.length; i += 2) d += `L${n[i]} ${n[i + 1]}`;
  return `${d}Z`;
};

/** What a shape is, as path data in its own coordinates; null for one with no area. */
export const outlineData = (node: ScreenNode): string | null => {
  switch (node.tag) {
    case "rect":
      return rectData(node);
    case "circle": {
      const r = attribute(node, "r");
      return r > 0 ? ellipseData(attribute(node, "cx"), attribute(node, "cy"), r, r) : null;
    }
    case "ellipse": {
      const rx = attribute(node, "rx");
      const ry = attribute(node, "ry");
      return rx > 0 && ry > 0
        ? ellipseData(attribute(node, "cx"), attribute(node, "cy"), rx, ry)
        : null;
    }
    case "polygon":
    case "polyline":
      return pointsData(node.attributes.get("points") ?? "");
    case "path":
      return node.attributes.get("d") ?? null;
    default:
      return null;
  }
};

const fillRuleOf = (node: ScreenNode) =>
  /evenodd/u.test(`${node.attributes.get("fill-rule") ?? ""} ${node.attributes.get("style") ?? ""}`)
    ? FillRule.EvenOdd
    : FillRule.NonZero;

const OPERATION: Readonly<Record<JoinKind, PathBooleanOperation>> = {
  unite: PathBooleanOperation.Union,
  subtract: PathBooleanOperation.Difference,
  intersect: PathBooleanOperation.Intersection,
  exclude: PathBooleanOperation.Exclusion,
};

/** Each part's own extra matrix, in its join's space: a part being dragged or resized. */
export type PartsMoved = ReadonlyMap<NodeId, Matrix>;

/** A part as segments in its join's space; null for one that draws no area. */
const partSegments = (
  tree: ScreenTree,
  node: ScreenNode,
  outer: Matrix,
  moved: PartsMoved,
): { segments: Segment[]; rule: FillRule } | null => {
  const matrix = multiply(
    moved.get(node.id) ?? NO_TRANSFORM,
    multiply(outer, readTransform(node.attributes.get("transform"))),
  );
  if (joinKindOf(node) !== null) {
    const paths = joinedPaths(tree, node, moved, matrix);
    return paths === null ? null : { segments: paths.flat(), rule: FillRule.NonZero };
  }
  if (node.tag === "g") {
    // A group of shapes is the area they cover together.
    const inputs = node.children.flatMap((child) => {
      const part = tree.nodes.get(child);
      const found = part === undefined ? null : partSegments(tree, part, matrix, moved);
      return found === null ? [] : [{ path: found.segments, fillRule: found.rule }];
    });
    if (inputs.length === 0) return null;
    const united = new PathBoolean(inputs).get(PathBooleanOperation.Union);
    return { segments: united.flat(), rule: FillRule.NonZero };
  }
  const d = outlineData(node);
  const segments = d === null ? null : segmentsOf(d);
  return segments === null || segments.length === 0
    ? null
    : { segments: mapped(matrix, segments), rule: fillRuleOf(node) };
};

/** The outline's paths in the join's own space, or with `outer` the space around it. */
const joinedPaths = (
  tree: ScreenTree,
  join: ScreenNode,
  moved: PartsMoved,
  outer: Matrix = NO_TRANSFORM,
): Path[] | null => {
  const kind = joinKindOf(join);
  if (kind === null) return null;
  const inputs = joinPartsOf(tree, join).flatMap((id) => {
    const part = tree.nodes.get(id);
    const found = part === undefined ? null : partSegments(tree, part, outer, moved);
    return found === null ? [] : [{ path: found.segments, fillRule: found.rule }];
  });
  if (inputs.length === 0) return [];
  try {
    return new PathBoolean(inputs).get(OPERATION[kind]);
  } catch {
    return null;
  }
};

/** Segments as path data: a subpath that comes back to where it began is closed. */
const writePaths = (paths: ReadonlyArray<Path>): string => {
  let out = "";
  for (const path of paths) {
    let first: Vector | null = null;
    let last: Vector | null = null;
    let open: string[] = [];
    const flush = () => {
      if (first !== null && last !== null && near(first, last)) {
        if (open.at(-1)?.startsWith("L")) open = open.slice(0, -1);
        open.push("Z");
      }
      out += open.join("");
      open = [];
    };
    for (const segment of path) {
      if (last === null || !near(startOf(segment), last)) {
        flush();
        first = startOf(segment);
        open.push(`M${short(first[0])} ${short(first[1])}`);
      }
      const p = (v: readonly [number, number]) => `${short(v[0])} ${short(v[1])}`;
      switch (segment[0]) {
        case "L":
          open.push(`L${p(segment[2])}`);
          break;
        case "Q":
          open.push(`Q${p(segment[2])} ${p(segment[3])}`);
          break;
        case "C":
          open.push(`C${p(segment[2])} ${p(segment[3])} ${p(segment[4])}`);
          break;
        case "A":
          open.push(
            `A${short(segment[2])} ${short(segment[3])} ${short(segment[4])} ${segment[5] ? 1 : 0} ${segment[6] ? 1 : 0} ${p(segment[7])}`,
          );
          break;
      }
      last = endOf(segment);
    }
    flush();
  }
  return out;
};

/**
 * A joined shape's outline as path data, from its parts as they stand (and, while a hand moves
 * some, with `moved`); null where the parts cannot be read.
 */
export const joinedPathData = (
  tree: ScreenTree,
  join: ScreenNode,
  moved: PartsMoved = new Map(),
): string | null => {
  const paths = joinedPaths(tree, join, moved);
  return paths === null ? null : writePaths(paths);
};

/** Path data moved by a matrix, written again. */
export const transformPathData = (d: string, matrix: Matrix): string | null => {
  const segments = segmentsOfOpen(d);
  return segments === null ? null : writePaths([mapped(matrix, segments)]);
};

/** Path data as segments, open subpaths left open (a line that is a line). */
const segmentsOfOpen = (d: string): Segment[] | null => {
  try {
    return pathFromPathData(d);
  } catch {
    return null;
  }
};

/** The box around path data; null for none. */
export const pathDataBox = (d: string): Box | null => {
  const segments = segmentsOfOpen(d);
  if (segments === null || segments.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const segment of segments) {
    const box = pathSegmentBoundingBox(segment);
    left = Math.min(left, box.left);
    top = Math.min(top, box.top);
    right = Math.max(right, box.right);
    bottom = Math.max(bottom, box.bottom);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
};

/** The box a part covers in its join's space (its own transform applied); null for none. */
export const partBox = (
  tree: ScreenTree,
  part: ScreenNode,
  moved: PartsMoved = new Map(),
): Box | null => {
  const found = partSegments(tree, part, NO_TRANSFORM, moved);
  return found === null ? null : pathDataBox(writePaths([found.segments]));
};

/**
 * The writes that make every joined shape of a screen's text draw what its parts make: its
 * outline's `d` where it says otherwise. None where all stand true.
 */
export const rejoinEdits = (text: string): ReadonlyArray<ScreenEdit> => {
  if (!text.includes("data-join")) return [];
  const { tree } = readScreenSource(text);
  const edits: ScreenEdit[] = [];
  for (const node of tree.nodes.values()) {
    if (joinKindOf(node) === null) continue;
    const outline = node.children.map((id) => tree.nodes.get(id)).find(isJoinedOutline);
    if (outline === undefined) continue;
    const d = joinedPathData(tree, node);
    if (d === null || d === (outline.attributes.get("d") ?? "")) continue;
    edits.push({ kind: "attribute", nodes: [outline.id], name: "d", value: d });
  }
  return edits;
};

/**
 * A screen's text with every joined shape drawing what its parts make: for a page drawn from the
 * file where no canvas computed the outline since the parts last changed.
 */
export const rejoinedText = (text: string): string => {
  let out = text;
  for (const edit of rejoinEdits(text)) out = applyEdit(out, edit)?.text ?? out;
  return out;
};

// ── Moving and sizing a part ───────────────────────────────────────────────────────────────────

const attributeEditOf = (node: ScreenNode, name: string, value: string | null): ScreenEdit => ({
  kind: "attribute",
  nodes: [node.id],
  name,
  value,
});

/** A single `rotate(a cx cy)`: its angle and centre, which a move carries along. */
const lonelyRotation = (text: string | undefined) => {
  const match =
    /^\s*rotate\(\s*(-?[\d.e+-]+)(?:[\s,]+(-?[\d.e+-]+)[\s,]+(-?[\d.e+-]+))?\s*\)\s*$/u.exec(
      text ?? "",
    );
  return match
    ? { angle: Number(match[1]), cx: Number(match[2] ?? 0), cy: Number(match[3] ?? 0) }
    : null;
};

/**
 * The writes that put a shape through `matrix` in its parent's space: a move or an even resize
 * changes its own numbers (a rectangle's `x` and `width`, a path's points), as a person would
 * write them; anything else (a turned shape stretched) composes its `transform`.
 */
export const reshapeEdits = (node: ScreenNode, matrix: Matrix): ReadonlyArray<ScreenEdit> => {
  const [a, b, c, d, e, f] = matrix;
  const own = node.attributes.get("transform");
  const axes = b === 0 && c === 0 && a > 0 && d > 0;
  const moveOnly = axes && Math.abs(a - 1) < 1e-9 && Math.abs(d - 1) < 1e-9;
  const rotation = lonelyRotation(own);
  // A turned shape moves with its centre of turning; any other transform takes the matrix.
  if (own !== undefined && own.trim() !== "" && !(moveOnly && rotation !== null)) {
    return [
      attributeEditOf(node, "transform", writeTransform(multiply(matrix, readTransform(own)))),
    ];
  }
  const edits: ScreenEdit[] = [];
  if (rotation !== null) {
    edits.push(
      attributeEditOf(
        node,
        "transform",
        `rotate(${short(rotation.angle)} ${short(rotation.cx + e)} ${short(rotation.cy + f)})`,
      ),
    );
  }
  const number = (name: string) => attribute(node, name);
  const set = (name: string, value: number) =>
    edits.push(attributeEditOf(node, name, short(value)));
  if (axes) {
    switch (node.tag) {
      case "rect":
      case "image":
      case "use":
      case "foreignobject":
        set("x", a * number("x") + e);
        set("y", d * number("y") + f);
        if (node.attributes.has("width")) set("width", a * number("width"));
        if (node.attributes.has("height")) set("height", d * number("height"));
        return edits;
      case "ellipse":
        set("cx", a * number("cx") + e);
        set("cy", d * number("cy") + f);
        set("rx", a * number("rx"));
        set("ry", d * number("ry"));
        return edits;
      case "circle":
        if (Math.abs(a - d) > 1e-9) break;
        set("cx", a * number("cx") + e);
        set("cy", d * number("cy") + f);
        set("r", a * number("r"));
        return edits;
      case "line":
        set("x1", a * number("x1") + e);
        set("y1", d * number("y1") + f);
        set("x2", a * number("x2") + e);
        set("y2", d * number("y2") + f);
        return edits;
    }
  }
  if (node.tag === "polygon" || node.tag === "polyline") {
    const n = numbersIn(node.attributes.get("points") ?? "");
    const points: string[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) {
      const [x, y] = apply(matrix, [n[i]!, n[i + 1]!]);
      points.push(`${short(x)},${short(y)}`);
    }
    return [...edits, attributeEditOf(node, "points", points.join(" "))];
  }
  if (node.tag === "path") {
    const moved = transformPathData(node.attributes.get("d") ?? "", matrix);
    if (moved !== null) return [...edits, attributeEditOf(node, "d", moved)];
  }
  return [attributeEditOf(node, "transform", writeTransform(multiply(matrix, readTransform(own))))];
};
