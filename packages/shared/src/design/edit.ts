/**
 * Hand edits written into a screen's own text. An edit changes the bytes it must and no others:
 * the file stays the agent's, with its own indentation, quotes, comments and order.
 *
 * A style goes where the element's look already lives: into its Tailwind classes when it has any
 * (or the file writes its looks in Tailwind), else into its `style`.
 */
import type { DesignAmong } from "@t3tools/contracts";
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";

import type {
  AppliedEdit,
  NodeId,
  ScreenEdit,
  ScreenNode,
  ScreenTree,
  TextRange,
  WordRun,
} from "./model.ts";
import { dedent } from "./parts.ts";
import {
  INLINE_ELEMENTS,
  isElement,
  keepsBlanks,
  readScreenSource,
  readViewport,
  VOID_ELEMENTS,
  type ScreenSource,
  writesWords,
} from "./tree.ts";
import {
  probesFor,
  splitVariants,
  tailwindClasses,
  utilitiesFor,
  valueOfUtility,
  type TailwindClasses,
} from "./utilities.ts";

type Element = DefaultTreeAdapterTypes.Element;

/**
 * null when the edit names an element the text does not have, or would put one inside itself.
 * `theme` is the design's `theme.css`: its names (`text-huge`, `rounded-card`) tell which classes
 * set what.
 */
export const applyEdit = (
  text: string,
  edit: ScreenEdit,
  theme: string | null = null,
  /** The text as read already (`readScreenSource`), where the caller holds it: read once. */
  read: ScreenSource = readScreenSource(text),
): AppliedEdit | null => {
  const source = read;
  const context: Context = { text, source, tree: source.tree, theme, unit: null };
  switch (edit.kind) {
    case "style":
      return finish(context, styleEdit(context, edit.nodes, edit.set, edit.when), () => [
        ...edit.nodes,
      ]);
    case "attribute":
      return finish(context, attributeEdit(context, edit.nodes, edit.name, edit.value), () => [
        ...edit.nodes,
      ]);
    case "words":
      return finish(context, wordsEdit(context, edit.node, edit.runs, edit.made), () => [
        edit.node,
      ]);
    case "head":
      return finish(context, headEdit(context, edit), () => []);
    case "insert":
      return structural(context, insertEdit(context, edit.parent, edit.index, edit.html));
    case "remove":
      return finish(context, removeEdit(context, edit.nodes), () => []);
    case "move":
      if (standsAt(context, edit.nodes, edit.parent, edit.index))
        return { text, selection: [...edit.nodes] };
      return structural(context, moveEdit(context, edit.nodes, edit.parent, edit.index));
    case "duplicate":
      return structural(context, duplicateEdit(context, edit.nodes));
    case "wrap":
      return structural(context, wrapEdit(context, edit.nodes, edit.style));
    case "unwrap":
      return structural(context, unwrapEdit(context, edit.node));
  }
};

interface Context {
  readonly text: string;
  readonly source: ScreenSource;
  readonly tree: ScreenSource["tree"];
  readonly theme: string | null;
  /** The file's own indentation step, found when first needed. */
  unit: string | null;
}

/** Bytes `[from, to)` of the text replaced by `insert`. */
export interface Splice {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

/**
 * A structural edit's splices, and which of them hold what stands selected after it, with the
 * parent (in the old text) its elements must have in the new one.
 */
interface Placed {
  readonly splices: ReadonlyArray<Splice>;
  readonly selected: ReadonlyArray<readonly [splice: number, parent: NodeId]>;
}

const finish = (
  context: Context,
  splices: ReadonlyArray<Splice> | null,
  selection: () => NodeId[],
): AppliedEdit | null => {
  if (splices === null) return null;
  const applied = applySplices(context.text, splices);
  return applied && { text: applied.text, selection: selection() };
};

/**
 * After an edit that changes the tree's shape, the selection is read again from the new text. An
 * edit HTML would undo by itself (a `<ul>` put in a `<p>` closes the `<p>`) is refused.
 */
const structural = (context: Context, placed: Placed | null): AppliedEdit | null => {
  if (placed === null) return null;
  const applied = applySplices(context.text, placed.splices);
  if (!applied) return null;
  // Read as the page was read: the same reading the canvas makes of the new text, handed on.
  const source = readScreenSource(applied.text, context.source.words.reading);
  const after = source.tree;
  const selection: NodeId[] = [];
  for (const [index, parentId] of placed.selected) {
    const splice = placed.splices[index]!;
    const from = applied.starts[index]!;
    const top = topNodesIn(after, from, from + splice.insert.length);
    const parent = context.tree.nodes.get(parentId)!;
    const expected = parent.parent === null ? null : shifted(placed.splices, parent.startTag[0]);
    for (const id of top) {
      const now = after.nodes.get(after.nodes.get(id)!.parent ?? "")!;
      if (expected === null ? now.parent !== null : now.startTag[0] !== expected) return null;
    }
    selection.push(...top);
  }
  return { text: applied.text, selection, source };
};

/** Where an offset of the old text stands in the new one. */
const shifted = (splices: ReadonlyArray<Splice>, offset: number) =>
  splices.reduce(
    (at, splice) =>
      splice.to <= offset && splice.from <= offset
        ? at + splice.insert.length - (splice.to - splice.from)
        : at,
    offset,
  );

const topNodesIn = (tree: ScreenSource["tree"], from: number, to: number): NodeId[] => {
  const inside = (node: ScreenNode | undefined) =>
    node !== undefined &&
    node.range[0] >= from &&
    node.range[0] < to &&
    node.startTag[1] > node.startTag[0];
  const found: NodeId[] = [];
  for (const node of tree.nodes.values()) {
    if (inside(node) && !inside(node.parent === null ? undefined : tree.nodes.get(node.parent)))
      found.push(node.id);
  }
  return found;
};

/** Splices that do not overlap, applied in one pass. */
const applySplices = (
  text: string,
  splices: ReadonlyArray<Splice>,
): { text: string; starts: number[] } | null => {
  const order = splices
    .map((splice, index) => ({ splice, index }))
    .toSorted(
      (a, b) => a.splice.from - b.splice.from || a.splice.to - b.splice.to || a.index - b.index,
    );
  const starts: number[] = Array.from({ length: splices.length }, () => 0);
  let out = "";
  let cursor = 0;
  for (const { splice, index } of order) {
    if (splice.from < cursor || splice.to < splice.from) return null;
    out += text.slice(cursor, splice.from);
    starts[index] = out.length;
    out += splice.insert;
    cursor = splice.to;
  }
  return { text: out + text.slice(cursor), starts };
};

// --- Lines and indentation ---------------------------------------------------------------------

const lineStart = (text: string, offset: number) => text.lastIndexOf("\n", offset - 1) + 1;

const lineEnd = (text: string, offset: number) => {
  const at = text.indexOf("\n", offset);
  return at < 0 ? text.length : at;
};

/** The indentation before `offset` when nothing else stands before it on its line. */
const indentBefore = (text: string, offset: number): string | null => {
  const before = text.slice(lineStart(text, offset), offset);
  return /^[ \t]*$/.test(before) ? before : null;
};

/** Whether a range stands on lines of its own. */
const ownLines = (text: string, range: TextRange) =>
  indentBefore(text, range[0]) !== null &&
  /^[ \t]*$/.test(text.slice(range[1], lineEnd(text, range[1])));

/** The indentation of the line `offset` stands on. */
const lineIndent = (text: string, offset: number) =>
  /^[ \t]*/.exec(text.slice(lineStart(text, offset)))![0];

/** The file's own indentation step: what a child on its own line adds to its parent's. */
const indentUnit = (context: Context): string => {
  if (context.unit !== null) return context.unit;
  const { text, tree } = context;
  for (const node of tree.nodes.values()) {
    if (node.parent === null || !ownLines(text, node.range)) continue;
    const parent = tree.nodes.get(node.parent)!;
    if (parent.startTag[0] === parent.startTag[1]) continue;
    const inner = lineIndent(text, node.range[0]);
    const outer = lineIndent(text, parent.range[0]);
    if (inner.length > outer.length && inner.startsWith(outer)) {
      context.unit = inner.slice(outer.length);
      return context.unit;
    }
  }
  context.unit = "  ";
  return context.unit;
};

/** Lines after the first get `indent` before them; the first stands where it is put. */
const indentLines = (html: string, indent: string) =>
  html
    .split("\n")
    .map((line, index) => (index === 0 || line === "" ? line : `${indent}${line}`))
    .join("\n");

/** A node's text as a block of its own: its first line's indentation counted, then taken away. */
const nodeBlock = (text: string, node: ScreenNode) => {
  const indent = indentBefore(text, node.range[0]) ?? lineIndent(text, node.range[0]);
  return dedent(indent + text.slice(node.range[0], node.range[1]));
};

const contentOf = (node: ScreenNode): TextRange => [
  node.startTag[1],
  node.endTag ? node.endTag[0] : node.range[1],
];

const canHold = (node: ScreenNode) =>
  !VOID_ELEMENTS.has(node.tag) &&
  (node.endTag !== null ||
    node.range[1] > node.startTag[1] ||
    node.startTag[0] === node.startTag[1]);

const isAncestor = (tree: ScreenSource["tree"], ancestor: NodeId, node: NodeId) => {
  let at = tree.nodes.get(node)?.parent ?? null;
  while (at !== null) {
    if (at === ancestor) return true;
    at = tree.nodes.get(at)?.parent ?? null;
  }
  return false;
};

/**
 * The nodes named, each once, without any whose ancestor is also named, in reading order: what an
 * edit of several things acts on, whatever order they were picked in. Null: one is not there.
 */
export const outermostOf = (
  tree: ScreenTree,
  ids: ReadonlyArray<NodeId>,
): ReadonlyArray<NodeId> | null => {
  const unique = [...new Set(ids)];
  if (unique.some((id) => !tree.nodes.has(id))) return null;
  return unique
    .filter((id) => !unique.some((other) => other !== id && isAncestor(tree, other, id)))
    .toSorted((a, b) => tree.nodes.get(a)!.range[0] - tree.nodes.get(b)!.range[0]);
};

const outermost = (context: Context, ids: ReadonlyArray<NodeId>): ScreenNode[] | null =>
  outermostOf(context.tree, ids)?.map((id) => context.tree.nodes.get(id)!) ?? null;

// --- Removing and placing ----------------------------------------------------------------------

/**
 * What taking nodes out removes: their lines when they stand on lines of their own, else their
 * bytes. Siblings with only white space between them go as one.
 */
const removals = (context: Context, nodes: ReadonlyArray<ScreenNode>): Splice[] => {
  const { text } = context;
  const groups: Array<[number, number]> = [];
  for (const node of nodes) {
    const last = groups.at(-1);
    if (last && /^\s*$/.test(text.slice(last[1], node.range[0]))) last[1] = node.range[1];
    else groups.push([node.range[0], node.range[1]]);
  }
  return groups.map(([from, to]) => {
    if (ownLines(text, [from, to])) {
      const start = lineStart(text, from);
      const end = lineEnd(text, to);
      if (end < text.length) return { from: start, to: end + 1, insert: "" };
      return { from: Math.max(0, start - 1), to: end, insert: "" };
    }
    let start = from;
    if (/[ \t]/.test(text.charAt(from - 1)) && /\s/.test(text.charAt(to) || "\n")) {
      while (start > 0 && /[ \t]/.test(text.charAt(start - 1))) start--;
      if (indentBefore(text, start) !== null && start === lineStart(text, start)) start = from;
    }
    return { from: start, to, insert: "" };
  });
};

/**
 * Where html goes as the `index`th of `siblings` in `parent`: on a line of its own when the
 * siblings stand on theirs, inline when they do not. `html` is a block: dedented, no blank ends.
 */
const placement = (
  context: Context,
  parent: ScreenNode,
  siblings: ReadonlyArray<ScreenNode>,
  index: number,
  html: string,
): Splice => {
  const { text } = context;
  const at = Math.max(0, Math.min(index, siblings.length));
  const anchor = siblings[at];
  if (anchor) {
    if (ownLines(text, anchor.range)) {
      const indent = indentBefore(text, anchor.range[0])!;
      const start = lineStart(text, anchor.range[0]);
      return { from: start, to: start, insert: `${indent}${indentLines(html, indent)}\n` };
    }
    return { from: anchor.range[0], to: anchor.range[0], insert: html };
  }
  const last = siblings.at(-1);
  if (last) {
    if (ownLines(text, last.range)) {
      const indent = indentBefore(text, last.range[0])!;
      return {
        from: last.range[1],
        to: last.range[1],
        insert: `\n${indent}${indentLines(html, indent)}`,
      };
    }
    return { from: last.range[1], to: last.range[1], insert: html };
  }
  const [from, to] = contentOf(parent);
  const inner = text.slice(from, to);
  if (parent.startTag[0] === parent.startTag[1]) {
    // The body HTML assumes: the content is the file itself.
    const separator = from > 0 && text.charAt(from - 1) !== "\n" ? "\n" : "";
    return { from, to: from, insert: `${separator}${html}` };
  }
  if (inner.trim() === "" && inner.includes("\n")) {
    const indent = lineIndent(text, parent.range[0]) + indentUnit(context);
    return { from, to: from, insert: `\n${indent}${indentLines(html, indent)}` };
  }
  const end = to - (/\s*$/.exec(inner)?.[0].length ?? 0);
  return { from: end, to: end, insert: html };
};

/** A node's element children, as nodes. */
const childrenOf = (context: Context, node: ScreenNode) =>
  node.children.map((id) => context.tree.nodes.get(id)!);

/**
 * HTML to put into the file, as a block. Text whose elements HTML would close or move by itself
 * (`<div>` left open, `<x-icon />`) is written out whole, so it cannot swallow what follows it.
 */
/** A drawing's element, the place SVG's own markup is read in (`<stop/>` closes itself there). */
const IN_DRAWING = parseFragment("<svg></svg>").childNodes[0] as DefaultTreeAdapterTypes.Element;

/** SVG's own elements, which HTML has none of: a piece that opens with one goes into a drawing. */
const DRAWN = new Set([
  "circle",
  "clippath",
  "defs",
  "ellipse",
  "g",
  "line",
  "lineargradient",
  "marker",
  "mask",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialgradient",
  "rect",
  "stop",
  "symbol",
  "text",
  "textpath",
  "tspan",
  "use",
]);

/**
 * Whether a piece read by itself (an op's html) is a drawing's: it opens with one of SVG's own
 * elements, so it is read as SVG wherever it is read, as the page reads it (`<path/>` closes
 * itself there).
 */
export const drawnPiece = (html: string): boolean => {
  const tag = /^\s*<([a-z][\w-]*)/iu.exec(html)?.[1]?.toLowerCase();
  return tag !== undefined && (DRAWN.has(tag) || tag.startsWith("fe"));
};

/** `inDrawing`: it goes into a drawing, where it is read as SVG, as the page will read it. */
export const blockOf = (raw: string, inDrawing = drawnPiece(raw)): string => {
  // A part's instance written as `<x-icon />` is closed, as its writer meant.
  const html = raw.replace(
    /<(x-[\w-]+)((?:\s+[^\s/>=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/>/g,
    "<$1$2></$1>",
  );
  const fragment = inDrawing
    ? parseFragment(IN_DRAWING, html, { sourceCodeLocationInfo: true })
    : parseFragment(html, { sourceCodeLocationInfo: true });
  let closed = true;
  const check = (parent: DefaultTreeAdapterTypes.ParentNode) => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      const location = child.sourceCodeLocation;
      if (!location?.startTag) closed = false;
      else if (
        !VOID_ELEMENTS.has(child.tagName) &&
        child.namespaceURI === "http://www.w3.org/1999/xhtml" &&
        !location.endTag
      ) {
        closed = false;
      }
      check(child);
    }
  };
  check(fragment);
  const written = closed ? html : serialize(fragment);
  return dedent(written.replace(/^(?:[ \t]*\n)+/, "").trimEnd());
};

/** Whether an element is a drawing or stands in one. */
const inDrawing = (tree: Context["tree"], node: ScreenNode): boolean => {
  for (
    let at: ScreenNode | undefined = node;
    at;
    at = at.parent ? tree.nodes.get(at.parent) : undefined
  )
    if (at.tag.toLowerCase() === "svg") return true;
  return false;
};

const insertEdit = (
  context: Context,
  parentId: NodeId,
  index: number,
  html: string,
): Placed | null => {
  const parent = context.tree.nodes.get(parentId);
  if (!parent || !canHold(parent)) return null;
  const block = blockOf(html, inDrawing(context.tree, parent));
  if (block === "") return null;
  return {
    splices: [placement(context, parent, childrenOf(context, parent), index, block)],
    selected: [[0, parentId]],
  };
};

const removeEdit = (context: Context, ids: ReadonlyArray<NodeId>): Splice[] | null => {
  const nodes = outermost(context, ids);
  if (!nodes || nodes.some((node) => node.parent === null)) return null;
  return removals(context, nodes);
};

const moveEdit = (
  context: Context,
  ids: ReadonlyArray<NodeId>,
  parentId: NodeId,
  index: number,
): Placed | null => {
  const nodes = outermost(context, ids);
  const parent = context.tree.nodes.get(parentId);
  if (!nodes || nodes.length === 0 || !parent || !canHold(parent)) return null;
  if (
    nodes.some(
      (node) =>
        node.parent === null || node.id === parentId || isAncestor(context.tree, node.id, parentId),
    )
  ) {
    return null;
  }
  const moving = new Set(nodes.map((node) => node.id));
  const staying = childrenOf(context, parent).filter((node) => !moving.has(node.id));
  const block = nodes
    .map((node) => nodeBlock(context.text, node))
    .join(staying.length > 0 && !ownLines(context.text, staying[0]!.range) ? "" : "\n");
  const place = placement(context, parent, staying, stayingIndex(parent, moving, index), block);
  const out = removals(context, nodes);
  // A move into the gap a removal leaves puts the block where the removed text was.
  return { splices: [...out, place], selected: [[out.length, parentId]] };
};

/**
 * A move's gap (among the parent's children as they stand before it) as a place among the
 * children that stay: in A B C D, A to 2 goes between B and C.
 */
const stayingIndex = (parent: ScreenNode, moving: ReadonlySet<NodeId>, gap: number) => {
  const at = Math.max(0, Math.min(gap, parent.children.length));
  return at - parent.children.slice(0, at).filter((id) => moving.has(id)).length;
};

/** Whether a move would leave the parent's children as they are: it then changes nothing. */
const standsAt = (context: Context, ids: ReadonlyArray<NodeId>, parentId: NodeId, gap: number) => {
  const parent = context.tree.nodes.get(parentId);
  const nodes = outermost(context, ids);
  if (!parent || !nodes || nodes.length === 0) return false;
  const moving = new Set(nodes.map((node) => node.id));
  if (nodes.some((node) => node.parent !== parentId)) return false;
  const staying = parent.children.filter((id) => !moving.has(id));
  staying.splice(stayingIndex(parent, moving, gap), 0, ...nodes.map((node) => node.id));
  return staying.every((id, index) => parent.children[index] === id);
};

const duplicateEdit = (context: Context, ids: ReadonlyArray<NodeId>): Placed | null => {
  const nodes = outermost(context, ids);
  if (!nodes || nodes.length === 0 || nodes.some((node) => node.parent === null)) return null;
  const { text } = context;
  const splices = nodes.map((node): Splice => {
    const copy = text.slice(node.range[0], node.range[1]);
    if (ownLines(text, node.range)) {
      return {
        from: node.range[1],
        to: node.range[1],
        insert: `\n${indentBefore(text, node.range[0])}${copy}`,
      };
    }
    return { from: node.range[1], to: node.range[1], insert: copy };
  });
  return { splices, selected: nodes.map((node, index) => [index, node.parent!] as const) };
};

/** Elements in which a `div` would close its parent: the wrapper is then a `span`. */
const PHRASING_PARENTS = new Set([
  "p",
  "span",
  "a",
  "button",
  "label",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "em",
  "strong",
  "b",
  "i",
  "small",
  "code",
]);

const wrapEdit = (
  context: Context,
  ids: ReadonlyArray<NodeId>,
  style: Readonly<Record<string, string>>,
): Placed | null => {
  const nodes = outermost(context, ids);
  if (!nodes || nodes.length === 0) return null;
  const parentId = nodes[0]!.parent;
  if (parentId === null || nodes.some((node) => node.parent !== parentId)) return null;
  const { text } = context;
  const parent = context.tree.nodes.get(parentId)!;
  const first = nodes[0]!;
  const last = nodes.at(-1)!;
  const inSvg =
    context.source.elements.get(parentId)?.namespaceURI === "http://www.w3.org/2000/svg";
  const tag = inSvg ? "g" : PHRASING_PARENTS.has(parent.tag) ? "span" : "div";
  const attributes = Object.keys(style).length === 0 ? "" : ` ${wrapperLook(context, style)}`;
  const siblings = childrenOf(context, parent);
  const between = siblings.filter(
    (node) => node.range[0] > first.range[0] && node.range[0] < last.range[0],
  );
  const contiguous = between.every((node) => nodes.includes(node));
  const block = ownLines(text, [first.range[0], last.range[1]]);

  if (contiguous) {
    const inner = text.slice(first.range[0], last.range[1]);
    if (block) {
      const indent = indentBefore(text, first.range[0])!;
      const unit = indentUnit(context);
      const shifted = inner
        .split("\n")
        .map((line, index) => (index === 0 || line === "" ? line : `${unit}${line}`))
        .join("\n");
      const insert = `<${tag}${attributes}>\n${indent}${unit}${shifted}\n${indent}</${tag}>`;
      return {
        splices: [{ from: first.range[0], to: last.range[1], insert }],
        selected: [[0, parentId]],
      };
    }
    return {
      splices: [
        {
          from: first.range[0],
          to: last.range[1],
          insert: `<${tag}${attributes}>${inner}</${tag}>`,
        },
      ],
      selected: [[0, parentId]],
    };
  }
  const unit = indentUnit(context);
  const content = nodes.map((node) => nodeBlock(text, node)).join(block ? "\n" : "");
  const html = block
    ? `<${tag}${attributes}>\n${indentLines(`${unit}${indentLines(content, unit)}`, "")}\n</${tag}>`
    : `<${tag}${attributes}>${content}</${tag}>`;
  // The group stands where the first of them stood, in its place: a cut of the first with the
  // group put at its start would meet where the cut takes the blank before it (`removals`).
  const indent = ownLines(text, first.range) ? indentBefore(text, first.range[0])! : null;
  const place = {
    from: first.range[0],
    to: first.range[1],
    insert: indent === null ? html : indentLines(html, indent),
  };
  return { splices: [place, ...removals(context, nodes.slice(1))], selected: [[0, parentId]] };
};

/**
 * The runs of loose words straight inside an element, between the elements it holds, in order:
 * each the range of its words in the text, with whitespace around it that holds a line break left
 * outside. Blanks alone are none. An ungroup makes each its own `<span>` in its place
 * (`unwrapEdit`), and its ops put the same spans in (`editOps`): words never stand where no
 * element holds them, so no op could carry them.
 */
export const looseRuns = (
  text: string,
  nodes: ReadonlyMap<NodeId, ScreenNode>,
  id: NodeId,
): ReadonlyArray<TextRange> => {
  const node = nodes.get(id);
  if (!node) return [];
  const [start, end] = contentOf(node);
  const gaps: Array<TextRange> = [];
  let at = start;
  for (const child of node.children) {
    const range = nodes.get(child)?.range;
    if (range === undefined) continue;
    gaps.push([at, range[0]]);
    at = range[1];
  }
  gaps.push([at, end]);
  return gaps.flatMap(([from, to]): Array<TextRange> => {
    const gap = text.slice(from, to);
    if (gap.trim() === "") return [];
    const lead = /^\s*/.exec(gap)![0];
    const trail = /\s*$/.exec(gap)![0];
    return [
      [
        from + (lead.includes("\n") ? lead.length : 0),
        to - (trail.includes("\n") ? trail.length : 0),
      ],
    ];
  });
};

const unwrapEdit = (context: Context, id: NodeId): Placed | null => {
  const node = context.tree.nodes.get(id);
  if (!node || node.parent === null || !node.endTag) return null;
  // An `<svg>`'s shapes mean nothing outside it.
  const namespace = (id: NodeId) => context.source.elements.get(id)?.namespaceURI;
  if (namespace(node.id) !== namespace(node.parent)) return null;
  const { text } = context;
  const [from, to] = contentOf(node);
  // Loose words go out each in a `<span>` of its own, as its ops put them (`looseRuns`).
  let inner = "";
  let at = from;
  for (const [start, end] of looseRuns(text, context.tree.nodes, id)) {
    inner += `${text.slice(at, start)}<span>${text.slice(start, end)}</span>`;
    at = end;
  }
  inner += text.slice(at, to);
  if (ownLines(text, node.range) && /^[ \t]*\n/.test(inner) && /\n[ \t]*$/.test(inner)) {
    const indent = indentBefore(text, node.range[0])!;
    const body = inner.replace(/^[ \t]*\n/, "").replace(/\n[ \t]*$/, "");
    const lines = body.split("\n");
    const inset = Math.min(
      ...lines.filter((line) => line.trim() !== "").map((line) => /^[ \t]*/.exec(line)![0].length),
    );
    const drop = Math.max(0, inset - indent.length);
    const moved = lines
      .map((line) => line.slice(Math.min(drop, /^[ \t]*/.exec(line)![0].length)))
      .join("\n");
    const insert = moved.slice(indent.length);
    if (insert.trim() === "") return { splices: removals(context, [node]), selected: [] };
    return {
      splices: [{ from: node.range[0], to: node.range[1], insert }],
      selected: [[0, node.parent]],
    };
  }
  return {
    splices: [{ from: node.range[0], to: node.range[1], insert: inner }],
    selected: [[0, node.parent]],
  };
};

// --- Attributes --------------------------------------------------------------------------------

/** `&` is written as `&amp;` only where HTML would read it as a character reference. */
const escapeAmpersands = (value: string) =>
  value.replace(/&(?=#|[a-z0-9]+;|(?:amp|lt|gt|quot|nbsp|copy|reg)(?![a-z0-9=]))/gi, "&amp;");

const quoted = (value: string, quote: string) => {
  const escaped = escapeAmpersands(value);
  return quote === "'" ? escaped.replace(/'/g, "&#39;") : escaped.replace(/"/g, "&quot;");
};

/** The attribute changes of one node, each a splice inside its start tag. */
const attributeSplices = (
  context: Context,
  node: ScreenNode,
  patch: ReadonlyMap<string, string | null>,
): Splice[] | null =>
  startTagSplices(
    context.text,
    node,
    context.source.attributeRanges.get(node.id) ?? new Map<string, TextRange>(),
    patch,
  );

/**
 * The attribute changes of one start tag, each a splice of `text`: `ranges` are where its
 * attributes stand, by their lower-case name. What every writer of attributes writes.
 */
export const startTagSplices = (
  text: string,
  node: Pick<ScreenNode, "tag" | "startTag">,
  ranges: ReadonlyMap<string, TextRange>,
  patch: ReadonlyMap<string, string | null>,
): Splice[] | null => {
  for (const name of patch.keys()) if (!/^[^\s"'>/=]+$/.test(name)) return null;
  if (node.startTag[0] === node.startTag[1]) {
    // The body HTML assumes takes its attributes in a `<body>` tag of its own.
    const written = [...patch].filter((entry): entry is [string, string] => entry[1] !== null);
    if (written.length === 0) return [];
    const attributes = written
      .map(([name, value]) => (value === "" ? ` ${name}` : ` ${name}="${quoted(value, '"')}"`))
      .join("");
    return [{ from: node.startTag[0], to: node.startTag[0], insert: `<body${attributes}>` }];
  }
  const splices: Splice[] = [];
  const added: string[] = [];
  // A new attribute is quoted as the tag's others are.
  const tagQuote = /=\s*(["'])/.exec(text.slice(node.startTag[0], node.startTag[1]))?.[1] ?? '"';
  for (const [name, value] of patch) {
    const range = ranges.get(name.toLowerCase());
    if (!range) {
      if (value !== null)
        added.push(
          value === "" ? name : `${name}=${tagQuote}${quoted(value, tagQuote)}${tagQuote}`,
        );
      continue;
    }
    if (value === null) {
      let start = range[0];
      while (start > node.startTag[0] && /\s/.test(text.charAt(start - 1))) start--;
      splices.push({ from: start, to: range[1], insert: "" });
      continue;
    }
    const raw = text.slice(range[0], range[1]);
    const head = /^([^\s=]+)(\s*=\s*)?(["']?)/.exec(raw)!;
    if (head[2] === undefined) {
      if (value !== "")
        splices.push({ from: range[1], to: range[1], insert: `="${quoted(value, '"')}"` });
      continue;
    }
    const quote = head[3] ?? "";
    const valueFrom = range[0] + head[0].length;
    const valueTo = range[1] - quote.length;
    if (quote !== "") {
      splices.push({ from: valueFrom, to: valueTo, insert: quoted(value, quote) });
    } else if (/^[^\s"'=<>`&]+$/.test(value)) {
      splices.push({ from: valueFrom, to: valueTo, insert: value });
    } else {
      splices.push({ from: valueFrom, to: valueTo, insert: `"${quoted(value, '"')}"` });
    }
  }
  if (added.length > 0) {
    const ends = [...ranges.values()].map((range) => range[1]);
    const lastEnd = ends.length > 0 ? Math.max(...ends) : null;
    let at: number;
    let separator = " ";
    if (lastEnd === null) {
      // After the tag's name as the text writes it: a component's `<template>` reads as its body.
      const written = /^<([^\s/>]+)/.exec(text.slice(node.startTag[0]))?.[1] ?? node.tag;
      at = node.startTag[0] + 1 + written.length;
    } else {
      at = lastEnd;
      const lastStart = Math.max(
        ...[...ranges.values()].filter((range) => range[1] === lastEnd).map((range) => range[0]),
      );
      let gap = lastStart;
      while (gap > node.startTag[0] && /\s/.test(text.charAt(gap - 1))) gap--;
      const before = text.slice(gap, lastStart);
      if (before.includes("\n")) separator = before;
    }
    splices.push({
      from: at,
      to: at,
      insert: added.map((attribute) => `${separator}${attribute}`).join(""),
    });
  }
  return splices;
};

const attributeEdit = (
  context: Context,
  ids: ReadonlyArray<NodeId>,
  name: string,
  value: string | null,
): Splice[] | null => {
  const splices: Splice[] = [];
  for (const id of new Set(ids)) {
    const node = context.tree.nodes.get(id);
    if (!node) return null;
    const own = attributeSplices(context, node, new Map([[name, value]]));
    if (!own) return null;
    splices.push(...own);
  }
  return splices;
};

// --- Styles ------------------------------------------------------------------------------------

const styleEdit = (
  context: Context,
  ids: ReadonlyArray<NodeId>,
  set: Readonly<Record<string, string | null>>,
  when?: { readonly prop: string; readonly value: string },
): Splice[] | null => {
  const tailwind = tailwindClasses(context.theme);
  let fileTailwind: boolean | null = null;
  const writesTailwind = () =>
    (fileTailwind ??= [...context.tree.nodes.values()].some((node) =>
      (node.attributes.get("class") ?? "")
        .split(/\s+/)
        .some((token) => token !== "" && tailwind.isTailwindClass(token)),
    ));
  const splices: Splice[] = [];
  for (const id of new Set(ids)) {
    const node = context.tree.nodes.get(id);
    if (!node) return null;
    const patch = stylePatch(node.attributes, set, when, {
      tailwind,
      width: context.tree.head.width,
      writesTailwind,
    });
    const own = attributeSplices(context, node, patch);
    if (!own) return null;
    splices.push(...own);
  }
  return splices;
};

/**
 * What a style edit writes on one element, by its attributes: its `class` and `style` as they
 * change (null takes one away). `writesTailwind`: whether the file writes its looks in Tailwind,
 * asked only for an element with neither classes nor declarations.
 */
export const stylePatch = (
  attributes: ReadonlyMap<string, string>,
  set: Readonly<Record<string, string | null>>,
  when: { readonly prop: string; readonly value: string } | undefined,
  file: {
    readonly tailwind: TailwindClasses;
    readonly width: number;
    readonly writesTailwind: () => boolean;
  },
): Map<string, string | null> => {
  const { tailwind, width, writesTailwind } = file;
  const classes = attributes.get("class") ?? "";
  const style = attributes.get("style") ?? "";
  const tokens = classes.split(/\s+/).filter((token) => token !== "");
  // One variant's look is a class under its prop's state: on the element that carries the prop
  // (`data-variant="{variant}"`) its own, on one inside it its holder's.
  const state =
    when === undefined
      ? undefined
      : `${attributes.has(`data-${when.prop}`) ? "" : "in-"}data-[${when.prop}=${when.value}]:`;
  const useTailwind =
    state !== undefined ||
    tokens.some((token) => tailwind.isTailwindClass(token)) ||
    (style.trim() === "" && writesTailwind());
  const patch = new Map<string, string | null>();
  if (useTailwind && state !== undefined) {
    // The base and its inline declarations stay: they are every other variant's look.
    const nextClasses = editClasses(classes, set, tailwind, width, state);
    if (nextClasses !== classes) patch.set("class", nextClasses.trim() === "" ? null : nextClasses);
  } else if (useTailwind) {
    const nextClasses = editClasses(classes, set, tailwind, width);
    if (nextClasses !== classes) patch.set("class", nextClasses.trim() === "" ? null : nextClasses);
    // An inline declaration of the same property would win over the class.
    const cleared = editDeclarations(
      style,
      Object.fromEntries(Object.keys(set).map((property) => [property, null])),
    );
    if (cleared !== style)
      patch.set("style", cleared.replace(/[\s;]/g, "") === "" ? null : cleared);
  } else {
    const nextStyle = editDeclarations(style, set);
    if (nextStyle !== style)
      patch.set("style", nextStyle.replace(/[\s;]/g, "") === "" ? null : nextStyle);
  }
  return patch;
};

/**
 * What an element's own attributes set `property` to on a screen `width` wide, read back as
 * `stylePatch` writes it (`59px`, `absolute`): its declaration, else its strongest class there.
 * Null where they say nothing of it, or say it in a way read only by the page (a shorthand).
 */
export const writtenValue = (
  attributes: ReadonlyMap<string, string>,
  property: string,
  theme: string | null,
  width: number,
): string | null => {
  const tailwind = tailwindClasses(theme);
  const declarations = readDeclarations(attributes.get("style") ?? "");
  const own = declarations.get(property);
  if (own !== undefined) return own;
  if ([...declarations.keys()].some((each) => covers(each, property))) return null;
  // Two classes of one width that set it (two people's moves met in one class list): the page's
  // style sheet decides, not their order here.
  let strongest = -1;
  let found: string | null = null;
  for (const token of (attributes.get("class") ?? "").split(/\s+/)) {
    const { variants, utility } = splitVariants(token);
    const strength = utility === "" ? null : tailwind.widthStrength(variants, width);
    const sets = probesFor(property).some(
      (probe) => tailwind.isReplacedBy(utility, probe) || tailwind.isReplacedBy(probe, utility),
    );
    if (strength === null || !sets || strength < strongest) continue;
    found = strength === strongest ? null : utility;
    strongest = strength;
  }
  if (found === null) return null;
  const value = valueOfUtility(property, found, tailwind.lengths);
  if (value !== null) return value;
  // A free value of a class of it alone (`w-[120px]`, as a shape drawn by hand is written), never
  // of one that sets more (`inset-[4px]` for `left`): that value.
  const free = /-\[([^\]]+)\]$/u.exec(found)?.[1];
  const alone = probesFor(property).some(
    (probe) => tailwind.isReplacedBy(found, probe) && tailwind.isReplacedBy(probe, found),
  );
  return free !== undefined && alone ? free.replaceAll("_", " ") : null;
};

/** The look of a new container, written the way the file writes its looks. */
const wrapperLook = (context: Context, style: Readonly<Record<string, string>>) => {
  const tailwind = tailwindClasses(context.theme);
  const usesTailwind = [...context.tree.nodes.values()].some((node) =>
    (node.attributes.get("class") ?? "")
      .split(/\s+/)
      .some((token) => token !== "" && tailwind.isTailwindClass(token)),
  );
  if (usesTailwind)
    return `class="${quoted(editClasses("", style, tailwind, context.tree.head.width), '"')}"`;
  return `style="${quoted(editDeclarations("", style), '"')}"`;
};

/**
 * A class list with the properties set, as they show on a screen `width` wide. The value goes at
 * the strongest width the property is set at there (`md:p-12` on a desktop screen takes
 * `md:pl-5`), replacing the classes of that same width that set the same thing; classes of other
 * widths and of states (`hover:`) stay. A property taken away goes from every width that applies.
 * Under a `state` (`data-[variant=ghost]:`) it is written, and taken away, under that state alone.
 */
export const editClasses = (
  value: string,
  set: Readonly<Record<string, string | null>>,
  tailwind: TailwindClasses,
  width: number,
  state?: string,
): string => {
  const leading = /^\s*/.exec(value)![0];
  const trailing = value.length > leading.length ? /\s*$/.exec(value)![0] : "";
  let items: Array<{ separator: string; token: string }> = [];
  for (const match of value.matchAll(/(\s*)(\S+)/g))
    items.push({ separator: match[1]!, token: match[2]! });
  for (const [property, next] of Object.entries(set)) {
    const name = property.trim().toLowerCase();
    const plainUtilities = next === null ? [] : utilitiesFor(name, next, tailwind.lengths);
    const probes = next === null ? probesFor(name) : [...plainUtilities, `[${name}:x]`];
    const sets = (token: string) => {
      const { variants, utility } = splitVariants(token);
      const strength = tailwind.widthStrength(variants, width);
      // A shorthand sets it too: `md:p-12` sets padding-left.
      const covering = probesFor(name).some(
        (probe) => tailwind.isReplacedBy(utility, probe) || tailwind.isReplacedBy(probe, utility),
      );
      return strength !== null && covering ? { variants, strength } : null;
    };
    // The strongest width that sets the property here: the base when none does.
    let variants = state ?? "";
    let strongest = 0;
    for (const item of state === undefined ? items : []) {
      const found = sets(item.token);
      if (found && found.strength > strongest) ({ variants, strength: strongest } = found);
    }
    const utilities = plainUtilities.map((utility) => `${variants}${utility}`);
    const goes = (token: string) => {
      const split = splitVariants(token);
      // A text style stays when one of its values is set beside it: the text departs from it.
      if (split.variants === "" && tailwind.textStyles.has(split.utility)) return false;
      if (next === null && state !== undefined) {
        return (
          split.variants === state &&
          probes.some((probe) => tailwind.isReplacedBy(split.utility, probe))
        );
      }
      if (next === null) {
        const strength = tailwind.widthStrength(split.variants, width);
        return (
          strength !== null && probes.some((probe) => tailwind.isReplacedBy(split.utility, probe))
        );
      }
      return (
        split.variants === variants &&
        probes.some((probe) => tailwind.isReplacedBy(split.utility, probe))
      );
    };
    // What the element already says of it, written another way (`left-[240px]` for `left-60`): the
    // value set to what it is changes nothing.
    const going = items.filter((item) => goes(item.token)).map((item) => item.token);
    const said = (tokens: ReadonlyArray<string>) =>
      next !== null &&
      tokens.length > 0 &&
      tokens.length === utilities.length &&
      tokens.every((token) => {
        const split = splitVariants(token);
        if (split.variants !== variants) return false;
        const written = /^(?:[a-z-]+-\[(.+)\]|\[[a-z-]+:(.+)\])$/u.exec(split.utility);
        const value = (written?.[1] ?? written?.[2])?.replaceAll("_", " ");
        const plain =
          value === undefined ? [split.utility] : utilitiesFor(name, value, tailwind.lengths);
        return plain.length === 1 && utilities.includes(`${variants}${plain[0]!}`);
      });
    if (said(going)) continue;
    let at = -1;
    const kept: typeof items = [];
    for (const item of items) {
      if (goes(item.token)) {
        if (at < 0) at = kept.length;
      } else {
        kept.push(item);
      }
    }
    const fresh = utilities
      .filter((utility) => !kept.some((item) => item.token === utility))
      .map((token) => ({ separator: " ", token }));
    // The first utility takes the place of the first class that went, and its separator.
    if (at >= 0 && fresh[0])
      fresh[0].separator = items[items.indexOf(kept[at - 1]!) + 1]?.separator ?? " ";
    kept.splice(at < 0 ? kept.length : at, 0, ...fresh);
    items = kept;
  }
  const joined = items
    .map((item, index) => (index === 0 ? item.token : `${item.separator || " "}${item.token}`))
    .join("");
  return joined === "" ? "" : `${leading}${joined}${trailing}`;
};

/** Shorthands and the longhands they set. */
const SHORTHANDS: Record<string, RegExp> = {
  padding: /^padding-/,
  margin: /^margin-/,
  inset: /^(?:top|right|bottom|left|inset-)/,
  border: /^border-(?:top|right|bottom|left|inline|block|width|style|color)/,
  "border-width": /^border-(?:top|right|bottom|left)-width$/,
  "border-style": /^border-(?:top|right|bottom|left)-style$/,
  "border-color": /^border-(?:top|right|bottom|left)-color$/,
  "border-top": /^border-top-(?:width|style|color)$/,
  "border-right": /^border-right-(?:width|style|color)$/,
  "border-bottom": /^border-bottom-(?:width|style|color)$/,
  "border-left": /^border-left-(?:width|style|color)$/,
  "border-radius": /^border-(?:top|bottom)-(?:left|right)-radius$/,
  background: /^background-/,
  font: /^(?:font-|line-height$)/,
  gap: /^(?:row|column)-gap$/,
  flex: /^flex-(?:grow|shrink|basis)$/,
  overflow: /^overflow-[xy]$/,
  "text-decoration": /^text-decoration-/,
  outline: /^outline-/,
};

const covers = (shorthand: string, longhand: string) =>
  SHORTHANDS[shorthand]?.test(longhand) === true;

/**
 * A `style` attribute's text with the properties set: an existing declaration takes the new value
 * in place unless a later one would cover it; a new one comes last, written as the others are.
 */
/** An inline style's declarations by property, as the page applies them: the last one counts. */
export const readDeclarations = (value: string): ReadonlyMap<string, string> => {
  const declarations = new Map<string, string>();
  for (const chunk of splitTopLevel(value, ";")) {
    const found = /^\s*([\w-]+)\s*:([\s\S]*)$/.exec(chunk);
    if (found) declarations.set(found[1]!.toLowerCase(), found[2]!.trim());
  }
  return declarations;
};

export const editDeclarations = (
  value: string,
  set: Readonly<Record<string, string | null>>,
): string => {
  const chunks = splitTopLevel(value, ";");
  const propertyOf = (chunk: string) => /^\s*([\w-]+)\s*:/.exec(chunk)?.[1]?.toLowerCase() ?? null;
  for (const [rawProperty, next] of Object.entries(set)) {
    const property = rawProperty.trim().toLowerCase();
    const named = chunks.map((chunk, index) => ({ chunk, index, property: propertyOf(chunk) }));
    const same = named.filter((entry) => entry.property === property);
    const target = same.at(-1);
    const coveredLater =
      target !== undefined &&
      named.some(
        (entry) =>
          entry.index > target.index && entry.property !== null && covers(entry.property, property),
      );
    const drop = new Set(
      named
        .filter(
          (entry) =>
            entry.property !== null &&
            (entry.property === property || covers(property, entry.property)),
        )
        .filter((entry) => next === null || coveredLater || entry !== target)
        .map((entry) => entry.index),
    );
    let replaced = false;
    if (next !== null && target && !coveredLater) {
      chunks[target.index] = target.chunk.replace(
        /^(\s*[\w-]+\s*:\s*)([\s\S]*?)(\s*)$/,
        (_, head: string, _old: string, tail: string) => `${head}${next.trim()}${tail}`,
      );
      replaced = true;
    }
    for (const index of [...drop].toSorted((a, b) => b - a)) removeChunk(chunks, index);
    if (next !== null && !replaced) appendChunk(chunks, property, next.trim());
  }
  return chunks.join(";");
};

const removeChunk = (chunks: string[], index: number) => {
  if (chunks.length === 1) {
    chunks[0] = "";
    return;
  }
  const removed = chunks.splice(index, 1)[0]!;
  // The first declaration's own leading space stays with the text.
  if (index === 0 && chunks[0] !== undefined)
    chunks[0] = /^\s*/.exec(removed)![0] + chunks[0].replace(/^\s*/, "");
};

const appendChunk = (chunks: string[], property: string, value: string) => {
  const written = chunks.filter((chunk) => chunk.trim() !== "");
  if (written.length === 0) {
    chunks.splice(0, chunks.length, `${property}: ${value}`);
    return;
  }
  const sample = written[0]!;
  const colon = /^\s*[\w-]+(\s*:\s*)/.exec(sample)?.[1] ?? ": ";
  const space = written[1] !== undefined ? /^\s*/.exec(written[1])![0] || " " : " ";
  const chunk = `${space}${property}${colon}${value}`;
  if (chunks.at(-1)!.trim() === "") chunks.splice(chunks.length - 1, 0, chunk);
  else chunks.push(chunk);
};

/** Splits at `separator` where it stands outside brackets and quotes. */
const splitTopLevel = (value: string, separator: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index]!;
    if (quote) {
      if (char === quote && value[index - 1] !== "\\") quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (char === separator && depth === 0) {
      out.push(value.slice(start, index));
      start = index + 1;
    }
  }
  out.push(value.slice(start));
  return out;
};

// --- Text and head -----------------------------------------------------------------------------

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Words as the file writes them: escaped, a line break as `<br>`; where blanks are the words' own
 * (`kept`, `keepsBlanks`) a line break as it is.
 */
export const textHtml = (text: string, kept = false) =>
  kept ? escapeText(text) : text.split("\n").map(escapeText).join("<br>");

/** The page's own white space, as HTML counts it: a no-break space somebody typed is a word's. */
export const leadOf = (raw: string) => /^[ \t\n\f\r]*/u.exec(raw)![0];
export const trailOf = (raw: string) => /[ \t\n\f\r]*$/u.exec(raw)![0];
const blanksAsOne = (words: string) => words.replace(/[ \t\n\f\r]+/gu, " ");
/** Whether a node or one around it keeps its blanks (`keepsBlanks`). */
export const blanksKeptOn = (tree: ScreenTree, id: NodeId): boolean => {
  for (let at: NodeId | null = id; at !== null;) {
    const node = tree.nodes.get(at);
    if (node === undefined) return false;
    if (keepsBlanks(node.tag, node.attributes)) return true;
    at = node.parent;
  }
  return false;
};

/**
 * What a person typed in a typable element, written over what it held. Each inline element that
 * stays is written with its own start and end tag; words between the same two elements that read
 * as before keep their bytes (their line breaks, indentation and references); others are written
 * escaped. Only the bytes from the first change to the last move.
 */
/** The tag a start tag opens (`<strong>`: `strong`). */
export const tagOfStart = (start: string) => /^<([a-z][a-z0-9-]*)/u.exec(start)?.[1] ?? "span";

const wordsEdit = (
  context: Context,
  id: NodeId,
  runs: ReadonlyArray<WordRun>,
  made: Readonly<Record<NodeId, string>> = {},
): Splice[] | null => {
  const { text, tree, source } = context;
  const node = tree.nodes.get(id);
  if (!node || !writesWords(tree, id) || VOID_ELEMENTS.has(node.tag)) return null;
  // Its blanks and line breaks are its words': read and written as they are, no edges of layout.
  const kept = blanksKeptOn(tree, id);
  const inside = new Set<NodeId>();
  const gather = (at: NodeId) => {
    for (const child of tree.nodes.get(at)!.children) {
      inside.add(child);
      gather(child);
    }
  };
  gather(id);
  const used = new Set<NodeId>();

  /** The words and bytes between two neighbouring elements of a node's content, by those two. */
  const segmentsOf = (owner: ScreenNode) => {
    const [from, to] = contentOf(owner);
    const anchors = owner.children.map((child) => tree.nodes.get(child)!);
    const segments = new Map<string, { raw: string; words: string }>();
    let previous = "^";
    let start = from;
    const element = source.elements.get(owner.id);
    const wordsBetween = (a: number, b: number) =>
      (element?.childNodes ?? [])
        .filter(
          (child) =>
            child.nodeName === "#text" &&
            child.sourceCodeLocation !== undefined &&
            child.sourceCodeLocation !== null &&
            child.sourceCodeLocation.startOffset >= a &&
            child.sourceCodeLocation.endOffset <= b,
        )
        .map((child) => (child as DefaultTreeAdapterTypes.TextNode).value)
        .join("");
    for (const anchor of [...anchors, null]) {
      const end = anchor ? anchor.range[0] : to;
      segments.set(`${previous}|${anchor?.id ?? "$"}`, {
        raw: text.slice(start, end),
        words: wordsBetween(start, end),
      });
      if (anchor) {
        previous = anchor.id;
        start = anchor.range[1];
      }
    }
    return segments;
  };

  /** An element among the words, written: one that stands with its own tags, a new one anew. */
  const element = (run: Extract<WordRun, { node: NodeId }>): string | null => {
    if (used.has(run.node)) return null;
    used.add(run.node);
    const start = made[run.node];
    if (start !== undefined) {
      const inner = newly(run.runs);
      return inner === null ? null : `${start}${inner}</${tagOfStart(start)}>`;
    }
    if (!inside.has(run.node)) return null;
    const child = tree.nodes.get(run.node)!;
    if (
      run.kept === true ||
      (child.endTag === null &&
        (VOID_ELEMENTS.has(child.tag) || child.range[1] === child.startTag[1]))
    )
      return text.slice(child.range[0], child.range[1]);
    const inner = write(child, run.runs, false);
    if (inner === null) return null;
    return `${text.slice(child.startTag[0], child.startTag[1])}${inner}${
      child.endTag ? text.slice(child.endTag[0], child.endTag[1]) : ""
    }`;
  };
  /** What a new element holds: its words written as typed, an element that stands in it as it is. */
  const newly = (held: ReadonlyArray<WordRun>): string | null => {
    let out = "";
    for (const run of held) {
      if (typeof run === "string") out += textHtml(run, kept);
      else if ("break" in run) out += "<br>";
      else {
        const one = element(run);
        if (one === null) return null;
        out += one;
      }
    }
    return out;
  };

  const write = (owner: ScreenNode, held: ReadonlyArray<WordRun>, top: boolean): string | null => {
    const segments = segmentsOf(owner);
    let out = "";
    let previous = "^";
    let pending: WordRun[] = [];
    const flush = (next: string) => {
      const key = `${previous}|${next}`;
      const before = segments.get(key);
      const typed = pending.every((run) => typeof run === "string")
        ? (pending as string[]).join("")
        : null;
      const same = (a: string, b: string) => {
        const read = (words: string) => {
          if (kept) return words;
          const one = blanksAsOne(words);
          const from = top && previous === "^" ? leadOf(one).length : 0;
          return one.slice(
            from,
            top && next === "$" ? one.length - trailOf(one).length : undefined,
          );
        };
        return read(a) === read(b);
      };
      if (before && typed !== null && same(typed, before.words)) {
        out += before.raw;
      } else {
        const written = pending
          .map((run) => (typeof run === "string" ? textHtml(run, kept) : "<br>"))
          .join("");
        // The edges' own white space (the agent's line breaks and indentation) stays.
        const edges = segments.get(`^|${owner.children[0] ?? "$"}`)?.raw ?? "";
        // Only layout: a blank alone at an edge is a word's, left where an element at the line's
        // end went (a look taken off), and never stays, or every look taken back grows the line.
        const layout = (blanks: string) => (blanks.includes("\n") ? blanks : "");
        const lead = top && previous === "^" && !kept ? layout(leadOf(edges)) : "";
        const last = segments.get(`${owner.children.at(-1) ?? "^"}|$`)?.raw ?? "";
        const trail = top && next === "$" && !kept ? layout(trailOf(last)) : "";
        out += `${lead}${written}${trail}`;
      }
      pending = [];
    };
    for (const run of held) {
      if (typeof run === "string" || "break" in run) {
        pending.push(run);
        continue;
      }
      flush(run.node);
      const one = element(run);
      if (one === null) return null;
      out += one;
      previous = run.node;
    }
    flush("$");
    return out;
  };

  const written = write(node, runs, true);
  if (written === null) return null;
  const [from, to] = contentOf(node);
  const before = text.slice(from, to);
  let head = 0;
  while (head < before.length && head < written.length && before[head] === written[head]) head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < written.length - head &&
    before[before.length - 1 - tail] === written[written.length - 1 - tail]
  ) {
    tail++;
  }
  if (head === before.length && head === written.length) return [];
  return [{ from: from + head, to: to - tail, insert: written.slice(head, written.length - tail) }];
};

const findElement = (
  parent: DefaultTreeAdapterTypes.ParentNode,
  match: (element: Element) => boolean,
): Element | null => {
  for (const child of parent.childNodes) {
    if (!isElement(child) || child.tagName === "svg") continue;
    if (match(child)) return child;
    const inner = findElement(child, match);
    if (inner) return inner;
  }
  return null;
};

const headEdit = (
  context: Context,
  edit: Extract<ScreenEdit, { kind: "head" }>,
): Splice[] | null => {
  const { text, source } = context;
  const splices: Splice[] = [];
  const title = findElement(source.document, (element) => element.tagName === "title");
  const titleAt = title?.sourceCodeLocation;
  const top = headTop(context);
  const fresh: string[] = [];
  if (edit.title !== undefined) {
    if (titleAt?.startTag && titleAt.endTag) {
      splices.push({
        from: titleAt.startTag.endOffset,
        to: titleAt.endTag.startOffset,
        insert: escapeText(edit.title),
      });
    } else {
      fresh.push(`<title>${escapeText(edit.title)}</title>`);
    }
  }
  if (edit.width !== undefined || edit.height !== undefined) {
    const meta = findElement(
      source.document,
      (element) =>
        element.tagName === "meta" &&
        element.attrs.some(
          (attribute) => attribute.name === "name" && attribute.value.toLowerCase() === "viewport",
        ),
    );
    const before = meta?.attrs.find((attribute) => attribute.name === "content")?.value ?? "";
    const size = readViewport(before);
    const width = edit.width ?? size.width ?? context.tree.head.width;
    const height = edit.height === undefined ? size.height : edit.height;
    const content = viewportContent(before, width, height);
    const location = meta?.sourceCodeLocation;
    const range = location?.attrs?.content;
    if (meta && location?.startTag) {
      if (range) {
        const raw = text.slice(range.startOffset, range.endOffset);
        const head = /^([^\s=]+)(\s*=\s*)?(["']?)/.exec(raw)!;
        const quote = head[3] ?? "";
        splices.push(
          head[2] === undefined
            ? { from: range.endOffset, to: range.endOffset, insert: `="${content}"` }
            : quote === ""
              ? {
                  from: range.startOffset + head[0].length,
                  to: range.endOffset,
                  insert: `"${content}"`,
                }
              : {
                  from: range.startOffset + head[0].length,
                  to: range.endOffset - 1,
                  insert: quoted(content, quote),
                },
        );
      } else {
        const at =
          location.startTag.endOffset -
          (text.charAt(location.startTag.endOffset - 2) === "/" ? 2 : 1);
        splices.push({ from: at, to: at, insert: ` content="${content}"` });
      }
    } else {
      fresh.push(`<meta name="viewport" content="${content}" />`);
    }
  }
  if (fresh.length > 0) {
    // After the title when there is one, else at the head's top.
    const after = titleAt?.endTag ? titleAt.endOffset : null;
    if (after !== null) {
      const indent = lineIndent(text, titleAt!.startOffset);
      splices.push({
        from: after,
        to: after,
        insert: fresh.map((line) => `\n${indent}${line}`).join(""),
      });
    } else {
      splices.push({
        from: top.at,
        to: top.at,
        insert: fresh.map((line) => `${top.before}${line}${top.after}`).join(""),
      });
    }
  }
  return splices;
};

/** Where a head element the file lacks goes: in its `<head>`, after its doctype, or first. */
const headTop = (context: Context): { at: number; before: string; after: string } => {
  const { text, source } = context;
  const head = findElement(source.document, (element) => element.tagName === "head");
  const headTag = head?.sourceCodeLocation?.startTag;
  if (headTag)
    return {
      at: headTag.endOffset,
      before: `\n${lineIndent(text, headTag.startOffset)}${indentUnit(context)}`,
      after: "",
    };
  const doctype = /^\s*<!doctype[^>]*>/i.exec(text);
  if (doctype) return { at: doctype[0].length, before: "\n", after: "" };
  return { at: 0, before: "", after: "\n" };
};

/** The viewport's content with its size set, its other keys (`initial-scale`) kept in their order. */
const viewportContent = (before: string, width: number, height: number | null) => {
  const pairs = before
    .split(/[,;]/)
    .map((pair) => pair.trim())
    .filter((pair) => pair !== "");
  const out: string[] = [];
  let wrote = false;
  for (const pair of pairs) {
    const key = pair.split("=")[0]!.trim().toLowerCase();
    if (key === "width" || key === "height") {
      if (!wrote) {
        out.push(`width=${width}`);
        if (height !== null) out.push(`height=${height}`);
        wrote = true;
      }
      continue;
    }
    out.push(pair);
  }
  if (!wrote) {
    out.unshift(...(height !== null ? [`width=${width}`, `height=${height}`] : [`width=${width}`]));
  }
  return out.join(", ");
};

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};
/** Words as a page reads them: its entities as the characters they stand for. */
const decoded = (raw: string) =>
  raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, name: string) =>
    name.startsWith("#x") || name.startsWith("#X")
      ? String.fromCodePoint(Number.parseInt(name.slice(2), 16))
      : name.startsWith("#")
        ? String.fromCodePoint(Number(name.slice(1)))
        : (ENTITIES[name.toLowerCase()] ?? whole),
  );

/**
 * An element's words as they stand, in the form a `words` edit writes them: what it held before
 * the edit, so taking the edit back writes them again. Inline elements by their names in this
 * text, a line break as one, anything else among the words kept as written.
 */
export function runsOf(text: string, tree: ScreenTree, node: NodeId): ReadonlyArray<WordRun> {
  const found = tree.nodes.get(node);
  if (!found) return [];
  const kept = blanksKeptOn(tree, node);
  const runs: WordRun[] = [];
  const words = (from: number, to: number) => {
    // A comment, style or script among the words is none of them (it is a part of its own).
    const raw = text
      .slice(from, to)
      .replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/giu, "");
    const plain = decoded(kept ? raw : blanksAsOne(raw));
    if (plain !== "") runs.push(plain);
  };
  let at = found.startTag[1];
  for (const child of found.children) {
    const one = tree.nodes.get(child);
    if (!one) continue;
    words(at, one.range[0]);
    runs.push(
      one.tag === "br"
        ? { break: true }
        : INLINE_ELEMENTS.has(one.tag)
          ? { node: child, runs: runsOf(text, tree, child) }
          : { node: child, runs: [], kept: true },
    );
    at = one.range[1];
  }
  words(at, found.endTag?.[0] ?? found.range[1]);
  // The edges' own white space is the page's layout, not its words (but where they keep it).
  if (kept) return runs.filter((run) => run !== "");
  const first = runs[0];
  if (typeof first === "string") runs[0] = first.slice(leadOf(first).length);
  const last = runs.at(-1);
  if (typeof last === "string")
    runs[runs.length - 1] = last.slice(0, last.length - trailOf(last).length);
  return runs.filter((run) => run !== "");
}

/**
 * Where among a line of words a thing stands in a page (SAVES-OPS §2): its parent's loose words
 * before it, blanks left out, from its sibling before it (the parent's start where none), and
 * whether a blank stands right before and right after it. None where the parent holds no words
 * and no word space stands beside it.
 */
export function amongWordsOf(
  text: string,
  tree: ScreenTree,
  node: NodeId,
): DesignAmong | undefined {
  const one = tree.nodes.get(node);
  const parent =
    one?.parent === undefined || one.parent === null ? undefined : tree.nodes.get(one.parent);
  if (one === undefined || parent === undefined) return undefined;
  const siblings = parent.children;
  const at = siblings.indexOf(node);
  const prev = at > 0 ? tree.nodes.get(siblings[at - 1]!) : undefined;
  const next = at + 1 < siblings.length ? tree.nodes.get(siblings[at + 1]!) : undefined;
  const before = text.slice(prev?.range[1] ?? parent.startTag[1], one.range[0]);
  const after = text.slice(one.range[1], next?.range[0] ?? parent.endTag?.[0] ?? parent.range[1]);
  // Things side by side on one line with a blank between them (two links) are a line too: the
  // blank is read as a word space; blanks with a line break are the page's layout.
  const spaced = (gap: string) => /^[ \t]+$/u.test(gap);
  if (looseRuns(text, tree.nodes, parent.id).length === 0 && !spaced(before) && !spaced(after))
    return undefined;
  return {
    chars: before.replace(/\s/gu, "").length,
    spaceBefore: /\s$/u.test(before),
    spaceAfter: /^\s/u.test(after),
  };
}
