/**
 * A design's steps as ops on element ids (the contract: SAVES-OPS.md in the design canvas's plans,
 * 12-24). An id names an element of a page or component, a token of the theme, or an entry of
 * `design.json`; it is kept beside the text, never written into it. Pure.
 *
 * Types first: the canvas (its edits and its undo stack), the Mate's save and the breaker's driver
 * are written against these.
 */
import type { DesignAmong, DesignOp, DesignUnread } from "@t3tools/contracts";

import {
  amongWordsOf,
  applyEdit,
  blanksKeptOn,
  blockOf,
  drawnPiece,
  editDeclarations,
  readDeclarations,
  runsOf,
  startTagSplices,
  textHtml,
} from "./edit.ts";
import { designFileKind } from "./format.ts";
import { WORD_LOOKS } from "./wordMarks.ts";
import { type HoldsSaid, holdsStep } from "./holds.ts";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import type { NodeId, ScreenTree, TextRange, WordRun } from "./model.ts";
import { dedent } from "./parts.ts";
import { readTokens, setToken } from "./tokens.ts";
import {
  followNodes,
  INLINE_ELEMENTS,
  keepsBlanks,
  readScreen,
  UNDRAWN,
  VOID_ELEMENTS,
  writesWords,
} from "./tree.ts";
import { probesFor, splitVariants, tailwindClasses, valueOfUtility } from "./utilities.ts";
import { layOver, layWords, sameLetters, wordsIn } from "./words.ts";

/**
 * `s:<seat>:<clock>:<n>`: the n-th thing a step made, in the order its ops make things.
 * `c:<commit>:<n>`: the n-th element in document order of a file as that commit held it.
 * `body`: a page's or component's body, never deleted. `t:<--name>`: a theme token.
 * `p:<file>`, `x:<file>`, `g:<id>`, `n:<id>`, `d:<key>`: `design.json`'s page entry, a screen's
 * place, a guide, a note, a setting of the design's own.
 */
export type Id = string;

/** The ids of a page's or component's elements, by their place in document order. */
export type IdMap = ReadonlyMap<number, Id>;

/** Where a thing stands among its parent's children: after `after` (null: first). */
export interface Place {
  readonly parent: Id;
  readonly after: Id | null;
  /** Where among a line of words (SAVES-OPS §2). */
  readonly among?: DesignAmong;
}

/**
 * One change of one thing of a design's file, by id (SAVES-OPS.md §2): the wire's own type, one
 * definition for the canvas, the Mate and this fold. A shape changes in `DesignOp` first.
 */
export type Op = DesignOp;

/** One step: one write of one Mate, its ops on one file, in the order every Mate computes alike. */
export interface OpStep {
  readonly seat: string;
  readonly clock: number;
  readonly file: string;
  readonly ops: ReadonlyArray<Op>;
  /**
   * On an agent's write that says the page anew: what the page it was written on held (its holds).
   * An earlier agent step that is not among them stands nowhere while this one stands (`cancelledOf`).
   */
  readonly saw?: HoldsSaid;
  /** An agent's write of a page its conversation never read (`DesignUnread`). */
  readonly unread?: DesignUnread;
  /** On an agent's write over another agent's thing: what its page held, for telling only. */
  readonly heard?: HoldsSaid;
}

/** A design's files as text, with the ids of each page's and component's elements. */
export interface IdText {
  readonly text: string;
  readonly ids: IdMap;
}

/** A page's elements but its body, in document order. */
const ordered = (tree: ScreenTree): ReadonlyArray<NodeId> =>
  [...tree.nodes.values()]
    .filter((node) => node.id !== tree.body)
    .toSorted((a, b) => a.range[0] - b.range[0])
    .map(({ id }) => id);

/** A text's elements with ids of the commit that holds it: what nobody here knew ids of yet. */
export function idsOf(text: string, commit: string): IdMap {
  return new Map(
    ordered(readScreen(text)).map((_, at) => [at, `c:${commit}:${String(at)}`] as const),
  );
}

/** Where an id was made in the order of steps: a step's own; the project's are before all. */
export const stampOf = (id: Id): { readonly clock: number; readonly seat: string } => madeAt(id);
/** The stamp of the step that made a thing, by its id; before every step for one no step made. */
const madeAt = (id: Id): { readonly clock: number; readonly seat: string } => {
  const made = /^s:(.+):(\d+):\d+$/u.exec(id);
  return made === null
    ? { clock: -Infinity, seat: "" }
    : { clock: Number(made[2]), seat: made[1]! };
};
/** A step's n-th made id after `id`, one of its own. */
const nextOf = (id: Id, by: number): Id => {
  const made = /^(s:.+:\d+):(\d+)$/u.exec(id);
  return made === null ? `${id}:${String(by)}` : `${made[1]}:${String(Number(made[2]) + by)}`;
};

// ---- A page read once: its elements as a model the ops change, its text written once ----------

/** An element as the fold changes it: its own tags' bytes and what it holds. */
interface El {
  id: Id;
  readonly tag: string;
  open: string;
  close: string;
  /**
   * Raw text and elements in turn: a string at every even place, an element at every odd one; an
   * element no op has touched stays the base's reading of it (a `Shape`).
   */
  kids: Array<Kid>;
  parent: El | null;
  attributes: ReadonlyMap<string, string>;
}
type Kid = El | Shape | string;

/** An element as a text reads it: untouched, it is written as its own bytes. */
interface Shape {
  readonly tag: string;
  readonly open: string;
  readonly close: string;
  readonly kids: ReadonlyArray<Shape | string>;
  readonly attributes: ReadonlyMap<string, string>;
  readonly source: string;
  /** Its place in the base's document order (1 for the first element), and how many it is. */
  readonly at: number;
  readonly size: number;
}

/** A page's text read once: what stands around its body, the body, how wide it shows. */
interface Read {
  readonly before: string;
  readonly root: Shape;
  readonly after: string;
  readonly width: number;
  /** The file's own indentation step. */
  readonly unit: string;
  /** Every element by its place in document order (0: the body), and its parent's place. */
  readonly shapes: ReadonlyArray<Shape>;
  readonly parents: ReadonlyArray<number>;
  /** Whether some element writes a Tailwind class, by theme. */
  readonly tailwind: Map<string | null, boolean>;
}

interface Doc {
  readonly read: Read;
  before: string;
  readonly root: El;
  after: string;
  width: number;
  readonly unit: string;
  /** Every element that stands in the page and has been made an object, by id. */
  readonly byId: Map<Id, El>;
  /** The base's elements made objects, by their place in its document order. */
  readonly made: Map<number, El>;
  readonly idAt: (at: number) => Id;
  readonly atOf: ReadonlyMap<Id, number>;
}

/** A text's elements as shapes, each knowing its place in document order and its parent's. */
const shapesOf = (text: string, tree: ScreenTree, node: NodeId) => {
  const shapes: Array<Shape> = [];
  const parents: Array<number> = [];
  const visit = (id: NodeId, parent: number): Shape => {
    const at = tree.nodes.get(id)!;
    const place = shapes.length;
    shapes.push(null as never);
    parents.push(parent);
    const end = at.endTag === null ? at.range[1] : at.endTag[0];
    const kids: Array<Shape | string> = [];
    let cursor = at.startTag[1];
    for (const child of at.children) {
      const range = tree.nodes.get(child)!.range;
      kids.push(text.slice(cursor, range[0]), visit(child, place));
      cursor = range[1];
    }
    kids.push(text.slice(cursor, end));
    const shape: Shape = {
      tag: at.tag,
      open: text.slice(at.startTag[0], at.startTag[1]),
      close: at.endTag === null ? "" : text.slice(at.endTag[0], at.endTag[1]),
      kids,
      attributes: at.attributes,
      source: text.slice(at.range[0], at.range[1]),
      at: place,
      size: shapes.length - place,
    };
    shapes[place] = shape;
    return shape;
  };
  const root = visit(node, -1);
  return { root, shapes, parents };
};

/** A few texts read last, by text: the fold runs at every live change on the same base. */
const recent = <T>(cache: Map<string, T>, key: string, read: () => T, size = 32): T => {
  const hit = cache.get(key);
  if (hit !== undefined) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const made = read();
  cache.set(key, made);
  if (cache.size > size) cache.delete(cache.keys().next().value!);
  return made;
};

const READS = new Map<string, Read>();
/**
 * Whole pages read and kept: a fold reads its base and the pages it lays on it, a few at a time;
 * every one more holds a whole parsed page (megabytes on a page of thousands of things).
 */
const PAGES_READ = 8;
const lineStartIn = (text: string, offset: number) => text.lastIndexOf("\n", offset - 1) + 1;
const onOwnLines = (text: string, [from, to]: TextRange) => {
  const end = text.indexOf("\n", to);
  return (
    /^[ \t]*$/u.test(text.slice(lineStartIn(text, from), from)) &&
    /^[ \t]*$/u.test(text.slice(to, end < 0 ? text.length : end))
  );
};
const indentAt = (text: string, offset: number) =>
  /^[ \t]*/u.exec(text.slice(lineStartIn(text, offset)))![0];

const readPage = (text: string): Read =>
  recent(
    READS,
    text,
    () => {
      const tree = readScreen(text);
      const body = tree.nodes.get(tree.body)!;
      // The file's own indentation step, as the canvas's writer finds it.
      let unit = "  ";
      for (const node of tree.nodes.values()) {
        if (node.parent === null || !onOwnLines(text, node.range)) continue;
        const parent = tree.nodes.get(node.parent)!;
        if (parent.startTag[0] === parent.startTag[1]) continue;
        const inner = indentAt(text, node.range[0]);
        const outer = indentAt(text, parent.range[0]);
        if (inner.length > outer.length && inner.startsWith(outer)) {
          unit = inner.slice(outer.length);
          break;
        }
      }
      return {
        before: text.slice(0, body.startTag[0]),
        ...shapesOf(text, tree, tree.body),
        after: text.slice(body.endTag === null ? body.range[1] : body.endTag[1]),
        width: tree.head.width,
        unit,
        tailwind: new Map(),
      };
    },
    PAGES_READ,
  );

const PLACES = new WeakMap<IdMap, ReadonlyMap<Id, number>>();
/** A page as a model, its elements but the body taking `ids` in document order. */
function docOf(text: string, ids: IdMap): Doc {
  const read = readPage(text);
  let atOf = PLACES.get(ids);
  if (atOf === undefined) {
    atOf = new Map([...ids].map(([at, id]) => [id, at + 1] as const));
    PLACES.set(ids, atOf);
  }
  const root: El = { ...read.root, id: "body", kids: [...read.root.kids], parent: null };
  return {
    read,
    before: read.before,
    root,
    after: read.after,
    width: read.width,
    unit: read.unit,
    byId: new Map([["body", root]]),
    made: new Map([[0, root]]),
    idAt: (at) => ids.get(at - 1) ?? `?:${String(at - 1)}`,
    atOf,
  };
}

/**
 * The element of an id that stands in the page, made an object where it was not yet (with the
 * base's elements between it and the nearest one that is). Undefined: none stands.
 */
function elOf(doc: Doc, id: Id): El | undefined {
  const known = doc.byId.get(id);
  if (known !== undefined) return known;
  const at = doc.atOf.get(id);
  if (at === undefined) return undefined;
  const chain: Array<number> = [];
  let place = at;
  while (!doc.made.has(place)) {
    chain.push(place);
    place = doc.read.parents[place]!;
  }
  let holder = doc.made.get(place)!;
  if (doc.byId.get(holder.id) !== holder) return undefined;
  for (const one of chain.toReversed()) {
    const shape = doc.read.shapes[one]!;
    const index = holder.kids.indexOf(shape);
    if (index < 0) return undefined;
    const el: El = { ...shape, id: doc.idAt(one), kids: [...shape.kids], parent: holder };
    holder.kids[index] = el;
    doc.made.set(one, el);
    doc.byId.set(el.id, el);
    holder = el;
  }
  return holder;
}

const isEl = (kid: Kid): kid is El => typeof kid !== "string" && "parent" in kid;
const writeKid = (kid: Kid, out: Array<string>) => {
  if (typeof kid === "string") out.push(kid);
  else if (!isEl(kid)) out.push(kid.source);
  else {
    out.push(kid.open);
    for (const one of kid.kids) writeKid(one, out);
    out.push(kid.close);
  }
};
const sourceOf = (kid: Kid) => {
  const out: Array<string> = [];
  writeKid(kid, out);
  return out.join("");
};
const textOfDoc = (doc: Doc) => `${doc.before}${sourceOf(doc.root)}${doc.after}`;
/** The ids of an element and everything inside it, in document order. */
const idsIn = (doc: Doc, kid: El | Shape, out: Array<Id> = []): Array<Id> => {
  if (!isEl(kid)) {
    for (let at = kid.at; at < kid.at + kid.size; at++) out.push(doc.idAt(at));
    return out;
  }
  out.push(kid.id);
  for (const one of kid.kids) if (typeof one !== "string") idsIn(doc, one, out);
  return out;
};
/** The page's ids by their place in document order. */
const idsOfDoc = (doc: Doc): IdMap => {
  const ids = idsIn(doc, doc.root).slice(1);
  return new Map(ids.map((id, at) => [at, id] as const));
};
const elementsIn = (el: El): ReadonlyArray<El | Shape> =>
  el.kids.filter((kid): kid is El | Shape => typeof kid !== "string");
const idOfKid = (doc: Doc, kid: El | Shape) => (isEl(kid) ? kid.id : doc.idAt(kid.at));
/** Where an id stands among its parent's kids as an entry: its element, or the base's reading. */
const entryOf = (doc: Doc, id: Id): El | Shape | undefined => {
  const el = doc.byId.get(id);
  if (el !== undefined) return el;
  const at = doc.atOf.get(id);
  return at === undefined ? undefined : (doc.made.get(at) ?? doc.read.shapes[at]);
};
/** An element and every element inside it made an object, in document order. */
const pieceOf = (el: El): ReadonlyArray<El> => [el, ...el.kids.filter(isEl).flatMap(pieceOf)];
/** An element with everything inside it made objects. */
const wholeOf = (doc: Doc, el: El): El => {
  for (const id of idsIn(doc, el)) elOf(doc, id);
  return el;
};

// ---- Lines, as the canvas's writer lays them (edit.ts's `placement` and `removals`) ------------

/** What stands before an element on its line when that is only blanks, else null. */
function leadOf(doc: Doc, parent: El, el: El | Shape): string | null {
  const at = parent.kids.indexOf(el);
  let raw = parent.kids[at - 1] as string;
  if (!raw.includes("\n") && at === 1 && parent.open === "" && parent === doc.root)
    raw = doc.before + raw;
  const line = raw.slice(raw.lastIndexOf("\n") + 1);
  if (!/^[ \t]*$/u.test(line)) return null;
  return raw.includes("\n") || (parent === doc.root && parent.open === "") ? line : null;
}
/** Whether only blanks stand after an element to the end of its line. */
function tailBlank(doc: Doc, parent: El, el: El | Shape): boolean {
  const at = parent.kids.indexOf(el);
  const raw = parent.kids[at + 1] as string;
  if (/^[ \t]*\n/u.test(raw)) return true;
  return (
    /^[ \t]*$/u.test(raw) &&
    at === parent.kids.length - 2 &&
    parent === doc.root &&
    parent.close === "" &&
    /^[ \t]*(?:\n|$)/u.test(doc.after)
  );
}
const ownLines = (doc: Doc, parent: El, el: El | Shape) =>
  leadOf(doc, parent, el) !== null && tailBlank(doc, parent, el);
/** The blanks the line an element starts on begins with. */
function lineIndentOf(doc: Doc, el: El): string {
  if (el.parent === null)
    return /^[ \t]*/u.exec(doc.before.slice(lineStartIn(doc.before, doc.before.length)))![0];
  const raw = el.parent.kids[el.parent.kids.indexOf(el) - 1] as string;
  if (raw.includes("\n")) return /^[ \t]*/u.exec(raw.slice(raw.lastIndexOf("\n") + 1))![0];
  return lineIndentOf(doc, el.parent);
}
const indentLines = (html: string, indent: string) =>
  html
    .split("\n")
    .map((line, index) => (index === 0 || line === "" ? line : `${indent}${line}`))
    .join("\n");

/**
 * The indentation a parent's children stood at on their own lines, kept as a fold takes them out:
 * laid back into it emptied they stand there again, never at the file's own step.
 */
const emptied = new WeakMap<El, string>();

/** An element taken out of its parent with the blanks its lines leave; its ids leave the page. */
function cut(doc: Doc, el: El): void {
  const parent = el.parent!;
  const at = parent.kids.indexOf(el);
  let before = parent.kids[at - 1] as string;
  let after = parent.kids[at + 1] as string;
  if (ownLines(doc, parent, el)) {
    if (!emptied.has(parent)) emptied.set(parent, leadOf(doc, parent, el)!);
    before = before.replace(/[ \t]*$/u, "");
    after = after.replace(/^[ \t]*\n/u, "");
  } else if (/[ \t]$/u.test(before) && /^\s/u.test(after)) {
    const stripped = before.replace(/[ \t]+$/u, "");
    if (!stripped.endsWith("\n")) before = stripped;
  }
  parent.kids.splice(at - 1, 3, before + after);
  el.parent = null;
  for (const one of pieceOf(el)) if (doc.byId.get(one.id) === one) doc.byId.delete(one.id);
}

/**
 * An element's text as it stood in its file (a delete's `was`) as a block: its first line starts at
 * the tag, its other lines carry the file's indentation, which they all share and lose.
 */
const asBlock = (was: string) => {
  const [first = "", ...rest] = was.split("\n");
  const shared = Math.min(
    ...rest.filter((line) => line.trim() !== "").map((line) => /^[ \t]*/u.exec(line)![0].length),
  );
  return [
    first,
    ...rest.map((line) => line.slice(Math.min(shared, /^[ \t]*/u.exec(line)![0].length))),
  ].join("\n");
};

/** An element's text as a block of its own: its line's blanks counted, then taken away. */
const blockOfEl = (doc: Doc, el: El) =>
  dedent((leadOf(doc, el.parent!, el) ?? lineIndentOf(doc, el)) + sourceOf(el));

/**
 * Pieces read where they stand, by what they are of: the op whose piece it is,
 * else the page reading whose element it is; each by the place it was read at. Kept while that is.
 */
const PIECES = new WeakMap<object, Map<string, ReadonlyArray<Shape> | null>>();
/**
 * A piece of text read where it is to stand, under its parent and that one's ancestors: its
 * elements, or null when HTML would not keep them there as written (a `<div>` in a `<p>`).
 * `owner`: the op whose piece it is; none, an element of the page's own.
 */
function shapesIn(
  doc: Doc,
  parent: El,
  piece: string,
  owner?: object,
): ReadonlyArray<Shape> | null {
  const chain: Array<El> = [];
  for (let at: El | null = parent; at !== null && at !== doc.root; at = at.parent)
    chain.unshift(at);
  const head = `${doc.before}${doc.root.open}${chain.map(({ open }) => open).join("")}`;
  const tail = `${chain
    .toReversed()
    .map(({ tag }) => `</${tag}>`)
    .join("")}${doc.root.close}${doc.after}`;
  const text = `${head}${piece}${tail}`;
  const key = `${String(head.length)}:${text}`;
  const of = owner ?? doc.read;
  let read = PIECES.get(of);
  if (read === undefined) PIECES.set(of, (read = new Map()));
  const known = read.get(key);
  if (known !== undefined) return known;
  const made = (() => {
    const tree = readScreen(text);
    let node = tree.nodes.get(tree.body)!;
    for (const one of chain) {
      const next = node.children
        .map((child) => tree.nodes.get(child)!)
        .find((child) => child.tag === one.tag && child.range[0] < head.length);
      if (next === undefined || node.children.length !== 1) return null;
      node = next;
    }
    const [from, to] = [head.length, head.length + piece.length];
    const tops = node.children.map((child) => tree.nodes.get(child)!);
    if (tops.length === 0 || tops.some(({ range }) => range[0] < from || range[1] > to))
      return null;
    // Every element written in the piece must stand in it, under its parent.
    const inside = [...tree.nodes.values()].filter(
      ({ range }) => range[0] >= from && range[1] <= to,
    ).length;
    const counted = tops.reduce((sum, top) => sum + countIn(tree, top.id), 0);
    if (inside !== counted || countTags(piece) !== counted) return null;
    return tops.map((top) => shapesOf(text, tree, top.id).root);
  })();
  read.set(key, made);
  return made;
}
const countIn = (tree: ScreenTree, node: NodeId): number =>
  1 + tree.nodes.get(node)!.children.reduce((sum, child) => sum + countIn(tree, child), 0);
/**
 * A piece read by itself, as where it stands reads it: a drawing's inside an svg (`drawnPiece`).
 * `inside`: what holds its elements, its tops the children of that.
 */
const readPiece = (piece: string) => {
  const drawn = drawnPiece(piece);
  const text = drawn ? `<template><svg>${piece}</svg></template>` : `<template>${piece}</template>`;
  const tree = readScreen(text);
  const inside = drawn ? (tree.nodes.get(tree.body)!.children[0] ?? tree.body) : tree.body;
  return { text, tree, inside };
};
/** A piece's elements, in its document order. */
const elementsOfPiece = ({ tree, inside }: ReturnType<typeof readPiece>) => {
  const out: Array<NodeId> = [];
  const walk = (node: NodeId) => {
    for (const child of tree.nodes.get(node)!.children) {
      out.push(child);
      walk(child);
    }
  };
  walk(inside);
  return out;
};
/** How many elements a piece's text opens, as its own reading finds them. */
const countTags = (piece: string) =>
  recent(COUNTS, piece, () => elementsOfPiece(readPiece(piece)).length);
const COUNTS = new Map<string, number>();

/** Shapes made elements under `parent`, taking ids in document order. */
function elsOf(shapes: ReadonlyArray<Shape>, parent: El, idAt: (n: number) => Id): Array<El> {
  let n = 0;
  const make = (shape: Shape, holder: El): El => {
    const el: El = { ...shape, id: idAt(n++), kids: [], parent: holder };
    el.kids = shape.kids.map((kid) => (typeof kid === "string" ? kid : make(kid, el)));
    return el;
  };
  return shapes.map((shape) => make(shape, parent));
}

/**
 * A block put in among `parent`'s elements at `index`, on a line of its own when its siblings
 * stand on theirs, inline when not (as the canvas's writer places it). Its elements take ids in
 * document order. False when HTML would not keep it there.
 */
function place(
  doc: Doc,
  parent: El,
  index: number,
  block: string,
  idAt: (n: number) => Id,
  /** An element of the piece that goes on its own: taken out before the piece stands. */
  apart: (el: El) => boolean = () => false,
  /** Where among the words of the gap it goes in (its op's place said so). */
  among?: DesignAmong,
  /** The op whose piece it is, where an op's: its reading is kept with it. */
  owner?: object,
): boolean {
  if (VOID_ELEMENTS.has(parent.tag)) return false;
  // The n-th element of a parent stands at place 2n + 1 of its kids.
  const anchor = parent.kids[2 * index + 1] as El | Shape | undefined;
  const last = parent.kids.length > 1 ? (parent.kids.at(-2) as El | Shape) : undefined;
  let piece = block;
  let splice: (made: ReadonlyArray<El>) => void;
  const gap = parent.kids[2 * index] as string;
  if (among !== undefined && parent.open !== "") {
    const [left, right] = amongWords(gap, among);
    splice = (made) => parent.kids.splice(2 * index, 1, left, ...joined(made, ""), right);
  } else if (anchor !== undefined) {
    const at = parent.kids.indexOf(anchor);
    const lead = ownLines(doc, parent, anchor) ? leadOf(doc, parent, anchor)! : null;
    if (lead !== null) piece = indentLines(block, lead);
    splice = (made) =>
      parent.kids.splice(at, 0, ...joined(made, ""), lead === null ? "" : `\n${lead}`);
  } else if (last !== undefined) {
    const at = parent.kids.indexOf(last);
    const lead = ownLines(doc, parent, last) ? leadOf(doc, parent, last)! : null;
    if (lead !== null) piece = indentLines(block, lead);
    splice = (made) =>
      parent.kids.splice(at + 1, 0, lead === null ? "" : `\n${lead}`, ...joined(made, ""));
  } else {
    const inner = parent.kids[0] as string;
    if (parent.open === "") {
      const before = parent === doc.root ? doc.before : "";
      const separator = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
      splice = (made) => parent.kids.splice(0, 1, separator, ...joined(made, ""), inner);
    } else if (inner.trim() === "" && inner.includes("\n")) {
      const indent = emptied.get(parent) ?? lineIndentOf(doc, parent) + doc.unit;
      piece = indentLines(block, indent);
      splice = (made) => parent.kids.splice(0, 1, `\n${indent}`, ...joined(made, ""), inner);
    } else if (/\n[ \t]*$/u.test(inner) && inner.trim() !== "") {
      // Words on a line of their own: the piece takes the next line, at their indentation.
      const words = inner.trimEnd();
      const indent = /^[ \t]*/u.exec(words.slice(words.lastIndexOf("\n") + 1))![0];
      piece = indentLines(block, indent);
      splice = (made) =>
        parent.kids.splice(
          0,
          1,
          `${words}\n${indent}`,
          ...joined(made, ""),
          inner.slice(words.length),
        );
    } else {
      const trail = /\s*$/u.exec(inner)![0];
      splice = (made) =>
        parent.kids.splice(
          0,
          1,
          inner.slice(0, inner.length - trail.length),
          ...joined(made, ""),
          trail,
        );
    }
  }
  const shapes = shapesIn(doc, parent, piece, owner);
  if (shapes === null) return false;
  const made = elsOf(shapes, parent, idAt);
  for (const el of made)
    for (const inner of pieceOf(el).slice(1).toReversed())
      if (inner.parent !== null && apart(inner)) cut(doc, inner);
  splice(made);
  for (const el of made) for (const one of pieceOf(el)) doc.byId.set(one.id, one);
  return true;
}
/**
 * An element that leaves its end tag out, closed: its end tag written, and that of each last
 * element inside it that leaves it out too.
 */
function closeBefore(doc: Doc, kid: Kid | undefined): void {
  let one = kid;
  while (one !== undefined && typeof one !== "string") {
    if (one.close !== "" || one.open === "" || one.open.endsWith("/>")) return;
    if (VOID_ELEMENTS.has(one.tag)) return;
    const el = isEl(one) ? one : elOf(doc, doc.idAt(one.at));
    if (el === undefined) return;
    el.close = `</${el.tag}>`;
    one = el.kids.at(-2);
  }
}

/**
 * A gap's text cut where a thing stood among its words: after `chars` of its characters that are
 * no blank, held to a word's edge, with a blank on each side where one stood there (the blank the
 * gap has there, one space where it has none or only spaces).
 */
function amongWords(gap: string, among: DesignAmong): readonly [string, string] {
  const blankAt = (at: number) => /\s/u.test(gap[at]!);
  let at = 0;
  for (let seen = 0; at < gap.length && seen < among.chars; at++) if (!blankAt(at)) seen++;
  while (at > 0 && at < gap.length && !blankAt(at) && !blankAt(at - 1)) at++;
  const words = gap.slice(0, at);
  const run = /^\s*/u.exec(gap.slice(at))![0];
  const right = gap.slice(at + run.length);
  // A line break among the blanks is the parent's layout: it stays as it stands.
  const blank = run.includes("\n") ? run : " ";
  if (at === 0 && run.includes("\n")) return [run, `${among.spaceAfter ? run : ""}${right}`];
  // A blank neither side had (somebody's since, or a gone neighbour's) stays with the words it
  // stands before; at the gap's end, with those before it.
  const stray = run !== "" && !among.spaceBefore && !among.spaceAfter;
  const before = among.spaceBefore || (stray && right === "") ? blank : "";
  const after = among.spaceAfter || (stray && right !== "") ? blank : "";
  return [`${words}${before}`, `${after}${right}`];
}

/** Elements side by side with the raw text between them, as a piece wrote it. */
const joined = (made: ReadonlyArray<El>, gap: string): Array<El | string> =>
  made.flatMap((el, at) => (at === 0 ? [el] : [gap, el]));

/** A start tag's attributes, where each stands in it, by lower-case name; the first one counts. */
function attributeRangesIn(open: string): Map<string, TextRange> {
  const ranges = new Map<string, TextRange>();
  let at = 1;
  while (at < open.length && !/[\s/>]/u.test(open[at]!)) at++;
  while (at < open.length) {
    while (at < open.length && /[\s/]/u.test(open[at]!)) at++;
    if (at >= open.length || open[at] === ">") break;
    const start = at++;
    while (at < open.length && !/[\s/>=]/u.test(open[at]!)) at++;
    const name = open.slice(start, at).toLowerCase();
    let end = at;
    let next = at;
    while (next < open.length && /\s/u.test(open[next]!)) next++;
    if (open[next] === "=") {
      next++;
      while (next < open.length && /\s/u.test(open[next]!)) next++;
      const quote = open[next];
      if (quote === '"' || quote === "'") {
        const closing = open.indexOf(quote, next + 1);
        end = closing < 0 ? open.length : closing + 1;
      } else {
        while (next < open.length && !/[\s>]/u.test(open[next]!)) next++;
        end = next;
      }
      at = end;
    }
    if (!ranges.has(name)) ranges.set(name, [start, end]);
  }
  return ranges;
}

/** Attributes written into an element's start tag as the canvas writes them; false: refused. */
function writeAttributes(el: El, patch: ReadonlyMap<string, string | null>): boolean {
  if (patch.size === 0) return true;
  const splices = startTagSplices(
    el.open,
    { tag: el.tag, startTag: [0, el.open.length] },
    attributeRangesIn(el.open),
    patch,
  );
  if (splices === null) return false;
  let open = el.open;
  for (const { from, to, insert } of splices.toSorted((a, b) => b.from - a.from))
    open = `${open.slice(0, from)}${insert}${open.slice(to)}`;
  el.open = open;
  const attributes = new Map(el.attributes);
  for (const [name, value] of patch) {
    if (value === null) attributes.delete(name);
    else attributes.set(name, value);
  }
  el.attributes = attributes;
  return true;
}

/** One inline declaration, `style:<property>`: the style attribute's own property. */
const declared = (name: string) => (name.startsWith("style:") ? name.slice(6) : null);
/** An attribute's value, or one inline declaration's. */
const attributeValue = (el: El, name: string): string | null => {
  const property = declared(name);
  if (property === null) return el.attributes.get(name) ?? null;
  return readDeclarations(el.attributes.get("style") ?? "").get(property) ?? null;
};
/** The attributes an attr op writes: itself, or for one inline declaration the style attribute. */
const attributePatch = (el: El, name: string, value: string | null) => {
  const property = declared(name);
  if (property === null) return new Map([[name, value]]);
  const style = editDeclarations(el.attributes.get("style") ?? "", { [property]: value });
  return new Map([["style", style.replace(/[\s;]/gu, "") === "" ? null : style]]);
};

/** A class list with one name there or not. */
/**
 * A class list without the other classes that set `property` at `token`'s variants as the canvas
 * writes a value of it (`top-16`, `top-[300px]`), so an element holds one value a side whatever page
 * its op is folded on: one that holds another's value its op never saw (a save, a Mate's page under
 * a canvas's own steps) as much as the one it was made on. Read by Tailwind's own scale, never a
 * theme's, so every Mate writes the same bytes; a theme's name (`text-hero`) is never taken.
 */
const withoutRivals = (list: string, token: string, property: string | null): string => {
  const put = splitVariants(token);
  const tailwind = tailwindClasses(null);
  const same = (a: string, b: string) => tailwind.isReplacedBy(a, b) && tailwind.isReplacedBy(b, a);
  // A value of it on Tailwind's scale (`top-16`), or a free one (`top-[300px]`) of a class of it
  // alone (not `px-[4px]` for `padding`: a side of it another set stays). Without the property
  // (a class put in by name): a value of the class's own kind, both said by value.
  const valued = (utility: string) => /-(?:\[[^\]]+\]|px|\d*\.?\d+)$/u.test(utility);
  const sets = (utility: string) =>
    property === null
      ? valued(utility) && valued(put.utility) && same(utility, put.utility)
      : /-\[[^\]]+\]$/u.test(utility)
        ? probesFor(property).some((probe) => same(utility, probe))
        : valueOfUtility(property, utility, tailwind.lengths) !== null;
  return list
    .split(/\s+/u)
    .filter((one) => {
      if (one === "" || one === token) return true;
      const own = splitVariants(one);
      return own.variants !== put.variants || !sets(own.utility);
    })
    .join(" ");
};

/**
 * An agent's classes that give way to a person's look, by that look (the law's first row, as
 * `unseen` says it for words): where her look and the agent's step took away the same class of an
 * element and no step between them in the order put it back, neither had seen the other (a class
 * comes off only once), so what the agent put in its place goes while hers stands, whichever came
 * later, and the agent is told. What it put in its place: a class other than hers its step put in
 * at that class's variants that sets what it set, read by Tailwind's own utilities, never the
 * design's theme (two Mates may hold two versions of it at one moment, and both must fold one page).
 */
function givingWay(placed: ReadonlyArray<Placed>): ReadonlyMap<Placed, Placed> {
  const out = new Map<Placed, Placed>();
  // Her looks that stand: each the latest op of its value, a person's.
  const standing = new Map<string, Placed>();
  for (const one of placed)
    if (one.live && one.op.op === "style") standing.set(valueKeyOf(one.op) ?? "", one);
  const hers = Map.groupBy(
    [...standing.values()].filter((one) => seatKind(one.step.seat) === "person"),
    (one) => ("id" in one.op ? one.op.id : ""),
  );
  if (hers.size === 0) return out;
  const tailwind = tailwindClasses(null);
  const meets = (a: string, b: string) =>
    tailwind.isReplacedBy(a, b) || tailwind.isReplacedBy(b, a);
  // What puts a class on each of her elements, and which class each step takes off which element.
  const puts = Map.groupBy(
    placed.filter(
      ({ op }) => ((op.op === "class" && op.to) || op.op === "style") && hers.has(op.id),
    ),
    ({ op }) => ("id" in op ? op.id : ""),
  );
  const takes = new Set(
    placed.flatMap(({ op, step }) =>
      op.op === "class" && !op.to ? [`${stepKey(step)}\n${op.id}\n${op.name}`] : [],
    ),
  );
  /** Whether an op strictly between `a` and `b` in the order puts `name` on element `id`. */
  const putBetween = (id: Id, name: string, a: Stamp, b: Stamp) =>
    (puts.get(id) ?? []).some(
      ({ op, stamp }) =>
        (later(stamp, a) ? later(b, stamp) : later(stamp, b) && later(a, stamp)) &&
        (op.op === "class" ? op.name === name : op.op === "style" && op.add.includes(name)),
    );
  for (const one of placed) {
    const { op, step } = one;
    if (!one.live || op.op !== "class" || !op.to || seatKind(step.seat) !== "mate") continue;
    const put = splitVariants(op.name);
    const look = hers.get(op.id)?.find(
      (her) =>
        her.op.op === "style" &&
        !her.op.add.includes(op.name) &&
        her.op.drop.some((name) => {
          const was = splitVariants(name);
          return (
            was.variants === put.variants &&
            meets(was.utility, put.utility) &&
            takes.has(`${stepKey(step)}\n${op.id}\n${name}`) &&
            !putBetween(op.id, name, her.stamp, one.stamp)
          );
        }),
    );
    if (look !== undefined) out.set(one, look);
  }
  return out;
}

/**
 * A class list with `name` put in the place of the first class `kept` leaves out of `list` (one it
 * replaces), with none at the end; there already, it keeps its place and the others go.
 */
const inPlaceOf = (list: string, kept: string, name: string): string => {
  const all = list.split(/\s+/u).filter((one) => one !== "");
  const stay = new Set(kept.split(/\s+/u));
  const out = all.filter((one) => one === name || stay.has(one));
  if (all.includes(name)) return out.join(" ");
  const first = all.findIndex((one) => !stay.has(one));
  const at = first < 0 ? out.length : all.slice(0, first).filter((one) => stay.has(one)).length;
  out.splice(at, 0, name);
  return out.join(" ");
};

const classesWith = (list: string, name: string, there: boolean): string | null => {
  const all = list.split(/\s+/u).filter((one) => one !== "");
  // There already: it keeps its place, so writing a class again moves no byte.
  if (there && all.includes(name)) return all.join(" ");
  const names = all.filter((one) => one !== name);
  const next = there ? [...names, name] : names;
  return next.length === 0 ? null : next.join(" ");
};

/** Whether an element or one around it keeps its blanks (`keepsBlanks`). */
const blanksKeptAt = (el: El): boolean => {
  for (let at: El | null = el; at !== null; at = at.parent)
    if (keepsBlanks(at.tag, at.attributes)) return true;
  return false;
};

/**
 * An element's whole words written over what it held, as the canvas's `text` edit does. Elements
 * it holds stay (one brought back inside it after the words were set): only words are written.
 */
function writeText(el: El, words: string): boolean {
  if (el.open === "" || VOID_ELEMENTS.has(el.tag)) return false;
  if (blanksKeptAt(el)) {
    // Its blanks are its words': written as they are, with no layout of the page's around them.
    let first = true;
    el.kids = el.kids.map((kid) => {
      if (typeof kid !== "string") return kid;
      const written = first ? textHtml(words, true) : "";
      first = false;
      return written;
    });
    return true;
  }
  const html = textHtml(words);
  /** Raw text with its words taken out: the blanks before and after them stay. */
  const blanks = (raw: string) => raw.replace(/\S(?:[\s\S]*\S)?/u, "");
  el.kids = el.kids.map((kid, at) => {
    if (typeof kid !== "string") return kid;
    if (at > 0) return blanks(kid);
    if (kid.trim() === "" && el.kids.length === 1) return html;
    const lead = /^\s*/u.exec(kid)![0];
    // Before an element, the words keep their own line as the element had it.
    if (kid.trim() === "") return `${lead}${html}${lead}`;
    return `${lead}${html}${kid.slice(lead.length).replace(/^\S(?:[\s\S]*\S)?/u, "")}`;
  });
  return true;
}

const BASE_READS = new Map<string, { tree: ScreenTree; order: ReadonlyArray<NodeId> }>();
/** A line's words as the page a fold starts from has them, its elements by id; null: not in it. */
function baseWords(base: IdText, id: Id): ReadonlyArray<WordRun> | null {
  const { tree, order } = recent(
    BASE_READS,
    base.text,
    () => {
      const tree = readScreen(base.text);
      return { tree, order: ordered(tree) };
    },
    4,
  );
  let node: NodeId | undefined;
  for (const [at, one] of base.ids)
    if (one === id) {
      node = order[at];
      break;
    }
  if (node === undefined) return null;
  const idOf = (one: NodeId) => base.ids.get(order.indexOf(one)) ?? "";
  const named = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
    runs.map((run) =>
      typeof run === "string" || "break" in run
        ? run
        : { ...run, node: idOf(run.node), runs: named(run.runs) },
    );
  return named(runsOf(base.text, tree, node));
}

/**
 * Words side by side as one: where an element left from between two blanks, one blank stays, as
 * where it was dragged out of them.
 */
const seamed = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
  runs.reduce((out: Array<WordRun>, run) => {
    const last = out.at(-1);
    if (typeof run === "string" && typeof last === "string")
      out[out.length - 1] = /\s$/u.test(last) ? last + run.replace(/^\s/u, "") : last + run;
    else out.push(run);
    return out;
  }, []);

/** Words without the elements `said` does not name, and what those hold. */
const unsaid = (runs: ReadonlyArray<WordRun>, said: ReadonlySet<Id>): ReadonlyArray<WordRun> =>
  seamed(
    runs.flatMap((run): Array<WordRun> =>
      typeof run === "string" || "break" in run
        ? [run]
        : said.has(run.node)
          ? [{ ...run, runs: unsaid(run.runs, said) }]
          : [],
    ),
  );

/** One typing of a line: its words as laid, and what it is known by (`Laid`). */
interface Typing {
  readonly op: Extract<Op, { op: "runs" }>;
  readonly live: boolean;
  readonly whole: boolean;
  /** Its op's own lists (a typing's), or its two strings (words set whole). */
  readonly from: object | string;
  readonly to: object | string;
}

/**
 * One typing as a line's laying kept it (`laidLine`). The words after a typing depend on all of
 * this and nothing else: the words the laying starts from (the first typing's `from`); per typing
 * up to it its words (`from`, `to`: its op's own lists, which nobody changes once made, so the same
 * list is the same words; the two strings of words set whole), whether it set them whole, whether it
 * stands; and the answer `rootOf` gave each word a laying asked. That table is read of every typing
 * of the line, later ones too, so each answer is kept and asked again, never assumed.
 */
interface Laid {
  readonly from: WeakRef<object> | string;
  readonly to: WeakRef<object> | string;
  readonly whole: boolean;
  readonly live: boolean;
  /** What this typing wrote into `rootOf`'s table (on the table the typings before it left). */
  readonly sets: ReadonlyArray<readonly [string, string]>;
  readonly asked: ReadonlyArray<readonly [string, string]>;
  /** The words after it: every `LAID_EVERY`-th typing's and the last's. */
  readonly after?: ReadonlyArray<WordRun>;
}

/** Lines laid lately, the latest last: nothing in them is keyed by an id, a place, a clock or a file. */
const LAID: Array<{ entries: ReadonlyArray<Laid>; bytes: number }> = [];
const LAID_BYTES_AT_MOST = 8 * 1024 * 1024;
const LAID_EVERY = 16;

const runsBytes = (runs: ReadonlyArray<WordRun>): number =>
  runs.reduce(
    (sum, run) =>
      sum +
      16 +
      (typeof run === "string"
        ? run.length * 2
        : "break" in run
          ? 0
          : run.node.length * 2 + runsBytes(run.runs)),
    0,
  );
const laidBytes = (one: Laid): number =>
  96 +
  [...one.sets, ...one.asked].reduce((sum, [a, b]) => sum + (a.length + b.length) * 2 + 32, 0) +
  [one.from, one.to].reduce((sum, key) => sum + (typeof key === "string" ? key.length * 2 : 0), 0) +
  (one.after === undefined ? 0 : runsBytes(one.after));

const keyOfLaid = (key: object | string): WeakRef<object> | string =>
  typeof key === "string" ? key : new WeakRef(key);
const isKey = (kept: WeakRef<object> | string, key: object | string) =>
  typeof kept === "string" ? kept === key : kept.deref() === key;
const agrees = (one: Laid, typing: Typing) =>
  one.whole === typing.whole &&
  one.live === typing.live &&
  isKey(one.from, typing.from) &&
  isKey(one.to, typing.to);

/** What reading a typing writes into `rootOf`'s table: a word typed over one word, or typed on. */
function rootsBy(
  typing: Typing,
  table: Map<string, string>,
): ReadonlyArray<readonly [string, string]> {
  const [from, to] = [wordsIn(typing.op.from), wordsIn(typing.op.to)];
  const [had, has] = [new Set(from), new Set(to)];
  const went = from.filter((word) => !has.has(word));
  if (went.length !== 1) return [];
  const root = table.get(went[0]!) ?? went[0]!;
  const sets: Array<readonly [string, string]> = [];
  for (const word of to)
    if (!had.has(word)) {
      table.set(word, root);
      sets.push([word, root]);
    }
  return sets;
}

/**
 * A typing's words leave out what they do not name (a thing a typing before never said): an
 * element its `from` names and the line laid so far does not is said by this typing alone. Words
 * set whole stand as set.
 */
const layTyping = (
  { op, whole }: Pick<Typing, "op" | "whole">,
  on: ReadonlyArray<WordRun>,
  rootOf: (word: string) => string,
): ReadonlyArray<WordRun> =>
  whole ? op.to : layWords(unsaid(op.from, new Set(keptIn(on))), op.to, on, null, rootOf).runs;

/**
 * A line's standing typings laid in the order from the first one's `from` (`wordsBy`), with the
 * `rootOf` it was laid by, from what a fold of this line laid before (`Laid`): walked while every
 * input agrees, laid from the first that does not. A miss lays from the first typing.
 */
function laidLine(typings: ReadonlyArray<Typing>): {
  readonly words: ReadonlyArray<WordRun>;
  readonly rootOf: (word: string) => string;
} {
  // The kept line whose typings agree longest with these.
  let chain: (typeof LAID)[number] | undefined;
  let agreed = 0;
  for (const one of LAID) {
    let at = 0;
    while (at < typings.length && at < one.entries.length && agrees(one.entries[at]!, typings[at]!))
      at += 1;
    if (at > agreed) [chain, agreed] = [one, at];
  }
  const kept = chain?.entries ?? [];
  const table = new Map<string, string>();
  const sets = typings.map((typing, at) => {
    if (at >= agreed) return rootsBy(typing, table);
    for (const [word, root] of kept[at]!.sets) table.set(word, root);
    return kept[at]!.sets;
  });
  const rootOf = (word: string) => table.get(word) ?? word;
  // Laid again from the last words kept at or before the first typing whose laying asked otherwise.
  let from = kept
    .slice(0, agreed)
    .findIndex((one) => one.asked.some(([word, root]) => rootOf(word) !== root));
  if (from < 0) from = agreed;
  while (from > 0 && kept[from - 1]!.after === undefined) from -= 1;
  let words = from === 0 ? typings[0]!.op.from : kept[from - 1]!.after!;
  const entries = kept.slice(0, from);
  for (const [at, typing] of typings.entries()) {
    if (at < from) continue;
    const asked: Array<readonly [string, string]> = [];
    if (typing.live)
      words = layTyping(typing, words, (word) => {
        const root = rootOf(word);
        asked.push([word, root]);
        return root;
      });
    const last = at === typings.length - 1;
    entries.push({
      from: keyOfLaid(typing.from),
      to: keyOfLaid(typing.to),
      whole: typing.whole,
      live: typing.live,
      sets: sets[at]!,
      asked,
      ...((at + 1) % LAID_EVERY === 0 || last ? { after: words } : {}),
    });
  }
  // The last typing's words are kept too, so the next fold of one more lays only that one.
  const end = entries.length - 1;
  if (end >= 0 && entries[end]!.after === undefined)
    entries[end] = { ...entries[end]!, after: words };
  const line = { entries, bytes: entries.reduce((sum, one) => sum + laidBytes(one), 0) };
  // Laid on a line kept with most of it: that line, now; else a line of its own.
  const at = chain === undefined || agreed * 2 < kept.length ? -1 : LAID.indexOf(chain);
  if (at >= 0) LAID.splice(at, 1);
  if (line.bytes <= LAID_BYTES_AT_MOST) LAID.push(line);
  let bytes = LAID.reduce((sum, one) => sum + one.bytes, 0);
  while (bytes > LAID_BYTES_AT_MOST) bytes -= LAID.shift()!.bytes;
  return { words, rootOf };
}

/** The words of a loose part beside a box's boxes (`in:words`), "" where there are none. */
const partWords = (words: string | null) => words ?? "";
const joinedWords = (list: ReadonlyArray<string>) =>
  list.filter((one) => one.trim() !== "").join(" ");

/**
 * An element's typings in the order: its `runs`, its words set whole (`text`), and its loose words
 * beside its boxes (`in:words` parts, filed under its words where it has a typing: one owner for
 * all its words). A `text` op and the parts of its own step on the element are one change, words
 * set whole; a part alone is a change of its words where it stands, right after the element its
 * op names. A line's own words are its loose words and where its elements stand: each element
 * among them is one thing here, whole, its words its own key's (`nested`).
 */
function typingsOf(
  all: ReadonlyArray<{ readonly op: Op; readonly live: boolean; readonly step?: OpStep }>,
): Array<Typing> {
  const partsOf = (step: OpStep | undefined, id: Id) =>
    (step?.ops ?? []).flatMap((one) =>
      one.op === "outer" && isLoose(one.part) && one.parent === id ? [one] : [],
    );
  return all.flatMap(({ op, live, step }): Array<Typing> => {
    if (op.op === "runs")
      return [
        {
          op: { ...op, from: own(op.from), to: own(op.to) },
          live,
          whole: false,
          from: op.from,
          to: op.to,
        },
      ];
    if (op.op === "text") {
      const parts = partsOf(step, op.id);
      const from = joinedWords([op.from, ...parts.map((one) => partWords(one.from))]);
      const to = joinedWords([op.to, ...parts.map((one) => partWords(one.to))]);
      return [
        {
          op: { op: "runs" as const, id: op.id, from: [from], to: [to] },
          live,
          whole: true,
          from,
          to,
        },
      ];
    }
    if (op.op !== "outer" || !isLoose(op.part) || op.parent === undefined) return [];
    // Said with the step's words set whole: there.
    if ((step?.ops ?? []).some((one) => one.op === "text" && one.id === op.parent)) return [];
    const at: ReadonlyArray<WordRun> =
      op.after === null || op.after === undefined ? [] : [{ node: op.after, runs: [], kept: true }];
    const [from, to] = [partWords(op.from), partWords(op.to)];
    return [
      {
        op: {
          op: "runs" as const,
          id: op.parent,
          from: [...at, ...(from === "" ? [] : [from])],
          to: [...at, ...(to === "" ? [] : [to])],
        },
        live,
        whole: false,
        from: `\u0001${op.after ?? ""}\u0001${from}`,
        to: `\u0001${op.after ?? ""}\u0001${to}`,
      },
    ];
  });
}

/**
 * A line's words by every typing of it, each laid as the change it is on the words as they stand
 * then, in the order (`layWords`): what each typed stands, what another typed meanwhile stays, a
 * typing taken back takes out only its own words. The page the fold starts from is read only for
 * words no typing says (written from outside): they are laid in too. A whole-words `text` op
 * among them sets the words whole, and a later typing is laid on them; null where the latest is
 * one: it stands, as any value. Laid from what an earlier fold of the line laid (`laidLine`).
 */
function wordsBy(
  all: ReadonlyArray<{ readonly op: Op; readonly live: boolean; readonly step?: OpStep }>,
  page: ReadonlyArray<WordRun> | null,
): ReadonlyArray<WordRun> | null {
  const typings = typingsOf(all);
  const ofWords = (op: Op) =>
    op.op === "runs" || op.op === "text" || (op.op === "outer" && isLoose(op.part));
  if (typings.length === 0 || !all.every(({ op }) => ofWords(op))) return null;
  if (typings.findLast(({ live }) => live)?.whole === true) return null;
  const said = page === null ? null : own(page);
  const { words: cur, rootOf } = laidLine(typings);
  const lay = (typing: Typing, on: ReadonlyArray<WordRun>) => layTyping(typing, on, rootOf);
  // Every word the page's line says was said by a typing: nothing came from outside. The newest
  // typings say most of them, so they are asked first.
  if (said === null) return cur;
  const untold = new Set(wordsIn(said));
  for (let at = typings.length - 1; at >= 0 && untold.size > 0; at -= 1)
    for (const runs of [typings[at]!.op.to, typings[at]!.op.from])
      for (const word of wordsIn(runs)) untold.delete(word);
  if (untold.size === 0) return cur;
  // What the page holds of the typings (taken back since or not), laid in the order: where that
  // reads otherwise than the page, the rest came from outside and is laid on as a change.
  let was = typings[0]!.op.from;
  for (const each of typings) if (sameLetters(lay(each, said), said)) was = lay(each, was);
  if (sameLetters(was, said)) return cur;
  // Only where they change other words than the typings do: else the typings stand.
  const laid = layWords(was, cur, said);
  return laid.met ? cur : laid.runs;
}

/**
 * A line's words on a page the saves hold (A25): the page's words stand, and only what is fresh
 * changes them, each in the order as the change it is, laid on the words as they stand then
 * (`layOver`): a typing; an undo of a saved typing; a redo of one. Saved typings are never laid
 * again: they say whose words stand where, so where a fresh typing meets a later saved one, the
 * saved one's words stand. An undo or a redo is all or nothing: where anybody's change since met a
 * word of it, it changes nothing, and an undo is told not taken back. An undo that takes a typing
 * back lets an earlier undo that typing held take back its own (decided again). `as it is`:
 * nothing fresh on the line; null: a line this does not say (loose words beside things).
 */
function wordsLaid(
  all: ReadonlyArray<Placed>,
  page: ReadonlyArray<WordRun>,
  saved: (step: OpStep) => boolean,
  undosOf: (key: string) => ReadonlyArray<Placed>,
  lose: (one: LostOp) => void,
  /** The marks a typing whose undo did not take had taken out of the line: they stay out. */
  keepOut: (id: Id) => void,
): ReadonlyArray<WordRun> | "as it is" | null {
  if (all.some(({ op }) => op.op !== "runs" && op.op !== "text")) return null;
  const isSaved = (stamp: Stamp, file: string) => saved({ ...stamp, file, ops: [] });
  const typings = all.flatMap((one) => {
    const [typing] = typingsOf([one]);
    if (typing === undefined) return [];
    const from = new Set(wordsIn(typing.op.from));
    const to = new Set(wordsIn(typing.op.to));
    // A thing its own step put in among these words, named by no id yet (an agent's write names
    // it ""): the one that step put into this line.
    const line = "id" in one.op ? one.op.id : "";
    const own = one.step.ops.flatMap((op) =>
      op.op === "insert" && op.parent === line ? [op.id] : [],
    );
    const named = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
      own.length !== 1
        ? runs
        : runs.map((run) =>
            typeof run === "object" && "node" in run && run.node === ""
              ? { ...run, node: own[0]! }
              : run,
          );
    return [
      {
        one,
        from: named(typing.op.from),
        to: named(typing.op.to),
        added: new Set([...to].filter((word) => !from.has(word))),
        removed: new Set([...from].filter((word) => !to.has(word))),
        saved: saved(one.step),
        whole: typing.whole,
      },
    ];
  });
  type Typed = (typeof typings)[number];
  /** The marks the saved line holds. */
  const onPage = new Set(keptIn(page));
  /** The marks a typing took out of its line: named in the words it typed on, not in its own. */
  const marksOf = (typed: Typed): ReadonlyArray<Id> => {
    const stays = new Set(keptIn(typed.to));
    return keptIn(typed.from).filter((id) => !stays.has(id));
  };

  const byStamp = (a: Typed, b: Typed) => (later(a.one.stamp, b.one.stamp) ? 1 : -1);
  // Her own next typing of the line, typed on what this one made (a canvas sends a word as she
  // types it, step by step): one tab's, standing, the earliest.
  const nextOf = (typed: Typed) =>
    typed.whole || !typed.one.live
      ? undefined
      : typings
          .filter(
            (other) =>
              !other.whole &&
              other.one.live &&
              other.one.step.seat === typed.one.step.seat &&
              later(other.one.stamp, typed.one.stamp) &&
              sameLetters(other.from, typed.to),
          )
          .toSorted(byStamp)[0];
  /** Her own typing of the line this one was typed on. */
  const prevOf = (typed: Typed) => typings.find((other) => nextOf(other) === typed);
  /** A typing and her own later ones on what it made: the states her word went through from it. */
  const chainOf = (typed: Typed): ReadonlyArray<Typed> => {
    const out = [typed];
    for (let next = nextOf(typed); next !== undefined; next = nextOf(next)) out.push(next);
    return out;
  };
  type Event = {
    readonly at: Stamp;
    readonly kind: "lay" | "undo" | "redo";
    readonly typed: Typed;
  };
  const events: Array<Event> = [];
  for (const typed of typings) {
    const { one } = typed;
    if (one.live && !typed.saved) events.push({ at: one.stamp, kind: "lay", typed });
    // A typing on the saved line taken back by an undo before any save held either: laid, then
    // taken back, as one decision with its marks; another's later typing in her words holds the undo (else his words
    // had no ground and went, and her marks came back by their deletions' places).
    else if (
      !typed.saved &&
      one.undoneBy !== undefined &&
      !isSaved(one.undoneBy, one.step.file) &&
      !undosOf(stepKey(one.stamp)).some((undo) => undo.undoneBy !== undefined) &&
      // Typed on the saved line as it stands (else the saves moved on past it, and the two lay
      // nothing on it).
      sameLetters(typed.from, page)
    ) {
      events.push({ at: one.stamp, kind: "lay", typed });
      events.push({ at: one.undoneBy, kind: "undo", typed });
    } else if (one.live) {
      // Saved, its saved undo taken back afresh: a redo.
      const redo = undosOf(stepKey(one.stamp)).find(
        (undo) =>
          isSaved(undo.stamp, undo.step.file) &&
          undo.undoneBy !== undefined &&
          !isSaved(undo.undoneBy, undo.step.file),
      )?.undoneBy;
      if (redo !== undefined) events.push({ at: redo, kind: "redo", typed });
      // Saved taken back, now held by another's fresh work in it: it stands again (decided again).
      else if (
        undosOf(stepKey(one.stamp)).some(
          (undo) =>
            isSaved(undo.stamp, undo.step.file) &&
            undo.heldBy !== undefined &&
            !isSaved(undo.heldBy, undo.step.file),
        )
      )
        events.push({ at: one.stamp, kind: "redo", typed });
    } else if (typed.saved && one.undoneBy !== undefined && !isSaved(one.undoneBy, one.step.file))
      events.push({ at: one.undoneBy, kind: "undo", typed });
    else if (typed.saved && one.undoneBy !== undefined) {
      // Its saved undo stands again: the redo that took that undo back is taken back afresh.
      const again = undosOf(stepKey(one.undoneBy)).find(
        (redo) =>
          isSaved(redo.stamp, redo.step.file) &&
          redo.undoneBy !== undefined &&
          !isSaved(redo.undoneBy, redo.step.file),
      )?.undoneBy;
      if (again !== undefined) events.push({ at: again, kind: "undo", typed });
    }
  }
  // A saved undo of a saved typing that another's later typing held (it wrote over, inside or
  // amid her words): told not taken back, whatever is fresh here (the save decided it).
  const tell = (undo: Placed, by: Typed) => {
    if (by.one.step.seat === undo.step.seat) return;
    lose({
      step: undo.step,
      op: undo.op,
      by: { seat: by.one.stamp.seat, clock: by.one.stamp.clock },
      kept: by.saved ? "saved" : "unsaved",
    });
  };
  const holderOf = (typed: Typed) => {
    const made = `s:${typed.one.stamp.seat}:${String(typed.one.stamp.clock)}:`;
    return typings.find(
      (other) =>
        other !== typed &&
        other.one.live &&
        later(other.one.stamp, typed.one.stamp) &&
        ([...typed.added].some((word) => other.removed.has(word)) ||
          (other.one.op.op === "runs" &&
            keptIn(other.one.op.to).some((id) => id.startsWith(made)))),
    );
  };
  for (const typed of typings) {
    const { one } = typed;
    const undoneBy = one.undoneBy;
    if (!typed.saved || one.live || undoneBy === undefined) continue;
    if (!isSaved(undoneBy, one.step.file)) continue;
    const by = holderOf(typed);
    const undo = undosOf(stepKey(one.stamp)).find(
      (each) => stepKey(each.stamp) === stepKey(undoneBy),
    );
    if (by !== undefined && undo !== undefined) tell(undo, by);
  }

  if (events.length === 0) return "as it is";
  // One undo that takes several typings back takes the newest first, as its maker made them.
  events.sort((a, b) =>
    later(a.at, b.at)
      ? 1
      : later(b.at, a.at)
        ? -1
        : a.kind === "undo" && b.kind === "undo"
          ? later(a.typed.one.stamp, b.typed.one.stamp)
            ? -1
            : 1
          : 0,
  );
  // Whose words these are: a typing that took them out or brought them in.
  const touches = (
    other: Typed,
    words: { before: ReadonlyArray<string>; theirs: ReadonlyArray<string> },
  ) =>
    words.before.some((word) => other.removed.has(word)) ||
    words.theirs.some((word) => other.added.has(word));
  const laid = new Set<Typed>();
  /**
   * Whether `agent`, an agent's write of the line's words whole, never saw `person`'s typing, nor
   * that typing the write's words (A60, the law's first row): the person's words stand against it, whichever
   * came later. Only where the seats say so for sure (`seatKind`): a person never loses by a guess.
   */
  const unseen = (agent: Typed, person: Typed) => {
    if (!agent.whole || person.whole) return false;
    if (seatKind(agent.one.step.seat) !== "mate" || seatKind(person.one.step.seat) !== "person")
      return false;
    const sawOf = (typed: Typed) => new Set(wordsIn(typed.from));
    const [agentSaw, personSaw] = [sawOf(agent), sawOf(person)];
    return (
      [...person.added].every((word) => !agentSaw.has(word)) &&
      [...agent.added].every((word) => !personSaw.has(word))
    );
  };
  // The words met and every word a typing made of them, through each change of them in the order:
  // whose change of these words each typing is.
  const lineage = (typed: Typed, words: { before: ReadonlyArray<string> }) => {
    // Her own word on its way here is these words too: what her own typings before it on the same
    // word took and made (one of them gave way, and this one is a change of what it made).
    const of = new Set(words.before);
    for (let back = prevOf(typed); back !== undefined; back = prevOf(back))
      for (const word of [...back.removed, ...back.added]) of.add(word);
    for (const other of typings.toSorted((a, b) => (later(a.one.stamp, b.one.stamp) ? 1 : -1))) {
      if (other === typed) continue;
      // A typing taken back gave back what it took: its words became the words before it again.
      const [took, gave] = other.one.live
        ? [other.removed, other.added]
        : [other.added, other.removed];
      if ([...took].some((word) => of.has(word))) for (const word of gave) of.add(word);
    }
    return of;
  };
  /** The typings on the line, standing and laid, that changed the words met (or what they became). */
  const competing = (typed: Typed, words: { before: ReadonlyArray<string> }) => {
    const of = lineage(typed, words);
    return typings.filter(
      (other) =>
        other !== typed &&
        other.one.live &&
        (other.saved || laid.has(other)) &&
        [...other.removed].some((word) => of.has(word)),
    );
  };
  // Whose words stood against a typing's: of the typings that touch them, one it had not seen all
  // of (its words were the line it typed on otherwise).
  const standsBy = (typed: Typed, at: Stamp, words: Parameters<typeof touches>[1]) => {
    const saw = new Set(wordsIn(typed.from));
    return typings.find(
      (other) =>
        other !== typed &&
        other.one.live &&
        (other.saved || laid.has(other)) &&
        later(other.one.stamp, at) &&
        touches(other, words) &&
        [...other.added].some((word) => !saw.has(word)),
    );
  };
  let now: ReadonlyArray<WordRun> = own(page);
  /** An undo of a typing, all or nothing: what of it changed nothing since takes it back. */
  const takeBack = (typed: Typed, at: Stamp, told: boolean): boolean => {
    const back = layOver(typed.to, typed.from, now, () => false);
    // Another's later typing inside what this typing put in (a bold, a link) meets it too.
    const made = `s:${typed.one.stamp.seat}:${String(typed.one.stamp.clock)}:`;
    const inside = typings.some(
      (other) =>
        other !== typed &&
        other.one.live &&
        other.one.step.seat !== typed.one.step.seat &&
        later(other.one.stamp, typed.one.stamp) &&
        other.one.op.op === "runs" &&
        keptIn(other.one.op.to).some((id) => id.startsWith(made)),
    );
    if (back.met.length === 0 && !inside) {
      now = back.runs;
      return true;
    }
    if (told) {
      const undo = undosOf(stepKey(typed.one.stamp)).find(
        (one) => stepKey(one.stamp) === stepKey(at),
      );
      const holder = holderOf(typed);
      if (undo !== undefined && holder !== undefined) tell(undo, holder);
    }
    // All or nothing on the line: the marks this typing took out of it stay out with its words
    // (where a save decided otherwise already, its page stands).
    for (const id of marksOf(typed)) if (!typed.saved || !onPage.has(id)) keepOut(id);
    return false;
  };
  for (const { at, kind, typed } of events) {
    if (kind === "lay") {
      // A saved undo of an earlier typing this one works in (inside what it put in, or over its
      // words) is held by it: that typing stands again, and her undo is told not taken back.
      const inside = new Set(keptIn(typed.one.op.op === "runs" ? typed.one.op.to : []));
      for (const held of typings) {
        const undoneBy = held.one.undoneBy;
        if (held === typed || held.one.live || !held.saved || undoneBy === undefined) continue;
        if (!isSaved(undoneBy, held.one.step.file) || !later(at, held.one.stamp)) continue;
        if (held.one.step.seat === typed.one.step.seat) continue;
        const made = `s:${held.one.stamp.seat}:${String(held.one.stamp.clock)}:`;
        const works =
          [...inside].some((id) => id.startsWith(made)) ||
          [...held.added].some((word) => typed.removed.has(word));
        if (!works) continue;
        const again = layOver(held.from, held.to, now, () => false);
        if (again.met.length > 0) continue;
        now = again.runs;
        const undo = undosOf(stepKey(held.one.stamp)).find(
          (each) => stepKey(each.stamp) === stepKey(undoneBy),
        );
        if (undo !== undefined) tell(undo, typed);
        // Her typing stands again, and the marks it took out of the line go out with it again.
        for (const id of marksOf(held)) keepOut(id);
      }
      // Words set whole later than it (an agent's write of the line): it stands nowhere.
      const whole = typings.find(
        (other) =>
          other.whole &&
          other !== typed &&
          other.one.live &&
          (other.saved || laid.has(other)) &&
          later(other.one.stamp, at) &&
          !unseen(other, typed),
      );
      if (whole !== undefined) {
        lose({
          step: typed.one.step,
          op: typed.one.op,
          by: { seat: whole.one.stamp.seat, clock: whole.one.stamp.clock },
          over: true,
        });
        continue;
      }
      // An element its words named that the line no longer holds (a look written nowhere while it
      // held no word): this typing puts it in again where its words have it.
      const standing = new Set(keptIn(now));
      const from = typed.from.filter(
        (run) => typeof run === "string" || "break" in run || standing.has(run.node),
      );
      const over = layOver(
        from,
        typed.to,
        now,
        (words) =>
          words.before.length === 0
            ? // Two puttings-in at one place: whose words theirs are.
              typings.some(
                (other) =>
                  other !== typed &&
                  other.one.live &&
                  (other.saved || laid.has(other)) &&
                  later(other.one.stamp, at) &&
                  words.theirs.some((word) => other.added.has(word)),
              )
            : competing(typed, words).some(
                (other) =>
                  // An agent's whole write gives way to a person's typing it never saw, and a
                  // person's typing stands against one that never saw it, whichever came later.
                  !unseen(other, typed) && (unseen(typed, other) || later(other.one.stamp, at)),
              ),
        (word, words) => !lineage(typed, words).has(word),
      );
      // Words set whole stand whole where nothing later stands on the line.
      const after = typings.some(
        (other) =>
          other !== typed &&
          other.one.live &&
          (other.saved || laid.has(other)) &&
          later(other.one.stamp, at),
      );
      // ... and an agent's whole write lays its words as the change they are where a person's
      // typing it never saw stands on the line.
      const overPerson = typings.some(
        (other) => other.one.live && (other.saved || laid.has(other)) && unseen(typed, other),
      );
      now = typed.whole && !after && !overPerson ? typed.to : over.runs;
      laid.add(typed);
      for (const meeting of over.met) {
        const other = standsBy(typed, NEVER, meeting);
        if (meeting.stood === "theirs")
          lose({
            step: typed.one.step,
            op: typed.one.op,
            ...(other === undefined
              ? {}
              : { by: { seat: other.one.stamp.seat, clock: other.one.stamp.clock } }),
            over: true,
          });
        else if (other !== undefined) {
          // Hers gave way: told by her latest typing of the word on the line (a later one still
          // to come decides itself).
          const last = chainOf(other).findLast((one) => one.saved || laid.has(one)) ?? other;
          lose({
            step: last.one.step,
            op: last.one.op,
            by: { seat: at.seat, clock: at.clock },
            over: true,
          });
        }
      }
    } else if (kind === "redo") {
      const again = layOver(typed.from, typed.to, now, () => false);
      if (again.met.length === 0) now = again.runs;
    } else if (takeBack(typed, at, true))
      // The typings this one held taken back: their own undos, saved, decided again.
      for (const held of typings)
        if (
          held !== typed &&
          held.saved &&
          !held.one.live &&
          held.one.undoneBy !== undefined &&
          isSaved(held.one.undoneBy, held.one.step.file) &&
          later(typed.one.stamp, held.one.stamp) &&
          [...held.added].some((word) => typed.removed.has(word))
        )
          takeBack(held, held.one.undoneBy, false);
  }
  return now;
}

/** Words with each element among them as one thing, kept whole: what it holds is its own. */
const own = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
  runs.map((run): WordRun =>
    typeof run === "string" || "break" in run ? run : { node: run.node, runs: [], kept: true },
  );

/** The ids of the elements a run of words keeps, in document order. */
const keptIn = (runs: ReadonlyArray<WordRun>): ReadonlyArray<Id> =>
  runs.flatMap((run) =>
    typeof run === "string" || "break" in run ? [] : [run.node, ...keptIn(run.runs)],
  );

/**
 * What a person typed in an element, written by the canvas's own `words` edit on the element
 * read where it stands; its inline elements are named by their ids. False: refused.
 */
function writeWords(doc: Doc, el: El, typed: ReadonlyArray<WordRun>): boolean {
  // Words never take an element out (a deletion is its own op): one the words do not name (put in
  // after them, unseen by the typer, or lost in the laying of two people's) steps out and goes back
  // to its place among the elements after; what is elsewhere now is left out of them. An element
  // among them keeps the words it holds: those are its own value, written by its own key
  // (`nested`), never by its holder's.
  const stay = (list: ReadonlyArray<WordRun>, holder: Id): ReadonlyArray<WordRun> =>
    list.flatMap((run): Array<WordRun> => {
      if (typeof run === "string" || "break" in run) return [run];
      // One taken away stands nowhere: the words stand without it.
      const one = elOf(doc, run.node);
      if (one === undefined) return [];
      // One put elsewhere after them (out, or into a group of its own) is left out of them.
      if (one.parent?.id !== holder) return [];
      return [{ ...run, kept: true }];
    });
  const runs = seamed(stay(typed, el.id));
  // Its line breaks are words: the words' own breaks are written anew, never kept beside them.
  for (const kid of elementsIn(el).toReversed())
    if (kid.tag === "br") cut(doc, elOf(doc, idOfKid(doc, kid))!);
  // What the words name, and all an element kept whole holds: its own words are its own key's,
  // and a mark inside it stays where it stands (it was taken out and laid back with a blank).
  const namesIn = (list: ReadonlyArray<WordRun>): ReadonlyArray<Id> =>
    list.flatMap((run) => {
      if (typeof run === "string" || "break" in run) return [];
      const whole = run.kept === true ? elOf(doc, run.node) : undefined;
      return whole === undefined ? [run.node, ...namesIn(run.runs)] : idsIn(doc, whole);
    });
  const named = new Set(namesIn(runs));
  const later: Array<{ one: El; holder: Id; n: number; block: string; ids: ReadonlyArray<Id> }> =
    [];
  const look = (holder: El) =>
    elementsIn(holder).forEach((kid, n) => {
      const id = idOfKid(doc, kid);
      const one = named.has(id) ? undefined : elOf(doc, id);
      if (one === undefined) {
        const inner = elOf(doc, id);
        if (inner !== undefined) look(inner);
        return;
      }
      later.push({
        one,
        holder: holder.id,
        n,
        block: asBlock(sourceOf(one)),
        ids: idsIn(doc, one),
      });
    });
  look(el);
  for (const { one } of later.toReversed()) cut(doc, one);
  const done = wordsOn(doc, el, runs);
  for (const { holder, n, block, ids } of later) {
    const into = elOf(doc, holder);
    if (into !== undefined)
      place(
        doc,
        into,
        Math.min(n, elementsIn(into).length),
        block,
        (k) => ids[k] ?? nextOf(ids[0]!, k),
      );
  }
  return done;
}

function wordsOn(doc: Doc, el: El, runs: ReadonlyArray<WordRun>): boolean {
  const parent = el.parent;
  if (parent === null) return false;
  const chain: Array<El> = [];
  for (let at: El | null = el; at !== null && at !== doc.root; at = at.parent) chain.unshift(at);
  const head = `${doc.before}${doc.root.open}${chain
    .slice(0, -1)
    .map(({ open }) => open)
    .join("")}`;
  const tail = `${chain
    .slice(0, -1)
    .toReversed()
    .map(({ tag }) => `</${tag}>`)
    .join("")}${doc.root.close}${doc.after}`;
  const text = `${head}${sourceOf(el)}${tail}`;
  const tree = readScreen(text);
  let node = tree.nodes.get(tree.body)!;
  for (const _ of chain) {
    const next = node.children[0];
    if (next === undefined) return false;
    node = tree.nodes.get(next)!;
  }
  // Its elements' ids, by the node each is in this reading.
  const nodes: Array<NodeId> = [];
  const gather = (at: NodeId) => {
    nodes.push(at);
    for (const child of tree.nodes.get(at)!.children) gather(child);
  };
  gather(node.id);
  const ids = idsIn(doc, el);
  if (ids.length !== nodes.length) return false;
  const nodeOf = new Map(ids.map((id, at) => [id, nodes[at]!] as const));
  const nameOf = (list: ReadonlyArray<WordRun>): Array<WordRun> | null => {
    const out: Array<WordRun> = [];
    for (const run of list) {
      if (typeof run === "string" || "break" in run) {
        out.push(run);
        continue;
      }
      const there = nodeOf.get(run.node);
      const inner = nameOf(run.runs);
      if (there === undefined || inner === null) return null;
      out.push({ ...run, node: there, runs: inner });
    }
    return out;
  };
  const translated = nameOf(runs);
  if (translated === null) return false;
  const written = applyEdit(text, { kind: "words", node: node.id, runs: translated }, null);
  if (written === null || !written.text.startsWith(head) || !written.text.endsWith(tail))
    return false;
  const source = written.text.slice(head.length, written.text.length - tail.length);
  const shapes = shapesIn(doc, parent, source);
  // Each element of the written piece by its id, in document order: one kept as written with all it holds.
  const keptIds = (list: ReadonlyArray<WordRun>): ReadonlyArray<Id> =>
    list.flatMap((run) => {
      if (typeof run === "string" || "break" in run) return [];
      const whole = run.kept === true ? elOf(doc, run.node) : undefined;
      return whole === undefined ? [run.node, ...keptIds(run.runs)] : idsIn(doc, whole);
    });
  const kept = [el.id, ...keptIds(runs)];
  if (shapes?.length !== 1) return false;
  // A line break among the words is named by nobody: its name comes from the element that holds
  // it, the same at every Mate, and it never takes the name of what stands after it.
  const names: Array<Id> = [];
  let next = 0;
  const give = (shape: Shape, broken: Id | null) => {
    const own = kept[next];
    const isBreak =
      broken !== null &&
      shape.tag === "br" &&
      (own === undefined || entryOf(doc, own)?.tag !== "br");
    const id = isBreak ? broken : (own ?? `?:${el.id}:${String(names.length)}`);
    if (!isBreak) next++;
    names.push(id);
    let breaks = 0;
    for (const kid of shape.kids)
      if (typeof kid !== "string")
        give(kid, kid.tag === "br" ? `${id}/br${String(breaks++)}` : null);
  };
  give(shapes[0]!, null);
  const [made] = elsOf(shapes, parent, (n) => names[n]!);
  for (const one of pieceOf(el)) doc.byId.delete(one.id);
  el.open = made!.open;
  el.close = made!.close;
  el.attributes = made!.attributes;
  el.kids = made!.kids;
  for (const kid of el.kids) if (isEl(kid)) kid.parent = el;
  for (const one of pieceOf(el)) doc.byId.set(one.id, one);
  return true;
}

/** One part of a page outside its body (SAVES-OPS §2 `outer`): its name and its range. */
interface OuterPart {
  readonly part: string;
  readonly from: number;
  readonly to: number;
  /** The title and the viewport: the `head` op's, a neighbour for a new part, never one itself. */
  readonly anchor?: true;
}
const OUTERS = new Map<
  string,
  { parts: ReadonlyArray<OuterPart>; headStart: number | null; headEnd: number | null }
>();
/** A short name of a text that has none of its own: the same text, the same name, on every Mate. */
const nameOfText = (text: string) => {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
};
/**
 * The parts of a page outside its body, in document order: its doctype, the html element's start
 * tag, and each element or comment of its head but the title and the viewport (the `head` op's),
 * by what it is; and where the head ends, where a new part goes.
 */
function outerParts(text: string): {
  parts: ReadonlyArray<OuterPart>;
  headStart: number | null;
  headEnd: number | null;
} {
  return recent(OUTERS, text, () => {
    // Only what stands outside the page's own root (a page's body, a component's template).
    const read = readPage(text);
    const rootStart = read.before.length;
    const rootEnd = text.length - read.after.length;
    const outside = (from: number, to: number) => to <= rootStart || from >= rootEnd;
    const document = parse(text, { sourceCodeLocationInfo: true });
    const parts: Array<OuterPart> = [];
    const counts = new Map<string, number>();
    // A part with something of its own is named by it; others by their kind and their text, so
    // a part's name never hangs on how many stand before it (another's part put in first).
    const push = (kind: string, named: boolean, from: number, to: number) => {
      if (!outside(from, to)) return;
      // What stands after the root is named so, and goes back after it.
      const side = from >= rootEnd ? `after:${kind}` : kind;
      const name = named ? side : `${side}:${nameOfText(text.slice(from, to))}`;
      const n = counts.get(name) ?? 0;
      counts.set(name, n + 1);
      parts.push({ part: n === 0 ? name : `${name}#${String(n)}`, from, to });
    };
    let headStart: number | null = null;
    let headEnd: number | null = null;
    for (const node of document.childNodes) {
      const at = node.sourceCodeLocation;
      if (node.nodeName === "#documentType" && at)
        push("doctype", true, at.startOffset, at.endOffset);
      if (node.nodeName !== "html") continue;
      const html = node as DefaultTreeAdapterTypes.Element;
      const start = html.sourceCodeLocation?.startTag;
      if (start) push("html", true, start.startOffset, start.endOffset);
      const head = html.childNodes.find(
        (one): one is DefaultTreeAdapterTypes.Element => one.nodeName === "head",
      );
      if (head === undefined) continue;
      const end = head.sourceCodeLocation?.endTag?.startOffset;
      headEnd = end !== undefined && end <= rootStart ? end : null;
      const begun = head.sourceCodeLocation?.startTag?.endOffset;
      headStart = begun !== undefined && begun <= rootStart ? begun : null;
      for (const one of head.childNodes) {
        const where = one.sourceCodeLocation;
        if (!where) continue;
        if (one.nodeName === "#comment") {
          push("comment", false, where.startOffset, where.endOffset);
          continue;
        }
        if (!("tagName" in one)) continue;
        const attr = (name: string) => one.attrs.find((a) => a.name === name)?.value;
        const tag = one.tagName;
        if (tag === "title" || (tag === "meta" && attr("name") === "viewport")) {
          if (outside(where.startOffset, where.endOffset))
            parts.push({
              part: tag === "title" ? "title" : "meta:viewport",
              from: where.startOffset,
              to: where.endOffset,
              anchor: true,
            });
          continue;
        }
        const own =
          tag === "meta"
            ? (attr("name") ??
              attr("property") ??
              attr("http-equiv") ??
              (attr("charset") === undefined ? undefined : "charset"))
            : tag === "link"
              ? `${attr("rel") ?? ""}:${attr("href") ?? ""}`
              : tag === "script"
                ? attr("src")
                : tag === "base"
                  ? ""
                  : undefined;
        push(
          own === undefined ? tag : `${tag}:${own}`,
          own !== undefined,
          where.startOffset,
          where.endOffset,
        );
      }
    }
    // Comments around the root that the reading keeps outside the head.
    const comments = (nodes: ReadonlyArray<DefaultTreeAdapterTypes.ChildNode>) => {
      for (const one of nodes) {
        const where = one.sourceCodeLocation;
        if (
          one.nodeName === "#comment" &&
          where &&
          !parts.some((p) => p.from === where.startOffset)
        )
          push("comment", false, where.startOffset, where.endOffset);
      }
    };
    comments(document.childNodes);
    // And those HTML hangs in the html element or after the body (a page that leaves its tags out).
    for (const node of document.childNodes)
      if (node.nodeName === "html") {
        const html = node as DefaultTreeAdapterTypes.Element;
        comments(html.childNodes);
        const body = html.childNodes.find((one) => one.nodeName === "body");
        if (body !== undefined && "childNodes" in body) comments(body.childNodes);
      }
    return { parts: parts.toSorted((a, b) => a.from - b.from), headStart, headEnd };
  });
}
/** The text of each part of a page outside its body, by its name. */
const outerTexts = (text: string): ReadonlyMap<string, string> =>
  new Map(
    outerParts(text).parts.flatMap(({ part, from, to, anchor }) =>
      anchor ? [] : [[part, text.slice(from, to)] as const],
    ),
  );

/** The part that says a page has reached its end (`diffPage`, `endPage`). */
const PAGE_END = "after:end";
const HTML_END = /<\/html\s*>/iu;
/**
 * A page that has reached its end (a step's op says so, never a page's saved steps of before):
 * each element that leaves its end tag out with something after it in its parent is closed, so
 * what follows stands after it (cut inside a heading's words, the rest laid after the heading),
 * as is each element still open where the root ends; then the root's end tag and the html
 * element's are written where the page lacks them. The same on any base, one that holds it
 * already too, and its step taken back alike: the page stays ended.
 */
function endPage(doc: Doc): true {
  const closeIn = (holder: El | Shape) => {
    for (let at = 1; at < holder.kids.length; at += 2) {
      const kid = holder.kids[at]!;
      if (typeof kid === "string") continue;
      if (at + 2 < holder.kids.length) closeBefore(doc, kid);
      closeIn(kid);
    }
  };
  closeIn(doc.root);
  closeBefore(doc, doc.root.kids.at(-2));
  const root = doc.root;
  if (root.open !== "" && root.close === "" && !doc.after.includes(`</${root.tag}`))
    doc.after = `\n</${root.tag}>${doc.after}`;
  if (/<html[\s>]/iu.test(doc.before) && !HTML_END.test(doc.after))
    doc.after = `${doc.after}${doc.after.endsWith("\n") ? "" : "\n"}</html>\n`;
  return true;
}

/**
 * One part of the page outside its body written, put in at the head's end where it is not there,
 * or taken away with its line (null). False where the page has no head to put it in.
 */
function writeOuter(
  doc: Doc,
  part: string,
  value: string | null,
  /** What it replaces: the op's `from` (its `to` when taken back); null: it is put in. */
  prior_: string | null,
  after: string | null | undefined,
  /** Every text the ops on this part wrote or found: a part named by its text is any of them. */
  texts: ReadonlyArray<string> = [],
  /** Moved since it was put in: it goes after `after` where it stands. */
  moved = false,
  /** The texts of parts put or moved after `after` later than this one: it goes past those. */
  past: ReadonlyArray<string> = [],
): boolean {
  if (part === PAGE_END) return endPage(doc);
  const tail = `${doc.root.open}${doc.root.close}${doc.after}`;
  const text = `${doc.before}${tail}`;
  const { parts, headStart, headEnd } = outerParts(text);
  // A part named by its text goes by the text it replaces (its name moves with its text).
  const named = (want: string) => parts.find((one) => one.part === want);
  const kind = part.slice(0, part.lastIndexOf(":"));
  const found =
    named(part) ??
    (/:[0-9a-f]{8}(?:#\d+)?$/u.test(part)
      ? parts.find(
          (one) =>
            one.part.startsWith(`${kind}:`) &&
            [prior_, ...texts].includes(text.slice(one.from, one.to)),
        )
      : undefined);
  // What it changes is not on the page (nor anything its ops wrote): nothing to write it on, told;
  // what it takes away is away.
  if (found === undefined && prior_ !== null) return value === null;
  // Moved: taken out where it stands, put in where it was moved to; where that neighbour is gone
  // it stays where it stands.
  if (
    found !== undefined &&
    value !== null &&
    moved &&
    after !== undefined &&
    (after === null || parts.some((one) => one.part === after))
  ) {
    const at = text.slice(found.from, found.to);
    return (
      writeOuter(doc, found.part, null, at, undefined) &&
      writeOuter(doc, part, value, null, after, [], false, past)
    );
  }
  // A new part goes right after the part it was put in after, on a line of its own where that
  // one stands on its own; first: at the head's start (a component's file: at its start).
  if (found === undefined && value !== null && after !== undefined) {
    let prior = after === null ? undefined : parts.find((one) => one.part === after);
    // Past what was put there later, as the course put them, one after another.
    for (let next = prior; next !== undefined;) {
      const end = next.to;
      next = parts.find(
        (one) =>
          one.from >= end &&
          /^\s*$/u.test(text.slice(end, one.from)) &&
          past.includes(text.slice(one.from, one.to)),
      );
      if (next !== undefined) prior = next;
    }
    const at =
      prior !== undefined
        ? prior.to
        : after === null
          ? part.startsWith("after:")
            ? doc.before.length + doc.root.open.length + doc.root.close.length
            : (headStart ??
              parts.find(
                (one) => !one.part.startsWith("after:") && !["doctype", "html"].includes(one.part),
              )?.from ??
              doc.before.length)
          : null;
    if (at !== null) {
      const lineEnd = text.indexOf("\n", at);
      const ownLine = lineEnd >= 0 && /^[ \t]*$/u.test(text.slice(at, lineEnd));
      const indent =
        prior === undefined
          ? /^[ \t]*/u.exec(
              text.slice(
                text.lastIndexOf("\n", (parts.find((one) => one.from >= at)?.from ?? at) - 1) + 1,
              ),
            )![0]
          : /^[ \t]*/u.exec(text.slice(text.lastIndexOf("\n", prior.from - 1) + 1))![0];
      const written = ownLine
        ? `${text.slice(0, lineEnd + 1)}${indent}${value}\n${text.slice(lineEnd + 1)}`
        : prior === undefined && after === null && headStart === null && !part.startsWith("after:")
          ? `${text.slice(0, at)}${value}\n${text.slice(at)}`
          : `${text.slice(0, at)}${value}${text.slice(at)}`;
      return settle(written);
    }
  }
  if (found === undefined && value !== null && part.startsWith("after:")) {
    // After the root, before the html element's end where there is one, on a line of its own.
    const close = doc.after.search(/<\/html\s*>/iu);
    const at = close < 0 ? doc.after.length : close;
    const lead = doc.after.slice(0, at);
    doc.after = `${lead}${lead === "" || lead.endsWith("\n") ? "" : "\n"}${value}\n${doc.after.slice(at)}`;
    return true;
  }
  let written: string;
  if (found !== undefined) {
    if (value === null) {
      const start = text.lastIndexOf("\n", found.from - 1) + 1;
      const end = text.indexOf("\n", found.to);
      const own =
        /^[ \t]*$/u.test(text.slice(start, found.from)) &&
        end >= 0 &&
        /^[ \t]*$/u.test(text.slice(found.to, end));
      written = own
        ? text.slice(0, start) + text.slice(end + 1)
        : text.slice(0, found.from) + text.slice(found.to);
    } else written = text.slice(0, found.from) + value + text.slice(found.to);
  } else {
    if (value === null) return true;
    // No head of its own (a component, a page that leaves it out): right before its root.
    const end = headEnd ?? doc.before.length;
    const start = text.lastIndexOf("\n", end - 1) + 1;
    // On the line before the head's end, at the indentation of the head's last part.
    if (/^[ \t]*$/u.test(text.slice(start, end))) {
      const last = parts.findLast((one) => one.to <= end && !one.part.startsWith("html"));
      const indent =
        last === undefined
          ? headEnd === null
            ? text.slice(start, end)
            : `${text.slice(start, end)}${doc.unit}`
          : /^[ \t]*/u.exec(text.slice(text.lastIndexOf("\n", last.from - 1) + 1))![0];
      written = `${text.slice(0, start)}${indent}${value}\n${text.slice(start)}`;
    } else written = `${text.slice(0, end)}${value}\n${text.slice(end)}`;
  }
  return settle(written);
  /** The page with one part written: before its root, or after it. */
  function settle(text: string): boolean {
    const head = `${doc.before}${doc.root.open}${doc.root.close}`;
    if (text.startsWith(head)) {
      doc.after = text.slice(head.length);
      return true;
    }
    if (!text.endsWith(tail)) return false;
    doc.before = text.slice(0, text.length - tail.length);
    return true;
  }
}

/** A style, script or comment among what a page draws: its name, text, holder and neighbour. */
interface InnerPart {
  readonly part: string;
  readonly text: string;
  readonly parent: NodeId;
  /** The drawn element right before it in its holder; null: none. */
  readonly after: NodeId | null;
  /** Where among its holder's words, where those hold any. */
  readonly among?: DesignAmong;
}
const INNERS = new Map<string, ReadonlyArray<InnerPart>>();
/**
 * What stands among what a page draws but draws nothing (a style, a script, a comment), named
 * `in:<kind>:<text's name>` (a script with a source by it), each with the drawn element holding it
 * and the one right before it there.
 */
function innerParts(text: string, tree: ScreenTree): ReadonlyArray<InnerPart> {
  return recent(INNERS, text, () => {
    const byStart = new Map<number, NodeId>();
    for (const node of tree.nodes.values()) byStart.set(node.range[0], node.id);
    const root = tree.nodes.get(tree.body)!;
    const document = parse(text, { sourceCodeLocationInfo: true });
    const out: Array<InnerPart> = [];
    const counts = new Map<string, number>();
    const find = (
      nodes: ReadonlyArray<DefaultTreeAdapterTypes.ChildNode>,
    ): DefaultTreeAdapterTypes.Element | undefined => {
      for (const node of nodes) {
        if (!("tagName" in node)) continue;
        if (node.sourceCodeLocation?.startOffset === root.range[0]) return node;
        const inner = find(node.childNodes);
        if (inner !== undefined) return inner;
      }
      return undefined;
    };
    const holder = find(document.childNodes);
    const walk = (el: DefaultTreeAdapterTypes.Element, id: NodeId) => {
      let prior: NodeId | null = null;
      const kids =
        el.tagName === "template"
          ? (el as DefaultTreeAdapterTypes.Template).content.childNodes
          : el.childNodes;
      // Words among a box's blocks (not a line of words, which `runs` say): a part of their own.
      // (A style or script among a line's words leaves it a line: those words stay `runs`.)
      const drawnKids = el.childNodes.filter(
        (one): one is DefaultTreeAdapterTypes.Element =>
          "tagName" in one && !UNDRAWN.has(one.tagName),
      );
      const aLine = drawnKids.every((one) => {
        const node = byStart.get(one.sourceCodeLocation?.startOffset ?? -1);
        const kid = node === undefined ? undefined : tree.nodes.get(node);
        return kid !== undefined && (kid.tag === "br" || INLINE_ELEMENTS.has(kid.tag));
      });
      const loose =
        tree.nodes.get(id)!.children.length > 0 &&
        !writesWords(tree, id) &&
        !(aLine && el.tagName !== "body");
      for (const node of kids) {
        const where = node.sourceCodeLocation;
        if (!where) continue;
        // What stands inside the holder's own tags; and after the body's end, the end of the body
        // as HTML reads it (a comment there is nothing, as white space is).
        const content = tree.nodes.get(id)!;
        const contentEnd = content.endTag?.[0] ?? content.range[1];
        const trailing = id === tree.body && where.startOffset >= content.range[1];
        if (trailing && node.nodeName === "#comment") continue;
        if (
          !trailing &&
          (where.startOffset < content.startTag[1] || where.startOffset >= contentEnd)
        )
          continue;
        if (loose && node.nodeName === "#text") {
          // Words that run on past the body's end are the body's last words, as HTML reads them;
          // its own end tags among them read as white space, each as long as it is.
          const pastEnd = id === tree.body && where.endOffset > content.range[1];
          const raw = (
            pastEnd
              ? text.slice(where.startOffset, where.endOffset)
              : text.slice(where.startOffset, Math.min(where.endOffset, contentEnd))
          ).replace(/<\/(?:body|html)\s*>/giu, (tag) => " ".repeat(tag.length));
          const words = raw.trim();
          if (words === "") continue;
          const from = where.startOffset + raw.indexOf(words);
          const holderNode = tree.nodes.get(id)!;
          const gapFrom = prior === null ? holderNode.startTag[1] : tree.nodes.get(prior)!.range[1];
          const nextDrawn = kids
            .slice(kids.indexOf(node) + 1)
            .find(
              (one) => "tagName" in one && byStart.has(one.sourceCodeLocation?.startOffset ?? -1),
            );
          const gapTo =
            nextDrawn?.sourceCodeLocation?.startOffset ??
            holderNode.endTag?.[0] ??
            holderNode.range[1];
          const strip = (raw: string) =>
            raw.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/giu, "");
          const before = strip(text.slice(gapFrom, from));
          const beyond = strip(text.slice(from + words.length, gapTo));
          const name = `in:words:${nameOfText(words)}`;
          const n = counts.get(name) ?? 0;
          counts.set(name, n + 1);
          out.push({
            part: n === 0 ? name : `${name}#${String(n)}`,
            text: words,
            parent: id,
            after: prior,
            among: {
              chars: before.replace(/\s/gu, "").length,
              spaceBefore: /\s$/u.test(before),
              spaceAfter: /^\s/u.test(beyond),
            },
          });
          continue;
        }
        const undrawn =
          node.nodeName === "#comment" || ("tagName" in node && UNDRAWN.has(node.tagName));
        if (undrawn) {
          const piece = text.slice(where.startOffset, where.endOffset);
          const src =
            "tagName" in node ? node.attrs.find((a) => a.name === "src")?.value : undefined;
          const kind =
            node.nodeName === "#comment"
              ? "comment"
              : (node as DefaultTreeAdapterTypes.Element).tagName;
          const name = `in:${kind}:${src ?? nameOfText(piece)}`;
          const n = counts.get(name) ?? 0;
          counts.set(name, n + 1);
          // Where among the words of its gap: the drawn neighbours' ends bound the gap.
          const holderNode = tree.nodes.get(id)!;
          const gapFrom = prior === null ? holderNode.startTag[1] : tree.nodes.get(prior)!.range[1];
          const nextDrawn = kids
            .slice(kids.indexOf(node) + 1)
            .find(
              (one) => "tagName" in one && byStart.has(one.sourceCodeLocation?.startOffset ?? -1),
            );
          const gapTo =
            nextDrawn?.sourceCodeLocation?.startOffset ??
            holderNode.endTag?.[0] ??
            holderNode.range[1];
          const strip = (raw: string) =>
            raw.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/giu, "");
          const before = strip(text.slice(gapFrom, where.startOffset));
          const beyond = strip(text.slice(where.endOffset, gapTo));
          out.push({
            part: n === 0 ? name : `${name}#${String(n)}`,
            text: piece,
            parent: id,
            after: prior,
            ...(/\S/u.test(before + beyond)
              ? {
                  among: {
                    chars: before.replace(/\s/gu, "").length,
                    spaceBefore: /\s$/u.test(before),
                    spaceAfter: /^\s/u.test(beyond),
                  },
                }
              : {}),
          });
          continue;
        }
        if (!("tagName" in node)) continue;
        const child = byStart.get(where.startOffset);
        if (child === undefined) continue;
        walk(node, child);
        prior = child;
      }
    };
    if (holder !== undefined) walk(holder, tree.body);
    return out;
  });
}

/**
 * A style, script or comment among what the page draws written (SAVES-OPS §2 `outer`, `in:…`):
 * found by the texts its ops wrote and taken out, then put in where it now stands, right after
 * the element `after` in `parent` (first there where null). False where its holder is gone.
 */
function writeInner(
  doc: Doc,
  value: string | null,
  prior: string | null,
  parent: Id,
  after: Id | null,
  texts: ReadonlyArray<string>,
  places: ReadonlyArray<Id>,
  among?: DesignAmong,
  /** Loose words named by their place: found only where its ops said they stood, never by text. */
  spots?: ReadonlyArray<{ readonly parent: Id; readonly after: Id | null }>,
): boolean {
  const holder = parent === "body" ? doc.root : elOf(doc, parent);
  const known = [prior, ...texts].filter((one): one is string => one !== null);
  // Take out where it stands: in its holder, or anywhere the fold has made an object.
  const takeOut = (el: El, gap?: number): boolean => {
    for (const [at, kid] of el.kids.entries()) {
      if (typeof kid !== "string" || (gap !== undefined && at !== gap)) continue;
      // The longest it wrote: a part grown since holds what it was before.
      const hit = known
        .filter((one) => kid.includes(one))
        .toSorted((x, y) => y.length - x.length)[0];
      if (hit === undefined) continue;
      const from = kid.indexOf(hit);
      const line = kid.lastIndexOf("\n", from - 1);
      const end = kid.indexOf("\n", from + hit.length);
      const own =
        line >= 0 &&
        /^[ \t]*$/u.test(kid.slice(line + 1, from)) &&
        (end < 0 || /^[ \t]*$/u.test(kid.slice(from + hit.length, end)));
      el.kids[at] = own
        ? kid.slice(0, line) + kid.slice(end < 0 ? kid.length : end)
        : kid.slice(0, from) + kid.slice(from + hit.length);
      return true;
    }
    return false;
  };
  // Out of every place its ops said it stood (it stands once: the new holder's own html may hold it
  // already), else anywhere words stand beside things: never words that are an element's own (a
  // box holding no box), which only share their text.
  const named = places.flatMap((id) => {
    const el = id === "body" ? doc.root : elOf(doc, id);
    return el === undefined || el === holder ? [] : [el];
  });
  // A place its ops named that is gone took the words with it: words of the same text elsewhere
  // are another element's own.
  const wentWith = places.some((id) => id !== "body" && elOf(doc, id) === undefined);
  // Named by their place: out of the gap right after the element its latest op there named in its
  // holder (in that holder anywhere where the gap holds none of them: a neighbour moved since),
  // once; a holder gone took them with it.
  const inGap = ({ parent: at, after: before }: { parent: Id; after: Id | null }): boolean => {
    const el = at === "body" ? doc.root : elOf(doc, at);
    if (el === undefined) return false;
    const index =
      before === null ? -1 : elementsIn(el).findIndex((kid) => idOfKid(doc, kid) === before);
    return ((before === null || index >= 0) && takeOut(el, 2 * (index + 1))) || takeOut(el);
  };
  // A holder taken away: what went out of it is out, also where else its ops said it stood (the
  // page a fold starts from may hold it there); what goes into it cannot, told.
  if (holder === undefined) {
    if (value === null) spots?.toReversed().some(inGap);
    return value === null;
  }
  const stood =
    spots !== undefined
      ? spots.toReversed().some(inGap) ||
        spots.some(({ parent: at }) => at !== "body" && elOf(doc, at) === undefined)
      : [holder, ...new Set(named)].map((el) => takeOut(el)).includes(true) ||
        wentWith ||
        [...doc.byId.values()].some(
          (el) =>
            el !== holder &&
            !named.includes(el) &&
            el.kids.some((kid) => typeof kid !== "string") &&
            takeOut(el),
        );
  if (value === null) return true;
  // What it changes is not on the page (nor anything its ops wrote): nothing to write it on, told.
  if (!stood && prior !== null && known.length > 0 && prior !== value) return false;
  const kids = elementsIn(holder);
  const next = after === null ? 0 : kids.findIndex((kid) => idOfKid(doc, kid) === after) + 1;
  const gapAt = 2 * (next <= 0 && after !== null ? kids.length : next);
  const gap = holder.kids[gapAt] as string;
  if (among !== undefined) {
    const [left, right] = amongWords(gap, among);
    holder.kids[gapAt] = `${left}${value}${right}`;
    return true;
  }
  const lead = /^[ \t]*\n[ \t]*/u.exec(gap)?.[0];
  holder.kids[gapAt] = lead === undefined ? `${value}${gap}` : `${lead}${value}${gap}`;
  return true;
}

/** A page's title and size written in its head, as the canvas's `head` edit does. */
function writeHead(doc: Doc, to: Extract<Op, { op: "head" }>["to"]): boolean {
  const tail = `${doc.root.open}${doc.root.close}${doc.after}`;
  const written = applyEdit(`${doc.before}${tail}`, { kind: "head", ...to });
  if (written === null || !written.text.endsWith(tail)) return false;
  doc.before = written.text.slice(0, written.text.length - tail.length);
  doc.width = readScreen(written.text).head.width;
  return true;
}

// ---- The order of steps, and what is taken back --------------------------------------------------

export const stepKey = (step: { readonly seat: string; readonly clock: number }) =>
  `${step.seat}:${String(step.clock)}`;

/**
 * Who stands behind a seat, the one answer to whose a step is where only its stamp is known: a
 * person at a canvas (its Mate's seat, a dot and the tab's own mark), the Mate's own (its seat
 * alone: an agent's write, a hand in the shell), or a save that came from outside, whose maker
 * nobody knows (a commit's, a save not heard here). Read only from the spellings made just below.
 */
export type SeatKind = "person" | "mate" | "unsure";
export const seatKind = (seat: string): SeatKind =>
  seat.includes(".")
    ? "person"
    : seat === "" || seat.startsWith("git-") || seat.includes("~")
      ? "unsure"
      : "mate";
/** A canvas's seat: its Mate's, a dot, the tab's mark. */
export const canvasSeatOf = (mate: string, mark: string) => `${mate}.${mark}`;
/** The seat of a commit's change that no Mate's steps hold. */
export const commitSeatOf = (sha: string) => `git-${sha.slice(0, 12)}`;
/** The seat of a Mate's save whose steps were not heard here. */
export const savedSeatOf = (mate: string, sha: string) => `${mate}~${sha.slice(0, 8)}`;

/** When a thing was done: its step's counter, then its seat. Before every step: the project. */
interface Stamp {
  readonly clock: number;
  readonly seat: string;
}
const NEVER: Stamp = { clock: -Infinity, seat: "" };
/** Whether step `a` comes after `b` in the order: by counter, then by seat. The one order every fold and note keeps. */
export const later = (a: Stamp, b: Stamp): boolean =>
  a.clock > b.clock || (a.clock === b.clock && a.seat > b.seat);

/** Steps by their stamp, by seat and counter: asked per step without a key made for each. */
const byStamp = <T>() => {
  const seats = new Map<string, Map<number, T>>();
  return {
    get: (stamp: Stamp): T | undefined => seats.get(stamp.seat)?.get(stamp.clock),
    set: (stamp: Stamp, value: T) => {
      const clocks = seats.get(stamp.seat) ?? new Map<number, T>();
      clocks.set(stamp.clock, value);
      seats.set(stamp.seat, clocks);
    },
    has: (stamp: Stamp): boolean => seats.get(stamp.seat)?.has(stamp.clock) === true,
  };
};

/**
 * Which ops are taken back: an op is, exactly when an undo that is itself not taken back names its
 * step and does not keep it. Worked out from the newest back, since an undo is always later than
 * what it names; redo is an undo of the undo.
 */
function cancelledOf(steps: ReadonlyArray<OpStep>): {
  readonly cancelled: (step: Stamp, at: number) => boolean;
  /** The undo that took a step back, newest first. */
  readonly takenBy: ReadonlyMap<string, Stamp>;
  /** A step whose things its undo does not take back, by the step of another that holds them. */
  readonly held: ReadonlyMap<string, Stamp>;
} {
  const taken = new Map<string, ReadonlySet<number> | null>();
  const takenBy = new Map<string, Stamp>();
  // The counters of the steps an undo names: a step of none is taken back by none, no key made.
  const clocks = new Set<number>();
  const cancelled = (step: Stamp, at: number) => {
    if (!clocks.has(step.clock)) return false;
    const kept = taken.get(stepKey(step));
    return kept !== undefined && (kept === null || !kept.has(at));
  };
  // Only a step with an undo takes anything back: those, the newest first.
  const undoing = steps.filter((step) => step.ops.some((op) => op.op === "undo"));
  for (const step of undoing.toSorted((a, b) => (later(a, b) ? -1 : later(b, a) ? 1 : 0)))
    step.ops.forEach((op, at) => {
      if (op.op !== "undo" || cancelled(step, at)) return;
      const key = stepKey(op.of);
      const before = taken.get(key);
      clocks.add(op.of.clock);
      if (!takenBy.has(key)) takenBy.set(key, { seat: step.seat, clock: step.clock });
      const keep = op.keep === undefined ? null : new Set(op.keep);
      // Two undos of one step: what either takes back is taken back.
      taken.set(
        key,
        before === undefined
          ? keep
          : before === null || keep === null
            ? null
            : new Set([...before].filter((one) => keep.has(one))),
      );
    });
  const held = new Map(heldOf(steps, taken, takenBy, cancelled));
  // Two agents writing one page anew at once, each on a page without the other's write: of the
  // writes that say the page anew (only those carry `saw`, what their page held), the later stands
  // alone, so the page stands once. An earlier one its page lacked stands nowhere while it stands,
  // unless a later step that says nothing anew (a person's, another's edit) works in what it put
  // in; a page's make or drop is never taken so. Limits: two writes that each keep a titled
  // header are not said anew and both stand, as before; a Mate or canvas that does not read `saw`
  // folds as before, so those agree with each other.
  const anew = steps.filter((step) => step.saw !== undefined);
  if (anew.length > 1) {
    const life = (step: OpStep) => step.ops.some((op) => op.op === "make" || op.op === "drop");
    for (const whole of anew.toSorted((a, b) => (later(a, b) ? -1 : later(b, a) ? 1 : 0))) {
      if (whole.ops.every((_, at) => cancelled(whole, at))) continue;
      for (const step of anew) {
        const key = stepKey(step);
        if (
          step.file !== whole.file ||
          !later(whole, step) ||
          life(step) ||
          taken.get(key) === null ||
          holdsStep(whole.saw!, step.seat, step.clock)
        )
          continue;
        const made = `s:${step.seat}:${String(step.clock)}:`;
        const worked = steps.some(
          (other) =>
            other.saw === undefined &&
            other.file === step.file &&
            later(other, step) &&
            other.ops.some((_, at) => !cancelled(other, at)) &&
            worksOn(other).some((id) => id.startsWith(made)),
        );
        if (worked) continue;
        clocks.add(step.clock);
        taken.set(key, null);
        takenBy.set(key, { seat: whole.seat, clock: whole.clock });
      }
    }
  }
  // A page's drop taken back stays taken back only while no later make of the page stands: the
  // page made again is another page (SAVES-OPS §3), whoever heard which first. Its undo is told
  // to its maker as not taken back, by that make.
  for (const step of steps)
    step.ops.forEach((op, at) => {
      if (op.op !== "drop" || !cancelled(step, at)) return;
      const anew = steps.find(
        (one) =>
          one.file === step.file &&
          later(one, step) &&
          one.ops.some((each, n) => each.op === "make" && !cancelled(one, n)),
      );
      if (anew === undefined) return;
      const key = stepKey(step);
      clocks.add(step.clock);
      taken.set(key, new Set([...(taken.get(key) ?? []), at]));
      held.set(key, { seat: anew.seat, clock: anew.clock });
    });
  return { cancelled, takenBy, held };
}

/**
 * The fold's answer for each op of a file's steps: whether it stands. An op an undo that stands
 * names and does not keep is taken back, unless it made something another's later work holds
 * (`heldOf`), or it is a page's drop a later make took over. Every reader of whether an op stands
 * (the fold, who is told) asks this, never works it out again.
 */
export function standingOf(steps: ReadonlyArray<OpStep>): (step: Stamp, at: number) => boolean {
  const { cancelled } = cancelledOf(steps);
  return (step, at) => !cancelled(step, at);
}

/** The ids of what a step changes, moves, puts into, deletes or brings back. */
export const worksOn = (step: OpStep): ReadonlyArray<Id> =>
  step.ops.flatMap((op) => [
    ...("id" in op && typeof op.id === "string" ? [op.id] : []),
    ...("parent" in op && typeof op.parent === "string" ? [op.parent] : []),
    ...(op.op === "delete" || op.op === "restore" ? op.ids : []),
  ]);

/**
 * The make of its page a step was done on, of `makes` (work belongs to the make it was done on,
 * SAVES-OPS §3): the latest whose things it works on, else the latest before it in the order (a
 * step on the page itself), and where that one was taken back (`stands`), the latest later one
 * that stands, whatever the order; none, the page from before them all. It works on what it changes,
 * moves, puts into, deletes or brings back, never on a neighbour it names (`after`, where a move
 * took it from). One answer for the fold (`heldOf`) and for the Mate that names a make apart
 * (`namedApart`).
 */
export function madeOn(
  step: OpStep,
  makes: ReadonlyArray<OpStep>,
  stands: (make: OpStep) => boolean = () => true,
): OpStep | undefined {
  const of = makes.filter(
    (one) => one.file === step.file && (one.seat !== step.seat || one.clock !== step.clock),
  );
  const named = new Set(
    worksOn(step).flatMap((id) => (id.startsWith("s:") ? [id.slice(2, id.lastIndexOf(":"))] : [])),
  );
  const latest = (list: ReadonlyArray<OpStep>) =>
    list.reduce<OpStep | undefined>(
      (one, other) => (one === undefined || later(other, one) ? other : one),
      undefined,
    );
  const before = latest(of.filter((one) => later(step, one)));
  return (
    latest(of.filter((one) => named.has(stepKey(one)))) ??
    // On the page itself, its make taken back: the latest later make of the name that stands.
    (before === undefined || stands(before)
      ? before
      : (latest(of.filter((one) => later(one, before) && stands(one))) ?? before))
  );
}

/**
 * Of saved steps, each with when it was taken in, those kept once what was taken in at or before
 * `cut` may go: per file a suffix in the order, never a hole in it. A step goes only where every
 * step of its file taken in after `cut`, every step not saved yet (`open`), and every step an
 * undo among those names, is later in the order; one taken in late but early in the order holds the
 * file's later steps until it goes itself, an unsaved one until it is saved. Its makes and drops,
 * and the undos naming them, always stay, and with a kept making whatever keeps it taken back
 * (`takingBackOf`) and every undo of a step kept.
 */
export function keptAfter<T extends { readonly step: OpStep; readonly at: number }>(
  log: ReadonlyArray<T>,
  cut: number,
  open: ReadonlyArray<OpStep> = [],
): ReadonlyArray<T> {
  const from = new Map<string, Stamp>();
  const keep = (step: OpStep) => {
    const was = from.get(step.file);
    if (was === undefined || later(was, step)) from.set(step.file, step);
  };
  for (const { step, at } of log) if (at > cut) keep(step);
  for (const step of open) keep(step);
  // What an undo kept names stays too (an undo of an undo, what that names), until nothing moves.
  for (let moved = true; moved;) {
    moved = false;
    for (const step of [...open, ...log.map((one) => one.step)]) {
      const first = from.get(step.file);
      if (first === undefined || later(first, step)) continue;
      for (const op of step.ops)
        if (op.op === "undo" && later(first, op.of)) {
          from.set(step.file, op.of);
          moved = true;
        }
    }
  }
  // A file's makes and drops stay whole, with the undos that name them: how each reads (made, lost
  // to a page standing, taken away) hangs on those before it, which the project's page cannot say.
  const lives = new Set<string>();
  for (const { step } of log)
    if (step.ops.some((op) => op.op === "make" || op.op === "drop")) lives.add(stepKey(step));
  for (let grew = true; grew;) {
    grew = false;
    for (const { step } of log)
      if (
        !lives.has(stepKey(step)) &&
        step.ops.some((op) => op.op === "undo" && lives.has(stepKey(op.of)))
      ) {
        lives.add(stepKey(step));
        grew = true;
      }
  }
  const keys = new Set(
    log.flatMap(({ step }) => {
      const first = from.get(step.file);
      return lives.has(stepKey(step)) || (first !== undefined && !later(first, step))
        ? [stepKey(step)]
        : [];
    }),
  );
  // A taking back is decided by its whole story (`takingBackOf`): what keeps a kept making stays
  // with it, and so does every undo of a step kept, until nothing more comes.
  const holding = takingBackOf([...log.map(({ step }) => step), ...open]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { step } of log) {
      const key = stepKey(step);
      if (keys.has(key)) continue;
      const holds = [...(holding.get(key) ?? [])].some((making) => keys.has(making));
      const undoes = step.ops.some((op) => op.op === "undo" && keys.has(stepKey(op.of)));
      if (holds || undoes) {
        keys.add(key);
        grew = true;
      }
    }
  }
  return log.filter(({ step }) => keys.has(stepKey(step)));
}

const NO_PAGE_KEEPERS: ReadonlySet<Op["op"]> = new Set(["make", "drop", "undo", "delete"]);
/**
 * Whether another's op on a page keeps it standing when its maker takes the page back (`heldOf`),
 * one answer for the fold and the canvas: work on it does; its make or drop, an undo, an op that
 * says nothing, or a deletion does not (what a deletion took goes with the page anyway, and the
 * page's undo takes nothing of the deleter's).
 */
export const keepsAPage = (op: Op): boolean => !NO_PAGE_KEEPERS.has(op.op) && !saysNothing(op);

/**
 * What an op names in a line's words besides its own element (typed in a look, beside it, over
 * it): its words are laid on those things, and without them they stand nowhere.
 */
export const namedIn = (op: Op): ReadonlyArray<Id> => (op.op === "runs" ? keptIn(op.to) : []);

/** The words a list of runs gives `id` among them, at any depth; undefined: it is not among them. */
const wordsOfIn = (runs: ReadonlyArray<WordRun>, id: Id): ReadonlyArray<WordRun> | undefined => {
  for (const run of runs) {
    if (typeof run === "string" || "break" in run) continue;
    if (run.node === id) return run.runs;
    const inner = wordsOfIn(run.runs, id);
    if (inner !== undefined) return inner;
  }
  return undefined;
};

/**
 * Where `holder` keeps what `undone` put in only by changing the words of the line around it, never
 * inside it (typed beside her look, not in it): that line, which is what it changed. Undefined:
 * it changed the thing itself.
 */
export function lineChangedBy(undone: OpStep, holder: OpStep): Id | undefined {
  const made = new Set(undone.ops.flatMap((op) => (op.op === "insert" ? insertedIds(op) : [])));
  if (holder.ops.some((op) => "id" in op && typeof op.id === "string" && made.has(op.id)))
    return undefined;
  for (const op of holder.ops) {
    if (op.op !== "runs" || made.has(op.id)) continue;
    const named = namedIn(op).filter((id) => made.has(id));
    if (named.length === 0) continue;
    const same = named.every(
      (id) => JSON.stringify(wordsOfIn(op.from, id)) === JSON.stringify(wordsOfIn(op.to, id)),
    );
    return same ? op.id : undefined;
  }
  return undefined;
}

/**
 * A thing or page taken back by its maker stands while anybody's work made after it stands in it
 * (SAVES-OPS §3): a step of another seat later than the making, or one of the maker's own seat
 * later than the undo (he worked on, told it stays); his own steps before the undo are what he
 * takes back. Work in a thing is a change of it or of anything in it, at any depth, or putting
 * something in; in a page, any step on it. What that act put in is kept, all of it, and the step
 * that keeps it is named. Decided from the newest back, so a holder that is itself held is known
 * first; once no such work stands, the thing goes.
 */
function heldOf(
  steps: ReadonlyArray<OpStep>,
  taken: Map<string, ReadonlySet<number> | null>,
  takenBy: ReadonlyMap<string, Stamp>,
  cancelled: (step: Stamp, at: number) => boolean,
): ReadonlyMap<string, Stamp> {
  const held = new Map<string, Stamp>();
  const putting = (step: OpStep) =>
    step.ops.flatMap((op, at) =>
      (op.op === "insert" || op.op === "make") && cancelled(step, at) ? [at] : [],
    );
  const taking = steps.filter((step) => putting(step).length > 0 && taken.has(stepKey(step)));
  if (taking.length === 0) return held;
  const keys = new Set(taking.map(stepKey));
  // Steps that put something in and name it in their own words of a line (`markWords`).
  const named = (runs: ReadonlyArray<WordRun>, ids: ReadonlySet<Id>): boolean =>
    runs.some(
      (run) =>
        typeof run === "object" && "node" in run && (ids.has(run.node) || named(run.runs, ids)),
    );
  const inLines = new Set(
    taking.flatMap((step) => {
      const put = new Set(step.ops.flatMap((op) => (op.op === "insert" ? insertedIds(op) : [])));
      // ... or put it in among a line's words alone (the format press taking a look off a word
      // writes it again as a plain one, its words with it).
      return step.ops.some(
        (op) =>
          (op.op === "runs" && named(op.to, put)) || (op.op === "insert" && op.among !== undefined),
      )
        ? [stepKey(step)]
        : [];
    }),
  );
  const oldest = taking.reduce((one, other) => (later(one, other) ? other : one));
  // `s:<seat>:<clock>:<n>`: the step that made it, as `stepKey` names it.
  const makerOf = (id: Id) => (id.startsWith("s:") ? id.slice(2, id.lastIndexOf(":")) : null);
  // Where each thing was last put or moved in: what is in a thing, at any depth. A move or a
  // restore taken back puts nothing in (a group taken back holds none of what it gathered).
  const parentOf = new Map<Id, { readonly parent: Id; readonly stamp: Stamp }>();
  for (const step of steps)
    step.ops.forEach((op, at) => {
      if (op.op !== "insert" && op.op !== "move" && op.op !== "restore") return;
      if (op.op !== "insert" && cancelled(step, at)) return;
      if (!later(parentOf.get(op.id)?.stamp ?? NEVER, step))
        parentOf.set(op.id, { parent: op.parent, stamp: step });
    });
  // The later work on what a taken-back step made, by that step: on it or in it; for a page made,
  // any step on the page.
  // Every make its maker took back, by file: a later step on the page may keep any of them.
  const madeFiles = Map.groupBy(
    taking.filter((step) => step.ops.some((op) => op.op === "make")),
    (step) => step.file,
  );
  const on = new Map<string, Array<{ readonly step: OpStep; readonly at: number }>>();
  const add = (key: string, step: OpStep, at: number) => {
    const list = on.get(key) ?? [];
    list.push({ step, at });
    on.set(key, list);
  };
  // Work belongs to the make it was done on (`madeOn`): a step keeps a taken-back make only where
  // it was done on that make, not on a later one of the name that stands.
  const makes = steps.filter((step) => step.ops.some((op) => op.op === "make"));
  const stands = (make: OpStep) =>
    make.ops.some((op, at) => op.op === "make" && !cancelled(make, at));
  const madeSince = (page: OpStep, step: OpStep) => madeOn(step, makes, stands) !== page;
  for (const step of steps) {
    if (!later(step, oldest)) continue;
    const own = stepKey(step);
    const pages = madeFiles.get(step.file) ?? [];
    step.ops.forEach((op, at) => {
      if (op.op === "undo" || saysNothing(op)) return;
      if (keepsAPage(op))
        for (const page of pages)
          if (stepKey(page) !== own && !madeSince(page, step)) add(stepKey(page), step, at);
      // A deletion of what a step put in among a line's words, named by that step's own words
      // of the line (a look on part of them), keeps that step whole: else her undo brings back
      // as plain words what he deleted. A thing put in alone goes by its undo as before.
      if (op.op === "delete") {
        for (const id of op.ids) {
          const key = makerOf(id);
          if (key !== null && key !== own && inLines.has(key)) add(key, step, at);
        }
        return;
      }
      const makers = new Set<string>();
      for (const first of [
        "id" in op && typeof op.id === "string" ? op.id : null,
        "parent" in op && typeof op.parent === "string" ? op.parent : null,
        // Words of a line that name what her step put in: laid on it (`namedIn`).
        ...namedIn(op),
      ])
        for (
          let id: Id | undefined | null = first, depth = 0;
          id != null && depth < 64;
          id = parentOf.get(id)?.parent, depth++
        ) {
          const key = makerOf(id);
          if (key !== null && key !== own && keys.has(key)) makers.add(key);
        }
      for (const key of makers) add(key, step, at);
    });
  }
  for (const step of taking.toSorted((a, b) => (later(a, b) ? -1 : later(b, a) ? 1 : 0))) {
    const key = stepKey(step);
    const undo = takenBy.get(key) ?? NEVER;
    const by = on
      .get(key)
      ?.find(
        (one) =>
          one.step.file === step.file &&
          (one.step.seat === step.seat ? later(one.step, undo) : later(one.step, step)) &&
          !cancelled(one.step, one.at),
      );
    if (by === undefined) continue;
    // What it put in stays, and the whole step with it: a line it rewrote to name what it put in
    // (a look on part of the words, a piece pasted into a line) is never taken back from under
    // that thing, its words standing twice.
    taken.set(key, new Set(step.ops.map((_, at) => at)));
    held.set(key, { seat: by.step.seat, clock: by.step.clock });
  }
  return held;
}

/** One op where it stands in the order, and whether it stands at all. */
interface Placed {
  readonly op: Op;
  readonly step: OpStep;
  readonly stamp: Stamp;
  readonly at: number;
  readonly live: boolean;
  /** Taken back: by which undo. */
  readonly undoneBy?: Stamp;
  /** An undo that is itself not taken back. */
  readonly stands?: true;
  /** An undo whose things stand for another's later change of them: by that step (`heldOf`). */
  readonly heldBy?: Stamp;
}
/** One op of one step, whichever fold placed it. */
const placeKey = (one: Said) => `${stepKey(one.stamp)}#${String(one.at)}`;
const beforeIn = (a: Said, b: Said) =>
  later(b.stamp, a.stamp) || (!later(a.stamp, b.stamp) && a.at < b.at);
/** Where a thing goes: after `after`, right after the one its op named (`named`), past what was placed after the neighbour whose place it takes (`past`). */
interface Anchor {
  readonly after: Id | null;
  readonly named: boolean;
  readonly past: Stamp | null;
  /** Where among the words after `after` it goes (its own, or added to a gone neighbour's). */
  readonly among?: DesignAmong;
}
/** A moment in the order: an op's stamp and its place in its step. */
type Said = Pick<Placed, "stamp" | "at">;
/** Before every step. */
const BASE: Said = { stamp: NEVER, at: -1 };
/**
 * When an op's effect comes about in the person's own course: what stands, at its op; what is
 * taken back, at the undo that took it back, and of what one undo takes back the newest first
 * (taking back is exact only in reverse). Negative: `a` comes first.
 */
const effectOrder = (a: Placed, aBack: boolean, b: Placed, bBack: boolean): number => {
  const at = (one: Placed, back: boolean) => (back ? (one.undoneBy ?? NEVER) : one.stamp);
  const [x, y] = [at(a, aBack), at(b, bBack)];
  if (later(x, y)) return 1;
  if (later(y, x)) return -1;
  if (aBack !== bBack) return aBack ? 1 : -1;
  const sooner = beforeIn(a, b) ? -1 : beforeIn(b, a) ? 1 : 0;
  return aBack ? -sooner : sooner;
};

/** Each step once, whichever copy came: a frame heard twice, a step known and also mine. */
const once = (steps: ReadonlyArray<OpStep>) => {
  const seen = new Set<string>();
  return steps.filter((step) => {
    const key = `${stepKey(step)}:${step.file}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** The ops of one file's steps in the order, each with whether it stands. */
export function placedOf(file: string, steps: ReadonlyArray<OpStep>): ReadonlyArray<Placed> {
  const all = once(steps);
  const { cancelled, takenBy, held } = cancelledOf(all);
  return all
    .filter((step) => step.file === file)
    .flatMap((step) =>
      step.ops.map((op, at): Placed => {
        const stamp = { clock: step.clock, seat: step.seat };
        const live = op.op !== "undo" && !cancelled(stamp, at);
        const undoneBy = live ? undefined : takenBy.get(stepKey(stamp));
        const stands = op.op === "undo" && !cancelled(stamp, at);
        // The undo that took its step back, where another's change holds that step's things.
        const of = op.op === "undo" && stands ? stepKey(op.of) : null;
        const by = of === null ? undefined : held.get(of);
        const heldBy =
          by !== undefined && stepKey(takenBy.get(of!) ?? NEVER) === stepKey(stamp)
            ? by
            : undefined;
        return {
          op,
          step,
          stamp,
          at,
          live,
          ...(undoneBy === undefined ? {} : { undoneBy }),
          ...(stands ? { stands: true as const } : {}),
          ...(heldBy === undefined ? {} : { heldBy }),
        };
      }),
    )
    .toSorted((a, b) => (beforeIn(a, b) ? -1 : beforeIn(b, a) ? 1 : 0));
}

/**
 * A look that writes nothing and takes nothing away says nothing: it owns no tokens, and is no
 * work on its element (one comes from a record, a carried step or an agent's page).
 */
const saysNothing = (op: Op) => op.op === "style" && op.add.length === 0 && op.drop.length === 0;

/**
 * What one op sets, by the value it sets: ops on one key decide by the order alone. Null for one
 * that sets no value.
 */
export function valueKeyOf(op: Op): string | null {
  switch (op.op) {
    case "style": {
      if (saysNothing(op)) return null;
      // A look at a width of its own (`md:`) is a value of its own: its tokens say which.
      const token = op.add[0] ?? op.drop[0] ?? "";
      const at = token.startsWith("style:") ? "" : token.slice(0, token.lastIndexOf(":") + 1);
      return `${op.id}|style|${op.prop}|${op.when === undefined ? "" : `${op.when.prop}=${op.when.value}`}|${at}`;
    }
    case "class":
      return `${op.id}|class|${op.name}`;
    case "attr":
      return `${op.id}|attr|${op.name}`;
    case "outer":
      return `outer|${op.part}`;
    case "text":
    case "runs":
      return `${op.id}|words`;
    default:
      return null;
  }
}

/** An op the fold could not keep, and the step that deleted what it needed, when one did. */
export interface LostOp {
  readonly step: OpStep;
  readonly op: Op;
  readonly by?: { readonly seat: string; readonly clock: number };
  /**
   * An undo whose things `by`, later work of another seat, keeps standing (`heldOf`): "saved" where
   * the project's saves hold `by`, else "unsaved" (it may still go with its own Mate's next word).
   */
  readonly kept?: "saved" | "unsaved";
  /** The line `by` changed the words of around the thing, not the thing (`lineChangedBy`). */
  readonly line?: Id;
  /** A typing whose words gave way to `by`'s on the same line: changed, never taken away. */
  readonly over?: true;
}

const STRUCTURE = new Set(["insert", "delete", "restore", "move"]);
type Structural = Extract<Op, { op: "insert" | "delete" | "restore" | "move" }>;

const INNER = new Map<string, readonly [string | null, number]>();
/** The text of a piece's element at a place of its document order, and how many it is. */
const pieceAt = (block: string, at: number): readonly [string | null, number] =>
  recent(INNER, `${String(at)}:${block}`, () => {
    const piece = readPiece(block);
    const node = elementsOfPiece(piece)[at];
    if (node === undefined) return [null, 0];
    const [from, to] = piece.tree.nodes.get(node)!.range;
    return [piece.text.slice(from, to), countIn(piece.tree, node)];
  });

/** By the op whose piece it is: read once while that op is held, whatever else is read. */
const SHAPES = new WeakMap<object, ReadonlyArray<number>>();
/** The parent of each element of `owner`'s piece `html`, by their places in its document order (-1: a top). */
export const parentsIn = (html: string, owner: object): ReadonlyArray<number> => {
  const known = SHAPES.get(owner);
  if (known !== undefined) return known;
  const piece = readPiece(blockOf(html));
  const order = elementsOfPiece(piece);
  const at = new Map(order.map((id, n) => [id, n] as const));
  const parents = order.map((id) => at.get(piece.tree.nodes.get(id)!.parent!) ?? -1);
  SHAPES.set(owner, parents);
  return parents;
};

/** Every element an insert puts in, in its piece's document order: its own id first, then the next ones of its step. */
export const insertedIds = (op: Extract<Op, { op: "insert" }>): ReadonlyArray<Id> =>
  parentsIn(op.html, op).map((_, n) => (n === 0 ? op.id : nextOf(op.id, n)));

/**
 * A page put together from a base and steps on it (SAVES-OPS.md §3), the same whatever base it
 * starts from (one that holds some of the steps already, or none) and whatever order they were
 * heard in. Structure first: every element a step puts, takes away or moves is decided by its
 * ops in the order (a delete stands against what comes after it; a move into what is gone, or
 * into itself, is lost; taken-back ops count as never made) and laid in its parent after its
 * neighbour, past the ones placed there later. Then each value, the latest op that stands, or,
 * every op on it taken back, what stood before the first.
 */
function foldPage(
  file: string,
  base: IdText,
  steps: ReadonlyArray<OpStep>,
  /** Ops that went with a page before it was made again (`fileNow`, by `placeKey`): never laid on this one. */
  wentBefore: ReadonlySet<string> | null = null,
  /** The steps' ops in the order (`placedOf`), where the caller has them already. */
  all: ReadonlyArray<Placed> = placedOf(file, steps),
  /**
   * Which steps the saves hold, where `base` is the saved page: their typings are never laid again
   * (A25), only what is fresh is laid on the page's words as they stand (`wordsLaid`).
   */
  saved?: (step: OpStep) => boolean,
): {
  readonly text: string;
  readonly ids: IdMap;
  readonly lost: ReadonlyArray<LostOp>;
} {
  const placed = wentBefore === null ? all : all.filter((one) => !wentBefore.has(placeKey(one)));
  // The undos naming each step, by its key: whether a saved typing's undo is taken back afresh.
  const undoing = Map.groupBy(
    placed.filter(({ op }) => op.op === "undo"),
    ({ op }) => (op.op === "undo" ? stepKey(op.of) : ""),
  );
  const undoingOf = (key: string): ReadonlyArray<Placed> => undoing.get(key) ?? [];
  const doc = docOf(base.text, base.ids);
  const lost: Array<LostOp> = [];
  // A page's body is never put in, taken away, brought back or moved (SAVES-OPS §1): an op that
  // would is lost, laid nowhere. No maker writes one; one on the wire must not empty the page.
  const onBody = (one: Placed) =>
    STRUCTURE.has(one.op.op) && "id" in one.op && one.op.id === "body";
  for (const one of placed) if (one.live && onBody(one)) lost.push({ step: one.step, op: one.op });
  const shapes = placed.filter(
    (one): one is Placed & { op: Structural } => STRUCTURE.has(one.op.op) && !onBody(one),
  );
  const moving = new Set(shapes.map(({ op }) => op.id));
  // A deletion that names only the thing itself (an ungroup, an empty frame) dissolves it: what
  // stands in it unseen goes where it stood (SAVES-OPS.md §3). Its elements in the page the fold
  // starts from are placed by the fold.
  const dissolving = (op: Op) => op.op === "delete" && op.ids.every((id) => id === op.id);
  const unseenKids = new Set<Id>();
  // Any deletion takes exactly what it names (SAVES-OPS §3, the lead 12-26): what else stands in
  // what it takes, unseen by its deleter, goes where the taken thing stood.
  for (const { op } of shapes) {
    if (op.op !== "delete") continue;
    const named = new Set(op.ids);
    for (const holderId of op.ids) {
      const holder = elOf(doc, holderId);
      if (holder !== undefined)
        for (const kid of elementsIn(holder)) {
          const id = idOfKid(doc, kid);
          // A line break is words: it goes with the words (another's typing took it there).
          if (!moving.has(id) && !named.has(id) && kid.tag !== "br") unseenKids.add(id);
        }
    }
  }
  for (const id of unseenKids) moving.add(id);
  // Where elements stand that no op here places: inside pieces ops put, else the base's.
  const parentOf = new Map<Id, Id>();
  const baseParent = (id: Id) => {
    const at = doc.atOf.get(id);
    if (at === undefined) return undefined;
    const parent = doc.read.parents[at]!;
    return parent === 0 ? "body" : doc.idAt(parent);
  };
  const pieceIds = (op: Structural): ReadonlyArray<Id> =>
    op.op === "insert"
      ? insertedIds(op)
      : op.op === "move"
        ? [op.id]
        : op.ids.length > 0
          ? op.ids
          : [op.id];
  const pieces = shapes.flatMap(
    ({ op }): Array<{ html: string; ids: ReadonlyArray<Id>; owner: object }> =>
      op.op === "move"
        ? []
        : [{ html: op.op === "insert" ? op.html : op.was, ids: pieceIds(op), owner: op }],
  );
  for (const { html, ids, owner } of pieces) {
    parentsIn(html, owner).forEach((holder, n) => {
      const id = ids[n];
      if (
        n > 0 &&
        id !== undefined &&
        !parentOf.has(id) &&
        !doc.atOf.has(id) &&
        holder >= 0 &&
        ids[holder] !== undefined
      )
        parentOf.set(id, ids[holder]!);
    });
  }
  // Before the first op on it: whether it stood, and where.
  const present = new Map<Id, boolean>();
  // `said`: the op whose place it is (a move's `from` is its place right before that op).
  // `seen`: the moment of the page its neighbours are named on, where that is not `said`'s own:
  // a `from` and a deletion's place name the page the whole step was made on.
  const placeOf = new Map<Id, Place & { stamp: Stamp; said: Said; seen?: Said }>();
  // What stands in each holder as `placeOf` has it, so a holder's things are found without a walk.
  const kidsIn = new Map<Id, Set<Id>>();
  const putAt = (id: Id, at: Place & { stamp: Stamp; said: Said; seen?: Said }) => {
    const was = placeOf.get(id);
    if (was !== undefined) kidsIn.get(was.parent)?.delete(id);
    const kids = kidsIn.get(at.parent) ?? new Set<Id>();
    kids.add(id);
    kidsIn.set(at.parent, kids);
    placeOf.set(id, at);
  };
  const before = (one: Placed): Said => ({ stamp: one.stamp, at: -1 });
  // Every place an op gave it, taken back or not, in the order: where it stood on the page each
  // later op was made on (an op names its neighbours as its maker saw them).
  const history = new Map<Id, Array<Place & { said: Said }>>();
  const addHistory = (id: Id, at: Place & { said: Said }) => {
    const list = history.get(id);
    if (list === undefined) history.set(id, [at]);
    else list.push(at);
  };
  // A deletion: from then on it stood nowhere (parent "").
  for (const one of shapes)
    addHistory(
      one.op.id,
      one.op.op === "delete"
        ? { parent: "", after: null, said: one }
        : {
            parent: one.op.parent,
            after: one.op.after,
            ...(one.op.among === undefined ? {} : { among: one.op.among }),
            said: one,
          },
    );
  // Taken back: from its undo on, it stood where it stood before the op (a move's `from`, a
  // deletion's place; nowhere for what the op put in), so an op made after the undo names it
  // where it stood then, not where the taken-back op had put it.
  for (const one of shapes) {
    if (one.live || one.undoneBy === undefined) continue;
    const { op } = one;
    const back: Place =
      op.op === "move"
        ? op.from
        : op.op === "delete"
          ? {
              parent: op.parent,
              after: op.after,
              ...(op.among === undefined ? {} : { among: op.among }),
            }
          : { parent: "", after: null };
    addHistory(op.id, { ...back, said: { stamp: one.undoneBy, at: -1 } });
  }
  // Where a neighbour that does not stand stood: by the base and the steps here alone (its latest
  // delete, else its first move's or put's place), so every Mate reads the same.
  const away = new Map<Id, Place>();
  // What a deletion took, by its own piece: its bytes are known (in its `was`), whatever the base.
  const inDeleted = new Set(
    shapes.flatMap(({ op }) => (op.op === "delete" ? [op.id, ...op.ids] : [])),
  );
  const standsAt = (id: Id): Place | null => {
    const el = elOf(doc, id);
    if (el === undefined || el.parent === null) return null;
    const kids = elementsIn(el.parent);
    const before = kids[kids.indexOf(el) - 1];
    return {
      parent: el.parent.id,
      after: before === undefined ? null : idOfKid(doc, before),
    };
  };
  /** Whether the page the fold starts from has `inner` inside `outer`. */
  const holdsIn = (outer: Id, inner: Id) => {
    for (let el = elOf(doc, inner)?.parent; el != null; el = el.parent)
      if (el.id === outer) return true;
    return false;
  };
  const made = new Set(
    shapes.flatMap(({ op }) => (op.op === "insert" || op.op === "restore" ? [op.id] : [])),
  );
  const knownHere = (id: Id) =>
    id === "body" || doc.atOf.has(id) || parentOf.has(id) || made.has(id) || inDeleted.has(id);
  /**
   * A deleted thing known only by its deletion's piece, whose holder is nothing this fold knows
   * either (another's step it does not hold made it): it stands nowhere here, so neither does a
   * thing moved out of it before (a save that took it holds that thing where it was moved).
   */
  const nowhere = new Set(
    shapes.flatMap(({ op }) =>
      op.op === "delete" &&
      !doc.atOf.has(op.id) &&
      !parentOf.has(op.id) &&
      !made.has(op.id) &&
      !(
        op.parent === "body" ||
        doc.atOf.has(op.parent) ||
        parentOf.has(op.parent) ||
        made.has(op.parent) ||
        inDeleted.has(op.parent)
      )
        ? [op.id]
        : [],
    ),
  );
  const onlyDeleted = (id: Id) => nowhere.has(id);
  const said = new Set<Id>();
  for (const one of shapes) {
    const { op } = one;
    const place =
      op.op === "delete" ? op : op.op === "move" ? op.from : said.has(op.id) ? null : op;
    if (place !== null && (op.op === "delete" || !said.has(op.id)))
      away.set(op.id, { ...away.get(op.id), parent: place.parent, after: place.after });
    said.add(op.id);
    if (present.has(op.id)) continue;
    // A move stands for an element only where its bytes are known: else a move heard before the
    // step that makes the element would claim it stood.
    present.set(
      op.id,
      op.op === "delete" ||
        (op.op === "move" && (doc.atOf.has(op.id) || parentOf.has(op.id) || inDeleted.has(op.id))),
    );
    // Where it stood before: where its mover saw it, unless that holder is nothing this fold
    // knows (another's step it does not hold made it), or only a deletion's piece the page it
    // starts from no longer holds: then where that page has it.
    if (op.op === "move")
      putAt(op.id, {
        ...(knownHere(op.from.parent) && !onlyDeleted(op.from.parent)
          ? op.from
          : (standsAt(op.id) ?? op.from)),
        stamp: NEVER,
        said: one,
        seen: before(one),
      });
    // A deletion's holder that the page it starts from has inside the thing itself: only a step
    // this fold does not hold put the thing there (another's move let go unsaved).
    if (op.op === "delete")
      putAt(op.id, {
        ...(knownHere(op.parent) && !holdsIn(op.id, op.parent)
          ? { parent: op.parent, after: op.after, ...(op.among ? { among: op.among } : {}) }
          : (standsAt(op.id) ?? { parent: op.parent, after: op.after })),
        stamp: NEVER,
        said: one,
        seen: before(one),
      });
  }
  for (const id of unseenKids) {
    if (present.has(id)) continue;
    present.set(id, true);
    putAt(id, { ...standsAt(id)!, stamp: NEVER, said: BASE });
  }
  // Where each stood before the first op on it (none: put in by an op).
  const originOf = new Map(placeOf);
  /** Where a thing an op places stood at a moment of the steps: after the last standing op on it before then, else where it stood before its first. */
  const asOf = (id: Id, then: Said): (Place & { said: Said; seen?: Said }) | undefined =>
    (history.get(id) ?? []).findLast((at) => beforeIn(at.said, then)) ?? originOf.get(id);
  /** Whether it stood elsewhere when an op named it than where it goes now. */
  const movedSince = (id: Id, then: Said) => {
    const was = asOf(id, then);
    const now = placeOf.get(id);
    return (
      was !== undefined &&
      now !== undefined &&
      (was.parent !== now.parent || was.after !== now.after)
    );
  };
  const holderOf = (id: Id) =>
    moving.has(id) ? placeOf.get(id)?.parent : (parentOf.get(id) ?? baseParent(id));
  const exists = (id: Id) =>
    moving.has(id) ? present.get(id) === true : parentOf.has(id) || doc.atOf.has(id);
  /** The outermost element that does not stand, from `id` up; null: it stands. */
  const fallen = (id: Id): Id | null => {
    const seen = new Set<Id>();
    for (let at: Id | undefined = id; at !== "body"; at = holderOf(at)) {
      if (at === undefined || seen.has(at)) return id;
      seen.add(at);
      if (!exists(at)) return at;
    }
    return null;
  };
  const within = (id: Id, holder: Id) => {
    const seen = new Set<Id>();
    for (let at: Id | undefined = id; at !== undefined && !seen.has(at); at = holderOf(at)) {
      if (at === holder) return true;
      seen.add(at);
    }
    return false;
  };
  const deleter = new Map<Id, Placed>();
  // The standing undos by the step each names, the last in the order kept: made at the first ask.
  let undosOf: Map<string, Stamp> | undefined;
  /**
   * Who took away what an op needed: its deleter, or the standing undo of the step that made it,
   * that step among these or saved already. Another's change keeps a thing its maker took back
   * (`heldOf`), so the undo is only ever the taker of the maker's own changes: no loss.
   */
  const undoOfMaking = (missing: Id): Stamp | undefined => {
    const made = /^s:(.+):(\d+):\d+$/u.exec(missing);
    if (made === null) return undefined;
    if (undosOf === undefined) {
      undosOf = new Map();
      for (const one of placed)
        if (one.stands === true && one.op.op === "undo") undosOf.set(stepKey(one.op.of), one.stamp);
    }
    return undosOf.get(stepKey({ seat: made[1]!, clock: Number(made[2]) }));
  };
  const takerOf = (missing: Id): Stamp | undefined =>
    deleter.get(missing)?.stamp ?? undoOfMaking(missing);
  // What an op that found no place was to go in, or was on, where that was taken away: so it is
  // told with who took it, never as nobody's.
  const holderGone = (op: Op): Id | null => {
    const at =
      "parent" in op && typeof op.parent === "string"
        ? op.parent
        : "id" in op && typeof op.id === "string"
          ? op.id
          : null;
    return at === null ? null : fallen(at);
  };
  const lose = (one: Placed, missing: Id | null) => {
    const by = missing === null ? undefined : takerOf(missing);
    lost.push({
      step: one.step,
      op: one.op,
      ...(by === undefined ? {} : { by: { seat: by.seat, clock: by.clock } }),
    });
  };
  // What puts an element in, by its id: the latest that stands.
  const putBy = new Map<Id, Structural>();
  // A dissolved thing's place: what goes into it later stands there, one further up if that is
  // dissolved too.
  const dissolved = new Map<Id, Place>();
  const into = (place: Place): Place => {
    let at = place;
    const seen = new Set<Id>();
    for (let up = dissolved.get(at.parent); up !== undefined; up = dissolved.get(at.parent)) {
      if (seen.has(at.parent)) break;
      seen.add(at.parent);
      at = up;
    }
    // A holder neither the page nor any step knows (dissolved by a step this fold does not hold,
    // on a page that already lacks it): beside the element it was put after, where that stands.
    if (
      at.parent !== "body" &&
      !knownHere(at.parent) &&
      place.after !== null &&
      knownHere(place.after)
    ) {
      const holder = holderOf(place.after);
      if (holder !== undefined) return { parent: holder, after: place.after };
    }
    return at === place ? place : { parent: at.parent, after: place.after ?? at.after };
  };
  /**
   * An element a step puts in among a text's words, named by that step's own words of the text (a
   * look put on part of them, `markWords`), is one change with those words: where a later write
   * sets the text's words whole over them (an agent's write of a plain text), it goes with them,
   * told lost to that write; else its words stood twice.
   */
  const wordsSetOver = (one: Placed, op: Extract<Op, { op: "insert" }>): Placed | undefined => {
    const names = (runs: ReadonlyArray<WordRun>): boolean =>
      runs.some(
        (run) =>
          typeof run === "object" && "node" in run && (run.node === op.id || names(run.runs)),
      );
    const words = one.step.ops.find((each) => each.op === "runs" && names(each.to));
    if (words === undefined || !("id" in words)) return undefined;
    return placed.findLast(
      (other) =>
        other.live &&
        other.op.op === "text" &&
        other.op.id === words.id &&
        later(other.stamp, one.stamp),
    );
  };
  const movingAt = new Map([...moving].map((id, n) => [id, n] as const));
  for (const one of shapes) {
    const { op } = one;
    if (op.op === "delete" && (dissolving(op) || one.live)) {
      const named = new Set(op.ids);
      // What stands in it when it goes goes where it stands, also when the deletion is taken back:
      // it was never seen in it. Standing, its own step's moves have placed what they moved (a
      // move lost into a holder gone left the thing in it: that goes out with the rest); taken
      // back, what its own step moved out goes back with those moves, never out.
      const own = new Set(
        one.live ? [] : one.step.ops.flatMap((each) => (each.op === "move" ? [each.id] : [])),
      );
      const at = placeOf.get(op.id);
      const stands = at !== undefined && present.get(op.id) !== false && fallen(op.id) === null;
      // Where the taken thing stood: its own element, or, where an earlier step took that away
      // (an ungroup), the outermost thing it names around it that still stands.
      const outOf = (id: Id) => {
        if (stands) return at;
        let out: Place | undefined;
        for (
          let up = placeOf.get(id)?.parent;
          up !== undefined && up !== op.id && named.has(up) && fallen(up) === null;
          up = placeOf.get(up)?.parent
        )
          out = placeOf.get(up);
        return out;
      };
      if (stands || one.live) {
        // Only what stands in a thing it names can go out of it: those, in the order of `moving`.
        const inNamed = [...named]
          .flatMap((holder) => [...(kidsIn.get(holder) ?? [])])
          .filter((id) => moving.has(id))
          .toSorted((a, b) => movingAt.get(a)! - movingAt.get(b)!);
        for (const id of inNamed) {
          const to =
            id !== op.id &&
            !own.has(id) &&
            present.get(id) !== false &&
            // A dissolve taken back moves out only what stood in it when it was made (in the
            // order): what an older step taken back brings back into it goes back into it.
            (one.live || asOf(id, before(one))?.parent === op.id) &&
            !named.has(id) &&
            named.has(placeOf.get(id)?.parent ?? "")
              ? outOf(id)
              : undefined;
          if (to !== undefined) {
            const out = {
              parent: to.parent,
              after: to.after,
              stamp: one.stamp,
              said: one,
              seen: before(one),
            };
            putAt(id, out);
            // It stood there from that moment on, as anything an op puts.
            addHistory(id, out);
          }
        }
      }
    }
    // A thing taken back by its maker (an undo of its insert) takes away exactly what its step
    // put in (SAVES-OPS §3, R3): what another step puts into it, or into anything that step put
    // in, stands where it stood.
    if (!one.live && op.op === "insert" && one.undoneBy !== undefined)
      for (const id of insertedIds(op)) dissolved.set(id, { parent: op.parent, after: op.after });
    if (!one.live) continue;
    if (op.op === "insert" || op.op === "restore") {
      if (fallen(op.id) === null) continue;
      const overwritten = op.op === "insert" ? wordsSetOver(one, op) : undefined;
      if (overwritten !== undefined) {
        lost.push({
          step: one.step,
          op,
          by: { seat: overwritten.stamp.seat, clock: overwritten.stamp.clock },
        });
        continue;
      }
      // An insert is one element with what it holds; several roots are refused whole, never cut.
      if (op.op === "insert" && parentsIn(op.html, op).filter((holder) => holder < 0).length > 1) {
        lose(one, null);
        continue;
      }
      const there = into(op);
      const missing = fallen(there.parent);
      if (missing !== null) {
        lose(one, missing);
        continue;
      }
      present.set(op.id, true);
      putAt(op.id, { ...there, stamp: one.stamp, said: one });
      putBy.set(op.id, op);
    } else if (op.op === "delete") {
      // A deletion takes exactly what it names: what a later step that never saw it go puts,
      // moves or brings back into what it takes stands where that stood, one further up where
      // that went too.
      for (const id of [op.id, ...op.ids]) {
        if (id === "body" || dissolved.has(id) || fallen(id) !== null) continue;
        const was = moving.has(id) ? placeOf.get(id) : undefined;
        const holder = was?.parent ?? holderOf(id);
        if (holder !== undefined)
          dissolved.set(id, {
            parent: holder,
            // Its first place (null) is a place too: the page's is read only where no op says one.
            after: was !== undefined ? was.after : (standsAt(id)?.after ?? null),
          });
      }
      // It goes with all it held as its deleter saw it, also what another moved out unseen: a
      // deletion stands against a change, whichever came first.
      for (const id of [op.id, ...op.ids]) {
        if (id === "body" || (id !== op.id && !moving.has(id)) || fallen(id) !== null) continue;
        present.set(id, false);
        deleter.set(id, one);
      }
    } else {
      const there = into(op);
      const missing = fallen(op.id) ?? fallen(there.parent);
      if (missing !== null || within(there.parent, op.id)) {
        lose(one, missing);
        continue;
      }
      putAt(op.id, { ...there, stamp: one.stamp, said: one });
    }
  }
  // Every element an op places leaves the page (the deepest first, so each piece keeps only what
  // no op places), then each that stands goes back where it belongs, parents first.
  const sources = new Map<Id, { block: string; ids: ReadonlyArray<Id>; owner?: object }>();
  const depth = (el: El) => {
    let n = 0;
    for (let at = el.parent; at !== null; at = at.parent) n++;
    return n;
  };
  const standing = [...moving]
    .map((id) => elOf(doc, id))
    .filter((el): el is El => el !== undefined && el.parent !== null)
    .toSorted((a, b) => depth(b) - depth(a));
  for (const el of standing) {
    sources.set(el.id, { block: blockOfEl(doc, el), ids: idsIn(doc, el) });
    // Taken away for good: each element of it keeps its place for this fold's neighbours.
    if (fallen(el.id) !== null)
      for (const one of pieceOf(wholeOf(doc, el))) {
        const holder = one.parent!;
        const kids = elementsIn(holder);
        const before = kids[kids.indexOf(one) - 1];
        away.set(one.id, {
          parent: holder.id,
          after: before === undefined ? null : idOfKid(doc, before),
          ...away.get(one.id),
        });
      }
    cut(doc, el);
  }
  const earliest = new Map<Id, Structural>();
  for (const { op } of shapes)
    if (op.op === "delete" && !earliest.has(op.id)) earliest.set(op.id, op);
  // An element an op places that stands inside another's piece: its bytes, read from that piece,
  // so it can stand before the piece does.
  const holders = new Map<Id, { block: string; ids: ReadonlyArray<Id>; at: number }>();
  for (const { html, ids } of pieces)
    ids.forEach((id, at) => {
      if (at > 0 && moving.has(id) && !holders.has(id))
        holders.set(id, { block: blockOf(html), ids, at });
    });
  const fromHolder = (id: Id) => {
    const holder = holders.get(id);
    if (holder === undefined) return null;
    const [first, size] = pieceAt(holder.block, holder.at);
    if (first === null) return null;
    return { block: asBlock(first), ids: holder.ids.slice(holder.at, holder.at + size) };
  };
  const sourceFor = (id: Id): { block: string; ids: ReadonlyArray<Id>; owner?: object } | null => {
    const kept = sources.get(id);
    if (kept !== undefined) return kept;
    const put = putBy.get(id) ?? earliest.get(id);
    if (put === undefined || put.op === "move") return fromHolder(id);
    return {
      block: blockOf(put.op === "insert" ? put.html : asBlock(put.was)),
      ids: pieceIds(put),
      owner: put,
    };
  };
  const placer = new Map<Id, Placed>();
  for (const one of shapes)
    if (one.live && one.op.op !== "delete" && placeOf.get(one.op.id)?.stamp === one.stamp)
      placer.set(one.op.id, one);
  // What a step places stands by its stamp in the order; a thing the page holds whose maker is no
  // step here (a save's, its insert not laid again), by its maker's stamp its id carries
  // (`s:<seat>:<clock>:<n>`): so a fresh thing put after one lands among those put there before it
  // as the fold of every step puts it. A thing of a page from before steps carries none, and one a
  // make here wrote is the make's: the page's own order stands.
  // A thing going back to where it stood before a step taken back has no stamp of its own: it
  // goes back among the page's things as they stand.
  const here = new Set(placed.map(({ step }) => stepKey(step)));
  const stepStamp = (id: Id) => (moving.has(id) ? (placeOf.get(id)?.stamp ?? NEVER) : NEVER);
  const stampOf = (id: Id) => {
    if (moving.has(id)) return stepStamp(id);
    const maker = madeAt(id);
    return maker.seat === "" || here.has(stepKey(maker)) ? NEVER : maker;
  };
  /**
   * The neighbour a thing goes right after in its parent: the one its op named, read where that
   * one stood when the op named it. One that stood elsewhere in the parent then is followed to
   * what it stood after; one that still stands there but is not laid yet is waited for (null:
   * the parent's first place). `named`: right after the one its op named, where its place among
   * the words holds.
   */
  const anchorOf = (
    parent: El,
    at: Place & { said: Said; seen?: Said },
    patient: boolean,
  ): Anchor | "wait" => {
    let after = at.after;
    let named = true;
    // Where among the words: its own count after its neighbour, and where it takes a gone
    // neighbour's place, that one's count before it added (the two gaps are one now).
    let among = at.among;
    const takes = (then: Place) => {
      among =
        among === undefined || then.among === undefined
          ? undefined
          : {
              chars: then.among.chars + among.chars,
              spaceBefore: among.chars === 0 ? then.among.spaceBefore : among.spaceBefore,
              spaceAfter: among.spaceAfter,
            };
    };
    // The stamp of the last neighbour whose place it takes: past what was placed after that one.
    let past: Stamp | null = null;
    // The moment of the page the place names its neighbour on; a place followed to names its own.
    let when = at.seen ?? at.said;
    const seen = new Set<Id>();
    while (after !== null && !seen.has(after)) {
      seen.add(after);
      const then = moving.has(after) ? asOf(after, when) : undefined;
      if (moving.has(after) && movedSince(after, when) && then?.parent === parent.id) {
        takes(then);
        after = then.after;
        past = then.said.stamp;
        when = then.seen ?? then.said;
        named = false;
        continue;
      }
      const entry = entryOf(doc, after);
      if (entry !== undefined && parent.kids.indexOf(entry) > 0)
        return { after, named, past, ...(among === undefined ? {} : { among }) };
      if (
        patient &&
        pending.includes(after) &&
        !movedSince(after, when) &&
        placeOf.get(after)?.parent === parent.id
      )
        return "wait";
      if (then?.parent === parent.id) {
        takes(then);
        after = then.after;
        past = then.said.stamp;
        when = then.seen ?? then.said;
      } else {
        after = away.get(after)?.after ?? null;
        among = undefined;
      }
      named = false;
    }
    return {
      after: null,
      named: named && at.after === null,
      past,
      ...(among === undefined ? {} : { among }),
    };
  };
  /**
   * A space belongs to the words beside it, never to a thing: where the thing that stood right
   * after it when its op was made is not right after it now (it left), it has that one's space
   * after, read then, as it takes a gone left neighbour's count.
   */
  const spacedAfter = (
    id: Id,
    at: Place & { said: Said; seen?: Said },
    among: DesignAmong | undefined,
  ): DesignAmong | undefined => {
    if (among === undefined) return among;
    const when = at.seen ?? at.said;
    let after = among.spaceAfter;
    let left = id;
    const seen = new Set<Id>([id]);
    for (;;) {
      const next = [...moving].find((other) => {
        if (seen.has(other)) return false;
        const then = asOf(other, when);
        return then?.parent === at.parent && then.after === left;
      });
      if (next === undefined) break;
      seen.add(next);
      const now = placeOf.get(next);
      if (fallen(next) === null && now?.parent === at.parent && now.after === left) break;
      const then = asOf(next, when)!.among;
      if (then === undefined) break;
      after = then.spaceAfter;
      left = next;
    }
    return after === among.spaceAfter ? among : { ...among, spaceAfter: after };
  };
  /** Its index among its parent's elements: after its neighbour, past the ones placed later. */
  // (`Anchor` below: the neighbour, whether its op named it, and whose place it takes.)
  const indexIn = (parent: El, at: Place & { stamp: Stamp }, anchor: Anchor) => {
    // The n-th element of a parent stands at place 2n + 1 of its kids.
    const { kids } = parent;
    const entry = anchor.after === null ? undefined : entryOf(doc, anchor.after);
    let index = entry === undefined ? 0 : (kids.indexOf(entry) + 1) / 2;
    let among = anchor.among;
    // Where the neighbour whose place it takes stood: past what went there after that one.
    if (anchor.past !== null)
      while (
        2 * index + 1 < kids.length &&
        later(stampOf(idOfKid(doc, kids[2 * index + 1] as El | Shape)), anchor.past)
      ) {
        index++;
        among = undefined;
      }
    const stamped = at.stamp === NEVER ? stepStamp : stampOf;
    while (
      2 * index + 1 < kids.length &&
      later(stamped(idOfKid(doc, kids[2 * index + 1] as El | Shape)), at.stamp)
    ) {
      index++;
      among = undefined;
    }
    return { index, among };
  };
  // What stands by the steps first, in the order; then what goes back to where it stood before a
  // step that is taken back, the newest first: taking back is exact only in reverse.
  const groupOf = (id: Id) => {
    const at = placeOf.get(id)!;
    return at.said === BASE ? 0 : at.stamp === NEVER ? 2 : 1;
  };
  let pending = [...moving]
    .filter((id) => fallen(id) === null)
    .toSorted((a, b) => {
      const [g, h] = [groupOf(a), groupOf(b)];
      if (g === 0 || h === 0) return g !== h ? g - h : a < b ? -1 : 1;
      const [x, y] = [placeOf.get(a)!.said as Placed, placeOf.get(b)!.said as Placed];
      return effectOrder(x, g === 2, y, h === 2) || (a < b ? -1 : 1);
    });
  const failed = new Set<Id>();
  // Each in that order, the first whose parent stands and that waits for nobody.
  while (pending.length > 0) {
    const ready = (id: Id) =>
      elOf(doc, placeOf.get(id)!.parent) !== undefined && sourceFor(id) !== null;
    let next = -1;
    let anchor: Anchor | null = null;
    for (const [at, id] of pending.entries()) {
      if (!ready(id)) continue;
      const found = anchorOf(elOf(doc, placeOf.get(id)!.parent)!, placeOf.get(id)!, true);
      if (found === "wait") continue;
      next = at;
      anchor = found;
      break;
    }
    if (next < 0) {
      next = pending.findIndex(ready);
      if (next < 0) {
        for (const id of pending) failed.add(id);
        break;
      }
      const at = placeOf.get(pending[next]!)!;
      anchor = anchorOf(elOf(doc, at.parent)!, at, false) as Anchor;
    }
    const id = pending[next]!;
    pending = pending.toSpliced(next, 1);
    {
      const at = placeOf.get(id)!;
      const parent = elOf(doc, at.parent)!;
      const source = sourceFor(id)!;
      const { index, among: counted } = indexIn(parent, at, anchor!);
      const among = spacedAfter(id, at, counted);
      const ids = source.ids;
      // What an op places inside the piece goes on its own, keeping its bytes.
      const apart = (inner: El) => {
        // One standing elsewhere already (the step that moved it into this piece not heard
        // here) stays where it stands: an id stands once.
        if (!moving.has(inner.id)) return elOf(doc, inner.id) !== undefined;
        if (!sources.has(inner.id))
          sources.set(inner.id, { block: asBlock(sourceOf(inner)), ids: idsIn(doc, inner) });
        return true;
      };
      if (
        !place(
          doc,
          parent,
          index,
          source.block,
          (n) => ids[n] ?? nextOf(id, n),
          apart,
          among,
          source.owner,
        )
      )
        failed.add(id);
    }
  }
  for (const id of failed) {
    const one = placer.get(id);
    if (one !== undefined) lose(one, holderGone(one.op));
  }
  // An inline element that no step here made, the page never held and nothing put here: its
  // making step stands nowhere here (let go unsaved, its Mate gone, or not heard yet). Words typed
  // in it stand in its holder's words at its place, without its look, so a typing keeps its
  // letters; once its making step is here, the words are laid in it again.
  const makerOf = (id: Id) => id.slice(0, id.lastIndexOf(":"));
  const madeHere = new Set(
    all.flatMap(({ step, op }) => [
      `s:${step.seat}:${String(step.clock)}`,
      ...(op.op === "insert" ? [makerOf(op.id)] : []),
    ]),
  );
  const held = new Set(base.ids.values());
  const unmade = (id: Id) =>
    id.startsWith("s:") &&
    !held.has(id) &&
    !madeHere.has(makerOf(id)) &&
    elOf(doc, id) === undefined;
  const laidOut = (runs: ReadonlyArray<WordRun>): ReadonlyArray<WordRun> =>
    runs.flatMap((run) =>
      typeof run === "string" || "break" in run
        ? [run]
        : unmade(run.node)
          ? laidOut(run.runs)
          : [{ ...run, runs: laidOut(run.runs) }],
    );
  const valued = placed.map((one) =>
    one.op.op === "runs" && [...keptIn(one.op.to), ...keptIn(one.op.from)].some(unmade)
      ? { ...one, op: { ...one.op, to: laidOut(one.op.to), from: laidOut(one.op.from) } }
      : one,
  );
  // Values: per key the latest op that stands; every op on it taken back, what stood before.
  const values = new Map<string, { first: Placed; last?: Placed; all: Array<Placed> }>();
  // Words name the inline elements they hold with those elements' own words: each such element's
  // words are a value of its own too, at the same op, so they stand after it goes elsewhere and its
  // first holder's words are typed again.
  const nested = (one: Placed): ReadonlyArray<Placed> => {
    if (one.op.op !== "runs") return [];
    const out: Array<Placed> = [];
    const fromOf = (list: ReadonlyArray<WordRun>, id: Id): ReadonlyArray<WordRun> | undefined => {
      for (const run of list) {
        if (typeof run === "string" || "break" in run) continue;
        if (run.node === id) return run.runs;
        const inner = fromOf(run.runs, id);
        if (inner !== undefined) return inner;
      }
      return undefined;
    };
    const walk = (list: ReadonlyArray<WordRun>) => {
      for (const run of list) {
        if (typeof run === "string" || "break" in run || run.kept === true) continue;
        // Its own typing in the same step says it (an agent's write says both): that one, once.
        if (one.step.ops.some((op) => op.op === "runs" && op.id === run.node)) continue;
        const from = one.op.op === "runs" ? (fromOf(one.op.from, run.node) ?? run.runs) : run.runs;
        out.push({ ...one, op: { op: "runs", id: run.node, to: run.runs, from } });
        walk(run.runs);
      }
    };
    walk(one.op.to);
    return out;
  };
  // A part named by its text is named anew by each change (its name is its text's): a change of
  // what an earlier op wrote is on that op's key, so a part put in and changed is one value.
  const chained = new Map<string, string>();
  const outerKey = (op: Extract<Op, { op: "outer" }>): string => {
    const own = `outer|${op.part}`;
    // Loose words named by their place: the same words wherever an op of theirs put them since.
    if (op.part.startsWith(PLACED)) {
      const key = chained.get(op.part) ?? own;
      if (op.to !== null) chained.set(placeName(op.parent ?? "body", op.after ?? null), key);
      return key;
    }
    if (!/:[0-9a-f]{8}(?:#\d+)?$/u.test(op.part)) return own;
    const kind = op.part.slice(0, op.part.lastIndexOf(":"));
    const key = (op.from === null ? undefined : chained.get(`${kind}|${op.from}`)) ?? own;
    if (op.to !== null) chained.set(`${kind}|${op.to}`, key);
    return key;
  };
  // An element's words have one owner: where a typing or words set whole say them, its loose words
  // beside its boxes (`in:words` parts) are changes of the same words, laid with them (`wordsBy`).
  const typed = new Set(
    placed.flatMap((each) => (each.op.op === "runs" || each.op.op === "text" ? [each.op.id] : [])),
  );
  const looseHolder = (op: Op): Id | undefined =>
    op.op === "outer" &&
    isLoose(op.part) &&
    op.parent !== undefined &&
    op.parent !== "body" &&
    typed.has(op.parent)
      ? op.parent
      : undefined;
  // An agent's class that gives way to her look is no value: her look takes it away in its place
  // where a page holds it (`givingWay`).
  const gives = givingWay(placed);
  const givenWay = new Map<Placed, Array<string>>();
  for (const [one, look] of gives) {
    const { seat, clock } = look.stamp;
    lost.push({ step: one.step, op: one.op, by: { seat, clock }, over: true });
    if (one.op.op === "class") givenWay.set(look, [...(givenWay.get(look) ?? []), one.op.name]);
  }
  for (const one of valued.flatMap((each) => [each, ...nested(each)])) {
    if (gives.has(one)) continue;
    const holder = looseHolder(one.op);
    const keys =
      one.op.op === "head"
        ? Object.keys(one.op.to).map((field) => `head|${field}`)
        : holder !== undefined
          ? [`${holder}|words`]
          : one.op.op === "outer"
            ? [outerKey(one.op)]
            : [valueKeyOf(one.op)];
    for (const key of keys) {
      if (key === null) continue;
      const known = values.get(key) ?? { first: one, all: [] };
      known.all.push(one);
      values.set(key, one.live ? { ...known, last: one } : known);
    }
  }
  // A look is written as the person's canvas wrote it: the tokens its op adds and takes away
  // (SAVES-OPS §2), never worked out again here, so every Mate writes the same bytes whatever theme
  // it knows. Values are written in the order, so a later op on another key puts its own back.
  const hasToken = (el: El, token: string) => {
    const declaration = declared(token);
    if (declaration !== null) return attributeValue(el, token) !== null;
    return (el.attributes.get("class") ?? "").split(/\s+/u).includes(token);
  };
  /**
   * Takes `away` off the element and puts `put` on it, a declaration with its value. What it puts
   * takes the place of the first class it takes away (its own, or another's of the property it
   * sets: `withoutRivals`), with none at the end; one it puts that stands already keeps its place.
   * So a value changed, or set back, never moves another class, and every page a fold starts from
   * writes the same bytes.
   */
  const writeTokens = (
    el: El,
    away: ReadonlyArray<string>,
    put: ReadonlyArray<string>,
    value: string | null,
    /** The property they set: another's class of it the page holds goes too (`withoutRivals`). */
    property: string,
  ) => {
    const list = (el.attributes.get("class") ?? "").split(/\s+/u).filter((one) => one !== "");
    const patch = new Map<string, string | null>();
    let style = el.attributes.get("style") ?? "";
    let styled = false;
    const putting = put.filter((token) => declared(token) === null);
    const rivalless = new Set(
      putting
        .reduce((rest, token) => withoutRivals(rest, token, property), list.join(" "))
        .split(/\s+/u),
    );
    const goes = (token: string) =>
      !putting.includes(token) && (away.includes(token) || !rivalless.has(token));
    const first = list.findIndex(goes);
    const stay = list.filter((token) => !goes(token));
    const at =
      first < 0 ? stay.length : list.slice(0, first).filter((token) => !goes(token)).length;
    const fresh = putting.filter((token) => !list.includes(token));
    const classes = [...stay.slice(0, at), ...fresh, ...stay.slice(at)].join(" ");
    for (const token of away) {
      const declaration = declared(token);
      if (declaration === null || put.includes(token)) continue;
      style = editDeclarations(style, { [declaration]: null });
      styled = true;
    }
    for (const token of put) {
      const declaration = declared(token);
      if (declaration === null) continue;
      style = editDeclarations(style, { [declaration]: value });
      styled = true;
    }
    if (classes !== (el.attributes.get("class") ?? ""))
      patch.set("class", classes === "" ? null : classes);
    if (styled) patch.set("style", style.replace(/[\s;]/gu, "") === "" ? null : style);
    return writeAttributes(el, patch);
  };
  // A part outside the body comes about where it was last put (what was put in after it names it);
  // one among what the page draws stands where its own latest op says, among words written then.
  const placedAt = ({ one, placing }: { one: Placed; placing: Placed | undefined }) =>
    placing !== undefined && placing.op.op === "outer" && !placing.op.part.startsWith("in:")
      ? placing
      : one;
  const deciding = [...values]
    .map(([key, { first, last, all }]) => ({
      key,
      one: last ?? first,
      back: last === undefined,
      all,
      // A part put in by an op that stands and changed since: the change is a putting in where
      // the page the fold starts from holds none of its texts, at the place it was put in.
      putIn:
        last === undefined
          ? undefined
          : all.find((each) => each.live && each.op.op === "outer" && each.op.from === null),
      // The latest op that stands and says where the part goes: its putting in, or a move.
      placing:
        last === undefined
          ? undefined
          : all.findLast(
              (each) => each.live && each.op.op === "outer" && each.op.after !== undefined,
            ),
    }))
    // Each where it comes about in the course: what stands at its op, what is taken back at its
    // undo, newest first (a later op's `from` holds what the earlier one made).
    .toSorted(
      (a, b) => effectOrder(placedAt(a), a.back, placedAt(b), b.back) || (a.key < b.key ? -1 : 1),
    );
  /** Whether an element holds what an op set: writing its value again changes nothing. */
  const holdsTo = (el: El, op: Op): boolean => {
    switch (op.op) {
      case "style":
        // A look taken away is held where none of what it took stands.
        return op.add.length > 0
          ? op.add.every((token) =>
              declared(token) === null
                ? hasToken(el, token)
                : attributeValue(el, token) === (op.to?.trim() ?? null),
            )
          : op.drop.length > 0 && op.drop.every((token) => !hasToken(el, token));
      case "class":
        return (el.attributes.get("class") ?? "").split(/\s+/u).includes(op.name) === op.to;
      case "attr":
        return attributeValue(el, op.name) === op.to;
      case "text": {
        // Its words, the elements it holds left out (they stay when words are set).
        const words = el.kids.filter((kid) => typeof kid === "string").join("");
        return blanksKeptAt(el)
          ? words === textHtml(op.to, true)
          : words.trim() === textHtml(op.to);
      }
      default:
        return true;
    }
  };
  /** Whether an element holds what stood before an op: writing it back changes no value. */
  const holdsFrom = (el: El, op: Op): boolean => {
    switch (op.op) {
      case "style":
        // An inline value is held only where it is the value (as `holdsTo` asks).
        return (
          op.drop.every((token) =>
            declared(token) === null
              ? hasToken(el, token)
              : attributeValue(el, token) === (op.from?.trim() ?? null),
          ) && op.add.every((token) => op.drop.includes(token) || !hasToken(el, token))
        );
      case "class":
        return (el.attributes.get("class") ?? "").split(/\s+/u).includes(op.name) === op.from;
      case "attr":
        return attributeValue(el, op.name) === op.from;
      default:
        return false;
    }
  };
  const refused = new Set<Placed>();
  /**
   * The attributes each undo takes off an element and back, by the undo and the element, in the
   * order they were taken off: made once a fold, where an attribute first comes back.
   */
  let together: Map<string, Array<readonly [string, string]>> | null = null;
  const takenOffTogether = () => {
    if (together !== null) return together;
    const groups = new Map<
      string,
      Array<{ name: string; from: string; clock: number; at: number }>
    >();
    for (const { back, one } of deciding) {
      const { op } = one;
      if (!back || one.undoneBy === undefined || op.op !== "attr") continue;
      if (op.to !== null || op.from === null || declared(op.name) !== null) continue;
      const key = `${stepKey(one.undoneBy)}#${op.id}`;
      const group = groups.get(key) ?? [];
      group.push({ name: op.name, from: op.from, clock: one.stamp.clock, at: one.at });
      groups.set(key, group);
    }
    together = new Map(
      [...groups].map(([key, group]) => [
        key,
        group
          .toSorted((a, b) => a.clock - b.clock || a.at - b.at)
          .map(({ name, from }) => [name, from] as const),
      ]),
    );
    return together;
  };
  for (const { key, one, back, all, putIn: putting, placing } of deciding) {
    const { op } = one;
    let done = true;
    const putIn = putting?.op.op === "outer" ? putting.op : undefined;
    const spot = placing?.op.op === "outer" ? placing.op : undefined;
    if (op.op === "head") {
      const field = key.slice(5) as keyof typeof op.to;
      done = writeHead(doc, { [field]: (back ? op.from : op.to)[field] });
    } else if (op.op === "outer" && key.endsWith("|words")) {
      // Loose words of an element its typings say too: all its words, laid as one.
      const el = op.parent === undefined ? undefined : elOf(doc, op.parent);
      const said = typingsOf(all).filter((one) => one.live);
      const words =
        el === undefined
          ? undefined
          : (wordsBy(all, baseWords(base, el.id)) ??
            (back ? typingsOf(all)[0]?.op.from : said.at(-1)?.op.to));
      done = el !== undefined && words !== undefined && writeWords(doc, el, words);
    } else if (op.op === "outer" && op.part.startsWith("in:")) {
      done = writeInner(
        doc,
        back ? op.from : op.to,
        putIn !== undefined ? null : back ? op.to : op.from,
        op.parent ?? "body",
        op.after ?? null,
        all.flatMap(({ op: each }) =>
          each.op === "outer" ? [each.from, each.to].filter((one) => one !== null) : [],
        ),
        all.flatMap(({ op: each }) =>
          each.op === "outer" && each.parent !== undefined ? [each.parent] : [],
        ),
        op.among,
        op.part.startsWith(PLACED)
          ? all.flatMap(({ op: each }) =>
              each.op === "outer"
                ? [{ parent: each.parent ?? "body", after: each.after ?? null }]
                : [],
            )
          : undefined,
      );
    } else if (op.op === "outer") {
      done = writeOuter(
        doc,
        op.part,
        back ? op.from : op.to,
        putIn !== undefined ? null : back ? op.to : op.from,
        // Taken back: it stays where it stands (a move taken back leaves where the others put it).
        back ? undefined : spot !== undefined ? spot.after : op.after,
        all.flatMap(({ op: each }) =>
          each.op === "outer" ? [each.from, each.to].filter((one) => one !== null) : [],
        ),
        // Moved once, the move standing or taken back: it goes where the latest place says.
        !back &&
          all.some(
            ({ op: each }) => each.op === "outer" && each.from !== null && each.after !== undefined,
          ),
        placing === undefined
          ? []
          : deciding.flatMap((other) =>
              other.key !== key &&
              other.placing?.op.op === "outer" &&
              other.placing.op.after === spot?.after &&
              effectOrder(other.placing, false, placing, false) > 0
                ? other.all.flatMap(({ op: each }) =>
                    each.op === "outer" ? [each.from, each.to].filter((one) => one !== null) : [],
                  )
                : [],
            ),
      );
    } else if ("id" in op) {
      const el = elOf(doc, op.id);
      if (el === undefined) continue;
      // Words of a page the saves hold: laid as their fresh typings change them (`wordsLaid`).
      if (saved !== undefined && (op.op === "runs" || op.op === "text")) {
        const page = baseWords(base, op.id);
        const out = new Set<Id>();
        const words =
          page === null
            ? null
            : wordsLaid(
                all,
                page,
                saved,
                undoingOf,
                (one) => lost.push(one),
                (id) => out.add(id),
              );
        if (words === "as it is") continue;
        if (words !== null) {
          if (!writeWords(doc, el, words) && !back) refused.add(one);
          for (const id of out) {
            const mark = elOf(doc, id);
            if (mark?.parent === el) cut(doc, mark);
          }
          continue;
        }
      }
      // Every op on it taken back: back to what stood before only where the page still holds one
      // of them, or what stood before them; else it holds what somebody else set, which stays.
      // Back, in the steps' own order: what an op took away is put back where an undo puts it, on
      // whatever page the fold starts from (one that never saw it go as much as one that did).
      if (back && !all.some((one) => holdsTo(el, one.op)) && !holdsFrom(el, all[0]!.op)) continue;
      switch (op.op) {
        case "style": {
          // What any op on this key wrote goes, but not what a later op on another key wrote.
          // Every token of this key: what its ops added, and what they took away as people saw it.
          const ours = all.flatMap((one) =>
            one.op.op === "style" ? [...one.op.add, ...one.op.drop] : [],
          );
          if (back) {
            const first = all[0]!.op;
            const away = ours;
            done = writeTokens(
              el,
              away,
              first.op === "style" ? first.drop : [],
              first.op === "style" ? first.from : null,
              op.prop,
            );
          } else {
            const away = [
              ...ours.filter((token) => !op.add.includes(token)),
              ...(givenWay.get(one) ?? []),
            ];
            done = writeTokens(el, away, op.add, op.to, op.prop);
          }
          break;
        }
        case "class": {
          // Put back, it goes where an undo puts it: taken out first.
          const list = el.attributes.get("class") ?? "";
          const now = back ? (classesWith(list, op.name, false) ?? "") : list;
          done = writeAttributes(
            el,
            new Map([
              [
                "class",
                // A class put in takes the place of another of its kind the page holds.
                (back ? op.from : op.to)
                  ? inPlaceOf(now, withoutRivals(now, op.name, null), op.name)
                  : classesWith(now, op.name, false),
              ],
            ]),
          );
          break;
        }
        case "attr": {
          // Taken away by one of its ops and put back: it goes where an undo puts it.
          if (back && all.some(({ op: each }) => each.op === "attr" && each.to === null))
            writeAttributes(el, attributePatch(el, op.name, null));
          done = writeAttributes(el, attributePatch(el, op.name, back ? op.from : op.to));
          // Every attribute the same undo takes back put back: they stand in the order they were
          // taken off (the order they stood in), not the order the undo laid them back in.
          const takenOff =
            back && one.undoneBy !== undefined
              ? (takenOffTogether().get(`${stepKey(one.undoneBy)}#${op.id}`) ?? [])
              : [];
          if (
            back &&
            done &&
            takenOff.length > 1 &&
            takenOff.every(([name, value]) => el.attributes.get(name) === value)
          ) {
            writeAttributes(el, new Map(takenOff.map(([name]) => [name, null])));
            // One at a time: each goes after those before it.
            for (const [name, value] of takenOff)
              done = writeAttributes(el, new Map([[name, value]])) && done;
          }
          break;
        }
        case "text":
          done = writeText(el, back ? op.from : op.to);
          break;
        case "runs":
          done = writeWords(
            doc,
            el,
            wordsBy(all, baseWords(base, op.id)) ?? (back ? op.from : op.to),
          );
          break;
      }
    }
    if (!done && !back) refused.add(one);
    // What goes among words after they are written stands where its own op puts it: a thing a
    // standing op of a later step placed, and, for words taken back, a thing an older step taken
    // back put there (in reverse, as the person undid them). Each is laid again there; a thing of
    // the words' own step stands where the words say.
    if (done && "id" in op && (op.op === "runs" || op.op === "text")) {
      const el = elOf(doc, op.id);
      const again = [...moving]
        .filter((id) => {
          const at = placeOf.get(id);
          return (
            at !== undefined &&
            at.parent === op.id &&
            fallen(id) === null &&
            at.said !== BASE &&
            !(at.said as Placed).step.ops.includes(op) &&
            (at.said as Placed).stamp !== one.stamp &&
            effectOrder(one, back, at.said as Placed, at.stamp === NEVER) < 0
          );
        })
        // In the order they came about.
        .toSorted((a, b) => {
          const [x, y] = [placeOf.get(a)!, placeOf.get(b)!];
          return (
            effectOrder(x.said as Placed, x.stamp === NEVER, y.said as Placed, y.stamp === NEVER) ||
            (a < b ? -1 : 1)
          );
        });
      for (const id of again) {
        const thing = elOf(doc, id);
        if (el === undefined || thing === undefined || thing.parent === null) continue;
        const block = blockOfEl(doc, thing);
        const ids = idsIn(doc, thing);
        cut(doc, thing);
        const at = placeOf.get(id)!;
        const anchor = anchorOf(el, at, false) as Anchor;
        const { index, among: counted } = indexIn(el, at, anchor);
        const among = spacedAfter(id, at, counted);
        place(doc, el, index, block, (n) => ids[n] ?? nextOf(id, n), undefined, among);
      }
    }
  }
  // A change on something that does not stand at the end is lost, told with who deleted it; one's
  // own deletion of what one changed is no loss.
  const told = new Set(lost.map(({ op }) => op));
  for (const one of placed) {
    if (!one.live || told.has(one.op) || one.op.op === "delete" || one.op.op === "undo") continue;
    if (saysNothing(one.op)) continue;
    if (refused.has(one)) {
      lose(one, holderGone(one.op));
      continue;
    }
    if (!("id" in one.op) || elOf(doc, one.op.id) !== undefined) continue;
    const missing = fallen(one.op.id) ?? one.op.id;
    if (takerOf(missing)?.seat === one.stamp.seat) continue;
    lose(one, missing);
  }
  // An undo of a deletion that brings nothing back (what it would bring back went inside
  // something another deleted since) is lost too, told with who deleted that. Taken-back
  // deletions by their step, found by its key: once per fold, never per undo.
  const undoneDeletes = Map.groupBy(
    placed.filter((each) => each.op.op === "delete" && !each.live),
    (each) => stepKey(each.stamp),
  );
  for (const one of placed) {
    if (one.stands !== true || one.op.op !== "undo") continue;
    for (const each of undoneDeletes.get(stepKey(one.op.of)) ?? []) {
      if (each.op.op !== "delete") continue;
      if (elOf(doc, each.op.id) !== undefined) continue;
      const missing = fallen(each.op.id) ?? each.op.id;
      const by = takerOf(missing);
      if (by !== undefined && by.seat !== one.stamp.seat) {
        lose(one, missing);
        break;
      }
    }
  }
  // A look or a link put in with words of a line (its own html held them, or it was put round
  // standing ones) that holds neither words nor any element now (two people's words laid round
  // it, the letters it is to hold not come yet) is not written: an empty element is a place words
  // go unseen. What was born empty (a dot, an icon's holder, a picture) and what holds an element
  // (a link round a picture) stay. Only here, as the page is written: while the fold works it
  // stands, so a later step's words in it stand where it stood.
  for (let again = true; again;) {
    again = false;
    for (const one of placed) {
      if (!one.live || one.op.op !== "insert" || one.op.among === undefined) continue;
      if (one.op.html.replace(/<[^>]*>/gu, "").trim() === "") continue;
      const look = elOf(doc, one.op.id);
      if (look === undefined || !WORD_LOOKS.has(look.tag)) continue;
      if (look?.parent == null || !look.kids.every((kid) => typeof kid === "string")) continue;
      const words = look.kids.join("");
      if (words.trim() !== "") continue;
      // A blank it held stays where it stood.
      const { kids } = look.parent;
      const at = kids.indexOf(look);
      kids[at - 1] = `${String(kids[at - 1])}${words}`;
      cut(doc, look);
      again = true;
    }
  }
  return {
    text: textOfDoc(doc),
    ids: idsOfDoc(doc),
    lost,
  };
}

/** A step made now: later than every step a page holds. */
const MADE_NOW = { seat: "", clock: Number.MAX_SAFE_INTEGER };

/**
 * Ops put on a page or component as it stands, with the ids of its elements: what each names
 * found by its id, never by likeness. One step's ops, in their order, as the step `stamp` (by
 * default one made now): a thing it puts in after another goes before what later steps put in
 * there and after what earlier ones did, so a step's own stamp puts it where its maker saw it.
 */
export function applyOps(
  file: string,
  text: string,
  ids: IdMap,
  ops: ReadonlyArray<Op>,
  stamp: { readonly seat: string; readonly clock: number } = MADE_NOW,
): {
  readonly text: string;
  readonly ids: IdMap;
  readonly lost: ReadonlyArray<Op>;
} {
  return pageNow(file, { text, ids }, [{ seat: stamp.seat, clock: stamp.clock, file, ops }]);
}

/**
 * A page or component with every step known to touch it put together by the order (SAVES-OPS.md
 * §3), from a base that holds any of them already or none. `steps`: the project's own known ones
 * and those to add; an undo cancels the step it names, a redo the undo.
 */
export function pageNow(
  file: string,
  project: IdText,
  steps: ReadonlyArray<OpStep>,
): {
  readonly text: string;
  readonly ids: IdMap;
  readonly lost: ReadonlyArray<Op>;
} {
  const folded = foldPage(file, project, steps);
  return { ...folded, lost: folded.lost.map(({ op }) => op) };
}

/**
 * By seat, by file: a counter every one of that seat's steps up to which the project's saves hold.
 * A saved step above it is held by its own stamp, among the saves' steps known (`designOps`).
 */
export type OpHolds = ReadonlyMap<string, ReadonlyMap<string, number>>;

/** The ids an op needs standing: its element, and where it puts a piece. */
/** Every id an op names: what it changes, where it puts it and what it takes along. */
/**
 * The steps a taking back is decided by (SAVES-OPS §3, `heldOf`): of every step an undo names, by
 * its key, every later step that works on what it made or in it, at any depth, or, where it made a
 * page, any later step on that page. Whether the thing stands, and whose work keeps it, is read
 * from these: whatever keeps a step taken back keeps them whole with it (a save's fold, `knownFor`;
 * a shortened log, `keptAfter`). The one rule; nobody works it out again.
 */
export function takingBackOf(
  steps: ReadonlyArray<OpStep>,
): ReadonlyMap<string, ReadonlySet<string>> {
  const holds = new Map<string, Set<string>>();
  const named = new Set<string>();
  for (const step of steps)
    for (const op of step.ops) if (op.op === "undo") named.add(stepKey(op.of));
  if (named.size === 0) return holds;
  const { cancelled } = cancelledOf(steps);
  const taken = new Map<string, Array<OpStep>>();
  const pages = new Map<string, Array<OpStep>>();
  // Where each thing was last put in or moved to; a thing inside a piece put in stands in that
  // piece (its id counts on from the piece's, `nextOf`), whose insert is the step's of the same key.
  const parentOf = new Map<Id, { readonly parent: Id; readonly stamp: Stamp }>();
  const pieces = new Map<string, Array<readonly [number, Id]>>();
  const place = (id: Id, parent: Id, stamp: Stamp) => {
    if (!later(parentOf.get(id)?.stamp ?? NEVER, stamp)) parentOf.set(id, { parent, stamp });
  };
  for (const step of steps) {
    const key = stepKey(step);
    if (named.has(key)) {
      const made = taken.get(key) ?? [];
      made.push(step);
      taken.set(key, made);
      if (step.ops.some((op) => op.op === "make")) {
        const on = pages.get(step.file) ?? [];
        on.push(step);
        pages.set(step.file, on);
      }
    }
    step.ops.forEach((op, at) => {
      if (op.op === "insert") {
        place(op.id, op.parent, step);
        const n = /:(\d+)$/u.exec(op.id);
        if (n !== null) pieces.set(key, [...(pieces.get(key) ?? []), [Number(n[1]), op.id]]);
        // A move or a restore taken back puts nothing in: a group taken back holds none of what
        // it gathered (as `heldOf` reads it).
      } else if ((op.op === "move" || op.op === "restore") && !cancelled(step, at))
        place(op.id, op.parent, step);
    });
  }
  const holderOf = (id: Id): Id | undefined => {
    const placed = parentOf.get(id)?.parent;
    if (placed !== undefined || !id.startsWith("s:")) return placed;
    const at = /:(\d+)$/u.exec(id);
    if (at === null) return undefined;
    const n = Number(at[1]);
    let piece: Id | undefined;
    let from = -1;
    for (const [start, root] of pieces.get(stepKey(stampOf(id))) ?? [])
      if (start < n && start > from) [piece, from] = [root, start];
    return piece;
  };
  // By each thing, the taken-back makings of it and of what it stands in, up to the page.
  const makings = new Map<Id, ReadonlyArray<OpStep>>();
  const makingsOf = (id: Id, seen: Set<Id> = new Set()): ReadonlyArray<OpStep> => {
    const known = makings.get(id);
    if (known !== undefined) return known;
    if (seen.has(id)) return [];
    seen.add(id);
    const above = holderOf(id);
    const own = id.startsWith("s:") ? (taken.get(stepKey(stampOf(id))) ?? []) : [];
    const up = above === undefined ? [] : makingsOf(above, seen);
    const all = up.length === 0 ? own : own.length === 0 ? up : [...own, ...up];
    makings.set(id, all);
    return all;
  };
  const hold = (work: OpStep, making: OpStep) => {
    if (!later(work, making)) return;
    const key = stepKey(work);
    const set = holds.get(key) ?? new Set<string>();
    set.add(stepKey(making));
    holds.set(key, set);
  };
  for (const step of steps)
    for (const op of step.ops) {
      if (op.op === "undo") continue;
      // Work on a page made: any step on it but its makes and drops.
      const onPage = op.op !== "drop" && op.op !== "make";
      if (onPage) for (const making of pages.get(step.file) ?? []) hold(step, making);
      const named = [
        "id" in op && typeof op.id === "string" ? op.id : null,
        "parent" in op && typeof op.parent === "string" ? op.parent : null,
      ];
      // Words of a line that name what a taken-back step put in: laid on it (`heldOf`).
      for (const first of [...named, ...namedIn(op)])
        if (first !== null)
          for (const making of makingsOf(first)) if (making.file === step.file) hold(step, making);
    }
  return holds;
}

/** Every element an op names: what it is on, where it goes, and what it went from. */
export const namedBy = (op: Op): ReadonlyArray<Id> => [
  ...("id" in op ? [op.id] : []),
  ...("parent" in op && typeof op.parent === "string" ? [op.parent] : []),
  ...("after" in op && typeof op.after === "string" ? [op.after] : []),
  ...("ids" in op && op.ids !== undefined ? op.ids : []),
  ...(op.op === "move" ? [op.from.parent, ...(op.from.after === null ? [] : [op.from.after])] : []),
];
const VALUES = new Set(["style", "class", "attr"]);

/**
 * The saved steps a fold of `fresh` reads (A25: a page at rest changes only by a step). What a save
 * holds is settled: where the fold starts from the project's page, what a saved step put in, took
 * out, brought back or moved is never laid again, nor the looks, classes and attributes of elements
 * no fresh step names and no undo took a saved step back on; that page holds them as the saved steps
 * left them. Any other element's bytes come from an op (a draw's or a copy's html, what a deletion
 * kept, an earlier fold's piece, a make's text) as they were when it was made, so every saved look
 * on it is read. Read whole: a saved step a fresh undo names, and what it names in turn; a saved
 * step after a fresh one in the order on the same thing; a taking back a fresh step is part of
 * (`takingBackOf`). Saved typings are read as before.
 */
export function knownFor(
  known: ReadonlyArray<OpStep>,
  fresh: ReadonlyArray<OpStep>,
  project: ReadonlyMap<string, IdText>,
): ReadonlyArray<OpStep> {
  const byKey = byStamp<OpStep>();
  for (const step of known) byKey.set(step, step);
  const whole = byStamp<true>();
  const wholeKeys = new Set<string>();
  const context = new Set<string>();
  const placing = new Map<string, ReadonlySet<Id>>();
  // The ids the saved page of a file holds, once a file.
  const standingAt = new Map<string, ReadonlySet<Id>>();
  const standingIn = (file: string) => {
    let ids = standingAt.get(file);
    if (ids === undefined) {
      ids = new Set(project.get(file)?.ids.values() ?? []);
      standingAt.set(file, ids);
    }
    return ids;
  };
  const named = new Set<Id>();
  // Files whose fold may start elsewhere than the project's page (`fileNow`): one dropped or made
  // more than once, since a page made again starts from its make's text where the saves do not
  // hold that make. A saved drop an undo took back (and nothing took that undo back) dropped
  // nothing (pSwIAJ: a page dropped and brought back read every saved step again at any act, and
  // a bold went behind an italic beside it).
  const elsewhere = new Set<string>();
  const made = new Set<string>();
  const undoneBy = new Map<string, Array<string>>();
  for (const step of [...known, ...fresh])
    for (const op of step.ops)
      if (op.op === "undo")
        undoneBy.set(stepKey(op.of), [...(undoneBy.get(stepKey(op.of)) ?? []), stepKey(step)]);
  const takenBack = (key: string): boolean =>
    (undoneBy.get(key) ?? []).some((undo) => !takenBack(undo));
  for (const steps of [known, fresh])
    for (const step of steps)
      for (const op of step.ops)
        if (op.op === "drop" && !(steps === known && takenBack(stepKey(step))))
          elsewhere.add(step.file);
        else if (op.op === "make" && made.has(step.file)) elsewhere.add(step.file);
        else if (op.op === "make") made.add(step.file);
  // A look is also work: what keeps a thing or a page taken back by its maker (`takingBackOf`) is
  // read whole.
  const holding = takingBackOf([...known, ...fresh]);
  const reach = (step: OpStep) => {
    for (const op of step.ops) {
      if (op.op !== "undo") {
        for (const id of namedBy(op)) named.add(id);
        continue;
      }
      if (whole.has(op.of)) continue;
      whole.set(op.of, true);
      wholeKeys.add(stepKey(op.of));
      const one = byKey.get(op.of);
      if (one !== undefined) reach(one);
    }
  };
  for (const step of fresh) reach(step);
  // Where a fresh step comes before a saved one in the order on the same thing, the save laid them
  // the other way round: a saved step later than a fresh one, or than a saved one a fresh undo takes
  // back, that changes what that one names, or names what that one changes, is laid again after
  // it, so the order decides as at every Mate, what it changed since does not go back, and who did
  // it is told (`lost`, by whom). Two inserts after one neighbour or in one parent are the stamps'
  // business (`foldPage`).
  const shape = (step: OpStep) => {
    const ops = step.ops.filter((op) => STRUCTURE.has(op.op));
    // What it puts in, takes out or moves, and the neighbours a move takes its thing from and to (an
    // insert's thing carries its own stamp; a moved thing does not).
    const things = new Set(
      ops.flatMap((op) => [
        ...("id" in op ? [op.id] : []),
        ...("ids" in op ? op.ids : []),
        ...(op.op === "move"
          ? [op.from.after, op.after].flatMap((id) => (id === null ? [] : [id]))
          : []),
      ]),
    );
    const names = new Set(ops.flatMap(namedBy).filter((id) => id !== "body"));
    // What it took out or moved away: where the saved page no longer holds one of them, a fresh step
    // that names it finds where it stood only by this one.
    const took = new Set(
      ops.flatMap((op) =>
        op.op === "delete" ? [op.id, ...op.ids] : op.op === "move" ? [op.id] : [],
      ),
    );
    return { things, names, took };
  };
  const meets = (a: ReturnType<typeof shape>, b: ReturnType<typeof shape>) =>
    [...a.things].some((id) => b.names.has(id)) || [...b.things].some((id) => a.names.has(id));
  // A fresh step a fresh undo takes back (and no fresh redo puts again) changes nothing: it orders
  // nothing either.
  const freshUndone = new Map<string, number>();
  for (const step of fresh)
    for (const op of step.ops)
      if (op.op === "undo")
        freshUndone.set(stepKey(op.of), (freshUndone.get(stepKey(op.of)) ?? 0) + 1);
  const takenBackFresh = (step: OpStep) =>
    (freshUndone.get(stepKey(step)) ?? 0) % 2 === 1 &&
    !fresh.some(
      (other) =>
        other.ops.some((op) => op.op === "undo" && stepKey(op.of) === stepKey(step)) &&
        freshUndone.has(stepKey(other)),
    );
  const before = [
    ...fresh.filter((step) => !takenBackFresh(step)),
    ...known.filter((step) => whole.has(step)),
  ].flatMap((step) => {
    const it = shape(step);
    // A fresh typing names its line too: a later saved deletion of that line is laid after it, so
    // its maker is told who took the line.
    for (const op of step.ops)
      if ((op.op === "runs" || op.op === "text") && op.id !== "body") it.names.add(op.id);
    return it.names.size === 0 ? [] : [{ step, it }];
  });
  for (const step of known) {
    if (whole.has(step) || !step.ops.some((op) => STRUCTURE.has(op.op))) continue;
    const it = shape(step);
    const here = before.filter((one) => one.step.file === step.file);
    if (here.some((one) => later(step, one.step) && meets(one.it, it))) context.add(stepKey(step));
    else {
      // A saved deletion or move of what a fresh step names and the saved page does not hold,
      // earlier or later, is read for where it took it from, and nothing else of its step: on the
      // saved page it lays nothing (211: an insert
      // after a box a saved deletion took out went first without it; 211 after the swap: the
      // group the deletion's step undid laid its other things again).
      const standing = standingIn(step.file);
      const gone = [...it.took].filter(
        (id) => !standing.has(id) && here.some((one) => one.it.names.has(id)),
      );
      if (gone.length > 0) placing.set(stepKey(step), new Set(gone));
    }
  }
  // What a fresh undo brings back that a saved deletion of another took out too: that deletion is
  // read, so the thing is back only where no deletion of it is left standing (A74: Ana and Ben
  // delete h1, Ben takes his back, and h1 came back because Ana's was never read).
  const ofFresh = new Map(fresh.map((step) => [stepKey(step), step]));
  const bringsBack = new Set(
    fresh.flatMap((step) =>
      step.ops.flatMap((op) =>
        op.op === "undo"
          ? ((ofFresh.get(stepKey(op.of)) ?? byKey.get(op.of))?.ops.flatMap((one) =>
              one.op === "delete" ? [one.id, ...one.ids] : [],
            ) ?? [])
          : [],
      ),
    ),
  );
  if (bringsBack.size > 0)
    for (const step of known) {
      if (whole.has(step) || context.has(stepKey(step))) continue;
      const standing = standingIn(step.file);
      const theirs = step.ops.flatMap((op) =>
        op.op === "delete"
          ? [op.id, ...op.ids].filter((id) => bringsBack.has(id) && !standing.has(id))
          : [],
      );
      if (theirs.length > 0)
        placing.set(stepKey(step), new Set([...(placing.get(stepKey(step)) ?? []), ...theirs]));
    }
  // A taking back is decided once, by the save that first holds the undo and what keeps its thing
  // together: from then its page holds the answer, whatever a later law would say of the same steps.
  // It is decided again by this fold, which reads all of it whole, where its making or an undo of
  // it is fresh, or where the fresh steps change the answer the saved ones give (work on a thing the
  // save holds taken back, by a canvas that had not heard the undo; an undo of the work that kept
  // it; a redo).
  const freshKeys = new Set(fresh.map(stepKey));
  const steps = new Map([...known, ...fresh].map((step) => [stepKey(step), step]));
  const stands = (making: string) => {
    const step = steps.get(making);
    if (step === undefined) return false;
    if (step.ops.some((op) => op.op === "make")) return project.has(step.file);
    const made = `s:${step.seat}:${String(step.clock)}:`;
    return [...(project.get(step.file)?.ids.values() ?? [])].some((id) => id.startsWith(made));
  };
  const undos = new Map<string, Array<string>>();
  for (const step of steps.values())
    for (const op of step.ops)
      if (op.op === "undo")
        undos.set(stepKey(op.of), [...(undos.get(stepKey(op.of)) ?? []), stepKey(step)]);
  const works = new Map<string, Array<string>>();
  for (const [work, makings] of holding)
    for (const making of makings) works.set(making, [...(works.get(making) ?? []), work]);
  let answers: ((making: string) => boolean) | undefined;
  const changed = (making: string) => {
    answers ??= (() => {
      const saved = cancelledOf(known).cancelled;
      const now = cancelledOf([...known, ...fresh]).cancelled;
      return (key: string) => {
        const step = steps.get(key);
        return (
          step !== undefined &&
          step.ops.some(
            (op, at) =>
              (op.op === "insert" || op.op === "make") && saved(step, at) !== now(step, at),
          )
        );
      };
    })();
    return answers(making);
  };
  const deciding = new Set<string>();
  // The undos of a settled taking back whose thing the save keeps are not laid again: without the
  // work that keeps it, they would take it back. One the save took back stays read: its making may
  // be (its words are).
  const settled = new Set<string>();
  for (const [making, by] of works) {
    const taking = [making, ...(undos.get(making) ?? [])];
    const all = [...taking, ...by];
    if (
      taking.some((key) => freshKeys.has(key)) ||
      (all.some((key) => freshKeys.has(key) || wholeKeys.has(key)) && changed(making))
    )
      for (const key of all) deciding.add(key);
    else if (stands(making)) settled.add(making);
  }
  // A value taken back is written back from its first op's `from`, not left as it stands: every
  // look on what a taken-back step names is read too.
  for (const step of known)
    for (const op of step.ops)
      if (op.op === "undo")
        for (const one of byKey.get(op.of)?.ops ?? []) for (const id of namedBy(one)) named.add(id);
  // Per file, the ids of the project's page where the fold starts from it, else none; its body is
  // on every page it holds.
  const pageIds = new Map<string, ReadonlySet<Id>>();
  const fromProject = (file: string, id: Id) => {
    let ids = pageIds.get(file);
    if (ids === undefined) {
      const page = elsewhere.has(file) ? undefined : project.get(file);
      ids = new Set(page === undefined ? [] : ["body", ...page.ids.values()]);
      pageIds.set(file, ids);
    }
    return ids.has(id);
  };
  const freshParts = new Set(
    fresh.flatMap((step) =>
      step.ops.flatMap((op) =>
        op.op === "head"
          ? [`${step.file}\nhead`]
          : op.op === "outer"
            ? [`${step.file}\n${op.part}`]
            : [],
      ),
    ),
  );
  // A fresh thing finds its place on the page as it stands (`foldPage`, by the stamps its things
  // carry).
  const onPage = (file: string) => !elsewhere.has(file) && project.has(file);
  return known.flatMap((step) => {
    const key = stepKey(step);
    if (whole.has(step) || deciding.has(key) || context.has(key)) return [step];
    const places = placing.get(key);
    const ops = step.ops.filter(
      (op) =>
        (places !== undefined &&
          ((op.op === "delete" && [op.id, ...op.ids].some((id) => places.has(id))) ||
            (op.op === "move" && places.has(op.id)))) ||
        // The page's head and its parts outside the drawing (a style block, its end tags) as the
        // saves left them: read again only where a fresh step sets the same.
        (!(onPage(step.file) && op.op === "head" && !freshParts.has(`${step.file}\nhead`)) &&
          !(
            onPage(step.file) &&
            op.op === "outer" &&
            !op.part.startsWith("in:") &&
            !freshParts.has(`${step.file}\n${op.part}`)
          ) &&
          !(onPage(step.file) && op.op === "undo" && settled.has(stepKey(op.of))) &&
          !(onPage(step.file) && STRUCTURE.has(op.op)) &&
          (!VALUES.has(op.op) ||
            ("id" in op && (!fromProject(step.file, op.id) || named.has(op.id))))),
    );
    return ops.length === step.ops.length ? [step] : ops.length === 0 ? [] : [{ ...step, ops }];
  });
}

/** The elements an op needs standing to take its place. */
export const needsOf = (op: Op): ReadonlyArray<Id> =>
  op.op === "insert" || op.op === "restore"
    ? [op.parent]
    : op.op === "move"
      ? [op.id, op.parent]
      : op.op === "head" || !("id" in op) || op.op === "token" || op.op === "entry"
        ? []
        : [op.id];

/**
 * The text a save of `file` holds: its saved page, the saved steps as context (those a fold of what
 * it carries reads, `knownFor`), exactly the steps it carries. The one way that text is made: the
 * saving Mate writes it (`designOps`), every Mate that takes the save in folds it again to check it.
 */
export const saveText = (
  file: string,
  page: IdText | null,
  saved: ReadonlyArray<OpStep>,
  carried: ReadonlyArray<OpStep>,
  holds: (step: OpStep) => boolean,
): IdText | null => {
  const own = carried.filter((step) => step.file === file);
  const project = new Map(page === null ? [] : [[file, page] as const]);
  const context = knownFor(
    saved.filter((step) => step.file === file),
    own,
    project,
  );
  return fileNow(file, page, [...context, ...own], { holds }).file;
};

/**
 * A design at one Mate, of ops (SAVES-OPS.md §3, §7): `see`, the project with every step known
 * here, as a person here sees it; `save`, the project with this seat's steps that may go. A step
 * of mine waits whole when one of its ops needs an element that stands only by another seat's
 * step the project does not hold yet, or one no step known here made (heard by my canvas alone);
 * a later step of mine waits only where it rests on a waiting one, and every other goes, so a save
 * may hold my steps with a gap: a step is held by its own stamp. `lost`: my ops that do not stand
 * in what I see, with who deleted what they needed.
 */
export function designOps(input: {
  readonly project: ReadonlyMap<string, IdText>;
  readonly holds: OpHolds;
  /** The project's saves' steps known here: what each value of the project is judged by. */
  readonly known: ReadonlyArray<OpStep>;
  readonly seat: string;
  readonly mine: ReadonlyArray<OpStep>;
  readonly theirs: ReadonlyArray<OpStep>;
  /** Another seat's steps taken out unsaved: they stand nowhere. */
  readonly dropped?: ReadonlyArray<OpStep>;
}): {
  readonly save: ReadonlyMap<string, IdText>;
  readonly see: ReadonlyMap<string, IdText>;
  readonly ready: ReadonlyArray<OpStep>;
  readonly waiting: ReadonlyArray<OpStep>;
  readonly lost: ReadonlyArray<LostOp>;
} {
  // Held by the saves: up to the counter every step of which they hold, and above it by its stamp.
  const saved = new Set(input.known.map((step) => `${stepKey(step)}\n${step.file}`));
  const held = (step: OpStep) =>
    (input.holds.get(step.seat)?.get(step.file) ?? -Infinity) >= step.clock ||
    saved.has(`${stepKey(step)}\n${step.file}`);
  const out = new Set((input.dropped ?? []).map(stepKey));
  const theirs = input.theirs.filter((step) => !held(step) && !out.has(stepKey(step)));
  const mine = input.mine.filter((step) => !held(step)).toSorted((a, b) => a.clock - b.clock);
  const unsaved = new Set(theirs.filter(({ seat }) => seat !== input.seat).map(stepKey));
  const files = new Set([...mine, ...theirs, ...input.known].map(({ file }) => file));
  const known = knownFor(
    input.known,
    [...input.mine, ...input.theirs, ...(input.dropped ?? [])],
    input.project,
  );
  const fold = (file: string, steps: ReadonlyArray<OpStep>) =>
    fileNow(file, input.project.get(file) ?? null, steps, { holds: held });
  // A step of mine waits on an element another seat made in a step the project does not hold,
  // or one that stands only because such a step EARLIER than mine brought it back (an undo of
  // its deletion): what one waits on is always earlier in the order, so the earliest waiting step
  // of all can go, and none loops. One brought back later than mine is the fold's business.
  const all = new Map(
    [...input.known, ...mine, ...input.theirs].map((step) => [stepKey(step), step]),
  );
  const back = new Map<Id, Stamp>();
  for (const step of theirs) {
    if (step.seat === input.seat) continue;
    for (const op of step.ops) {
      const ids =
        op.op === "restore"
          ? [op.id, ...op.ids]
          : op.op === "undo"
            ? (all.get(stepKey(op.of))?.ops ?? []).flatMap((one) =>
                one.op === "delete" ? [one.id, ...one.ids] : [],
              )
            : [];
      for (const id of ids) {
        const known = back.get(id);
        if (known === undefined || later(known, step)) back.set(id, step);
      }
    }
  }
  // What stands for a step of mine: the project with my steps before it, never what it or a later
  // step of mine takes away (a thing I delete that another brought back would wait on itself).
  const standsHere = (step: OpStep, id: Id) => {
    const page = ownPage(step);
    return page != null && (id === "body" || [...page.ids.values()].includes(id));
  };
  // An element whose making step its maker took back, unsaved, that no change of another keeps
  // (`heldOf`): it stands nowhere, so a deletion of it never waits (SAVES-OPS §3 "Waiting").
  // Judged over every step known at the first ask: only another's unsaved step or page asks.
  let judged: ((step: Stamp, at: number) => boolean) | undefined;
  const cancelled = (step: Stamp, at: number) =>
    (judged ??= cancelledOf([...all.values()]).cancelled)(step, at);
  const takenBack = (id: Id) => {
    const made = all.get(stepKey(stampOf(id)));
    return made !== undefined && made.ops.every((_, at) => cancelled(made, at));
  };
  // A thing of another Mate's seat that no step known here made and the project does not hold:
  // my canvas had it over the room before its maker's Mate told or saved it. What names it waits
  // for that, a deletion too: saved before, it would delete nothing, and its undo make the thing
  // from what the deletion saw, as mine.
  const madeHere = new Set([...all.keys(), ...(input.dropped ?? []).map(stepKey)]);
  // A step of mine that only puts things in, all of it taken back by an undo of mine here, leaves
  // nothing standing anywhere: it waits for nothing, and the two are saved without a byte. One never
  // taken back waits: the page it is on may still come (its maker's Mate not heard yet).
  const undoneHere = new Set(
    input.mine.flatMap((one) =>
      one.ops.flatMap((op) => (op.op === "undo" ? [stepKey(op.of)] : [])),
    ),
  );
  const leavesNothing = (step: OpStep) =>
    undoneHere.has(stepKey(step)) &&
    step.ops.every((op, at) => op.op === "insert" && cancelled(step, at));
  const unheard = (step: OpStep, id: Id) => {
    if (leavesNothing(step)) return false;
    const maker = stampOf(id);
    if (maker.seat === "" || maker.seat.split(".")[0] === step.seat.split(".")[0]) return false;
    if (madeHere.has(stepKey(maker))) return false;
    const page = input.project.get(step.file);
    return page === undefined || ![...page.ids.values()].includes(id);
  };
  const needsTheirs = (step: OpStep, id: Id) => {
    if (unsaved.has(stepKey(stampOf(id)))) return !takenBack(id);
    const by = back.get(id);
    return by !== undefined && later(step, by) && !standsHere(step, id);
  };
  // A page another seat made in a step the project does not hold yet, which a step of mine stands
  // on in the fold (its drop, its title, anything on it: `madeOn` of the makes that stand there):
  // that step waits for the save, else my save would write their page as mine. A make that loses
  // to a page of its name standing already (`lifeOf`) is nothing to wait for: work on that page
  // goes. One of mine earlier than their make goes: two makers never wait on each other.
  const madeUnsaved = (step: OpStep) => {
    const makes = theirs.filter(
      (their) =>
        their.file === step.file &&
        their.seat !== input.seat &&
        their.ops.some((op) => op.op === "make") &&
        later(step, their),
    );
    if (makes.length === 0) return false;
    const steps = [...known, ...mine, ...theirs];
    const outdone = new Set(
      lifeOf(placedOf(step.file, steps), input.project.get(step.file) ?? null, held).outdone.map(
        ({ make }) => stepKey(make.stamp),
      ),
    );
    const standingMakes = steps.filter(
      (one) =>
        one.file === step.file &&
        one.ops.some((op) => op.op === "make") &&
        !outdone.has(stepKey(one)),
    );
    const on = madeOn(step, standingMakes, (one) =>
      one.ops.every((op, at) => op.op !== "make" || !cancelled(one, at)),
    );
    return on !== undefined && makes.some((their) => stepKey(their) === stepKey(on));
  };
  const ready: Array<OpStep> = [];
  const waiting: Array<OpStep> = [];
  // What an op needs standing; an undo, what the ops it takes back need where they go back to.
  const needs = (op: Op, seen: ReadonlySet<string> = new Set()): ReadonlyArray<Id> => {
    if (op.op !== "undo") return needsOf(op);
    const key = stepKey(op.of);
    if (seen.has(key)) return [];
    return (all.get(key)?.ops ?? []).flatMap((one) =>
      one.op === "delete"
        ? [one.parent]
        : one.op === "move"
          ? [one.id, one.from.parent]
          : one.op === "insert" || one.op === "restore"
            ? []
            : needs(one, new Set([...seen, key])),
    );
  };
  // An undo of my move or deletion of a thing another seat moved in a step the project does not
  // hold yet, earlier than mine: it goes back to the `from` that names their place, so saved
  // before them it would put the thing where only their unsaved step put it (or nowhere).
  const placedByTheirs = (step: OpStep, op: Op, seen: ReadonlySet<string> = new Set()): boolean => {
    if (op.op === "undo") {
      const key = stepKey(op.of);
      return (
        !seen.has(key) &&
        (all.get(key)?.ops ?? []).some((one) => placedByTheirs(step, one, new Set([...seen, key])))
      );
    }
    return (
      seen.size > 0 &&
      (op.op === "move" || op.op === "delete") &&
      theirs.some(
        (their) =>
          their.file === step.file &&
          unsaved.has(stepKey(their)) &&
          later(step, their) &&
          their.ops.some((one) => one.op === "move" && one.id === op.id),
      )
    );
  };
  // A deletion of mine that does not name something which stands inside it in my own steps'
  // fold: I saw it elsewhere, by another's step the project does not hold yet (moved out, or
  // its holder dissolved). Saved before that step, the deletion would take it along. A deletion
  // that names only itself dissolves, and leaves what is in it standing anyway.
  const inside = (piece: IdText, id: Id, children = false): ReadonlyArray<Id> => {
    const tree = readScreen(piece.text);
    const order = ordered(tree);
    const at = order.findIndex((_, n) => piece.ids.get(n) === id);
    if (at < 0) return [];
    const [from, to] = tree.nodes.get(order[at]!)!.range;
    const holder = order[at]!;
    return order.flatMap((node, n) => {
      const [a, b] = tree.nodes.get(node)!.range;
      const within = children
        ? tree.nodes.get(node)!.parent === holder
        : n !== at && a >= from && b <= to;
      return within ? [piece.ids.get(n)!] : [];
    });
  };
  // Whether another Mate's unsaved steps in a file change the page that stands once my steps
  // before mine here are saved. Steps that change nothing of it (a drag and its undo, a move and
  // the move back) are nothing to wait for: what they took out is back where it was.
  const saving = new Map<string, boolean>();
  const changesPage = (their: OpStep, step: OpStep) => {
    const mate = their.seat.split(".")[0];
    const key = `${mate}\n${their.file}\n${stepKey(step)}`;
    let answer = saving.get(key);
    if (answer === undefined) {
      const before = [...known, ...mine.filter((own) => later(step, own))];
      const steps = theirs.filter(
        (one) =>
          one.file === their.file && one.seat.split(".")[0] === mate && unsaved.has(stepKey(one)),
      );
      answer =
        (fold(their.file, [...before, ...steps]).file?.text ?? null) !==
        (fold(their.file, before).file?.text ?? null);
      saving.set(key, answer);
    }
    return answer;
  };
  const ownBefore = new Map<string, IdText | null>();
  /** The moves and deletions of another's unsaved steps earlier than mine in that file. */
  // What an op takes out of a holder: a move from where it was, a deletion from its parent; an
  // undo, what the ops it takes back put in (a move or a put-in taken back leaves the holder it
  // went into), outside its `keep`; an undo of an undo, the ops made again.
  const takingsOf = (
    op: Op,
    seen: ReadonlySet<string> = new Set(),
    back = false,
  ): ReadonlyArray<{ readonly id: Id; readonly from: Id }> => {
    if (op.op === "undo") {
      const key = stepKey(op.of);
      if (seen.has(key)) return [];
      const keep = new Set(op.keep ?? []);
      return (all.get(key)?.ops ?? []).flatMap((one, at) =>
        keep.has(at) ? [] : takingsOf(one, new Set([...seen, key]), !back),
      );
    }
    if (back)
      return op.op === "move" || op.op === "insert" || op.op === "restore"
        ? [{ id: op.id, from: op.parent }]
        : [];
    return op.op === "move"
      ? [{ id: op.id, from: op.from.parent }]
      : op.op === "delete"
        ? [{ id: op.id, from: op.parent }]
        : [];
  };
  const theirTakings = (step: OpStep) =>
    theirs.flatMap((their) =>
      their.file === step.file &&
      unsaved.has(stepKey(their)) &&
      later(step, their) &&
      changesPage(their, step)
        ? their.ops.flatMap((one) => takingsOf(one))
        : [],
    );
  const unseenInside = (step: OpStep, op: Op) => {
    // Words of mine that leave out a thing another's unsaved step took out of their element
    // (moved out, deleted, dissolved there), not taken out by my own step: saved before that
    // step, the words would drop it too.
    if (op.op === "runs") {
      const named = new Set(keptIn(op.to));
      const own = new Set(
        step.ops.flatMap((one) => (one.op === "delete" ? [one.id, ...one.ids] : [])),
      );
      return theirTakings(step).some(
        ({ id, from }) => from === op.id && !named.has(id) && !own.has(id),
      );
    }
    if (op.op !== "delete" || op.ids.every((id) => id === op.id)) return false;
    // Only where another moved or deleted something before it is my own fold read (once a step).
    const takings = theirTakings(step);
    if (takings.length === 0) return false;
    // A thing it names that another's unsaved step moved: saved before that step, the deletion
    // would take along what that step's mover took out of it since (seen out by me).
    if (takings.some(({ id }) => id !== op.id && op.ids.includes(id))) return true;
    const page = ownPage(step);
    return page != null && inside(page, op.id).some((id) => !op.ids.includes(id));
  };
  const ownPage = (step: OpStep) => {
    const key = stepKey(step);
    if (!ownBefore.has(key))
      ownBefore.set(
        key,
        fold(step.file, [...known, ...mine.filter((own) => later(step, own))]).file,
      );
    return ownBefore.get(key);
  };
  // The guarantee under the reasons above: a save never names a thing or a step that neither it
  // nor an earlier save holds, where it is known here unsaved (another seat's live step, or one of
  // mine this save does not take): what an op changes, moves or puts something into, the elements
  // a typing's words go into, where a move takes it from, the step an undo names. A deletion rests
  // only on where it takes its thing from: what it takes that stands nowhere goes anyway. A step
  // let go is no longer known unsaved: none waits on it.
  const inSave = new Set<string>();
  const ownUnsaved = new Set(mine.map(stepKey));
  // Where a move or a deletion takes a thing from is where the last step that moved it put it:
  // another's earlier unsaved move of it is what my move's `from` or my deletion's place rests on
  // (a save folding without it reads the thing as standing there before).
  const placersOf = (step: OpStep, id: Id): ReadonlyArray<Stamp> =>
    theirs.filter(
      (their) =>
        their.file === step.file &&
        unsaved.has(stepKey(their)) &&
        later(step, their) &&
        their.ops.some((one) => (one.op === "move" || one.op === "restore") && one.id === id) &&
        changesPage(their, step),
    );
  // A page made again under a name another's earlier unsaved drop freed rests on that drop: saved
  // before it, HQ would meet two pages of one name.
  const droppersOf = (step: OpStep): ReadonlyArray<Stamp> =>
    theirs.filter(
      (their) =>
        their.file === step.file &&
        unsaved.has(stepKey(their)) &&
        later(step, their) &&
        their.ops.some((one) => one.op === "drop"),
    );
  // A typing's words rest on the typings it was typed on: saved before them it would lay its words
  // on a line without theirs, and a save is never laid again (breaker-fRhggg: Ben's "bw1" over
  // Ana's unsaved "t0xxx" saved as "bw1 h1").
  const wordsOf = (runs: ReadonlyArray<WordRun> | string) =>
    new Set(wordsIn(typeof runs === "string" ? [runs] : runs));
  const typedOn = (step: OpStep, op: Op): ReadonlyArray<Stamp> => {
    if (op.op !== "runs" && op.op !== "text") return [];
    const on = wordsOf(op.from);
    return [...theirs, ...mine].filter(
      (other) =>
        other !== step &&
        other.file === step.file &&
        later(step, other) &&
        other.ops.some((one) => {
          if ((one.op !== "runs" && one.op !== "text") || one.id !== op.id) return false;
          const was = wordsOf(one.from);
          return [...wordsOf(one.to)].some((word) => !was.has(word) && on.has(word));
        }),
    );
  };
  const restsOnUnsaved = (step: OpStep) =>
    step.ops.some((op) =>
      (op.op === "undo"
        ? [op.of]
        : op.op === "delete"
          ? placersOf(step, op.id)
          : [
              ...[...needsOf(op), ...(op.op === "move" ? [op.from.parent] : [])].map(stampOf),
              ...(op.op === "move" ? placersOf(step, op.id) : []),
              ...(op.op === "make" ? droppersOf(step) : []),
              // The place beside it, made by a step earlier in the order (A69: a box put right after
              // one a colleague drew a second ago keeps that place, saved after it).
              ...((op.op === "insert" || op.op === "move") && op.after !== null
                ? [stampOf(op.after)].filter((made) => later(step, made))
                : []),
              ...typedOn(step, op),
              ...namedIn(op).map(stampOf),
            ]
      ).some((stamp) => {
        const key = stepKey(stamp);
        return (
          (unsaved.has(key) || ownUnsaved.has(key)) && !inSave.has(key) && key !== stepKey(step)
        );
      }),
    );
  for (const step of mine) {
    const waits =
      madeUnsaved(step) ||
      step.ops.some(
        (op) =>
          namedBy(op).some((id) => unheard(step, id)) ||
          unseenInside(step, op) ||
          placedByTheirs(step, op) ||
          needs(op).some((id) => needsTheirs(step, id)),
      ) ||
      restsOnUnsaved(step);
    if (waits) waiting.push(step);
    else {
      ready.push(step);
      inSave.add(stepKey(step));
    }
  }
  const ours = new Set(mine.map(stepKey));
  const own = (seat: string) => seat === input.seat || seat.startsWith(`${input.seat}.`);
  const see = new Map(input.project);
  const save = new Map(input.project);
  const lost: Array<LostOp> = [];
  // A file the project holds with every step on it saved: it is what the project holds, byte for
  // byte; folding saved steps over the save they are in writes nothing anew.
  const open = new Set([...mine, ...theirs].map(({ file }) => file));
  for (const file of files) {
    if (!open.has(file)) continue;
    const shown = fold(file, [...known, ...mine, ...theirs]);
    if (shown.file === null) see.delete(file);
    else see.set(file, shown.file);
    // An undo is not taken back where another seat's later work, held by the saves, keeps its thing
    // (`kept`: work not saved yet may still go, and the line would be false), or where what it brings
    // back had no place as it was made (taken by a step before it); never where a step after it took
    // its thing away again: that undo was taken back. Told of this Mate's own seats, saved or not
    // (the work may come after the save that held it).
    const notTaken = ({ step, by, kept }: LostOp) =>
      kept === undefined ? by === undefined || !later(by, step) : kept === "saved";
    // Whether a save's undo was kept is read of every step known, not only those this fold lays
    // again: a save decided it, and its maker is told when the work that keeps it comes in a save.
    const kept = heldUndos(file, placedOf(file, [...input.known, ...mine, ...theirs]), held);
    const told = [
      ...shown.lost.filter(
        (one) =>
          one.kept === undefined ||
          !kept.some((other) => stepKey(other.step) === stepKey(one.step) && other.op === one.op),
      ),
      ...kept,
    ];
    // A saved step of this Mate's that another's live step heard here overrules is told too: its
    // Mate hears that step before it is saved.
    const heard = new Set(theirs.map(stepKey));
    lost.push(
      ...told.filter((one) =>
        one.op.op === "undo"
          ? own(one.step.seat) && notTaken(one)
          : ours.has(stepKey(one.step)) ||
            (own(one.step.seat) && one.by !== undefined && heard.has(stepKey(one.by))),
      ),
    );
    const saved = saveText(file, input.project.get(file) ?? null, input.known, ready, held);
    if (saved === null) save.delete(file);
    else save.set(file, saved);
  }
  return { save, see, ready, waiting, lost };
}

/**
 * The undo of one of my steps, made now at `clock` (SAVES-OPS.md §3), as the canvas and the Mate
 * both make it: a step naming the one it takes back. What it cannot take back is said: an
 * addition somebody changed inside since stays (kept), a change on something deleted since has
 * nothing left to take back. Refused when nothing of it can be done; `keep` then names the ops
 * refused because somebody built on them, every other refused op names a thing that does not stand
 * now (it would count again should the thing come back).
 */
export function undoOf(
  step: OpStep,
  now: {
    readonly steps: ReadonlyArray<OpStep>;
    readonly ids: IdMap;
    /** The steps' ops of the step's file in the order (`placedOf`), where the caller has them. */
    readonly placed?: ReadonlyArray<Placed>;
  },
  clock: number,
):
  | { readonly step: OpStep; readonly told: ReadonlyArray<LostOp> }
  | { readonly refused: ReadonlyArray<LostOp> } {
  // Undoing a redo is undoing what it brought back: the same step, kept where it must be.
  const named = (one: Op | undefined) =>
    one?.op === "undo"
      ? now.steps.find((each) => each.file === step.file && stepKey(each) === stepKey(one.of))
      : undefined;
  const undone = step.ops.length === 1 ? named(step.ops[0]) : undefined;
  const brought = undone?.ops.length === 1 ? named(undone.ops[0]) : undefined;
  if (brought !== undefined) return undoOf(brought, now, clock);
  const standing = new Set(["body", ...now.ids.values()]);
  const stamp = { clock: step.clock, seat: step.seat };
  const placed = now.placed ?? placedOf(step.file, now.steps);
  const after = placed.filter((one) => one.live && !saysNothing(one.op) && later(one.stamp, stamp));
  const madeHere = (id: Id) => stepKey(stampOf(id)) === stepKey(stamp);
  /**
   * Who took it away since the step: the last deletion that found it standing, where that came
   * after the step. One that found it gone already took nothing: a thing gone before the step
   * never held the step's change, and its undo loses nothing.
   */
  const deletedBy = (id: Id) => {
    let taker: Placed | undefined;
    let stands = true;
    for (const one of placed) {
      if (!one.live) continue;
      const { op } = one;
      if (
        op.op === "insert"
          ? insertedIds(op).includes(id)
          : op.op === "restore" && op.ids.includes(id)
      )
        stands = true;
      else if (op.op === "delete" && (op.id === id || op.ids.includes(id)) && stands) {
        taker = one;
        stands = false;
      }
    }
    return taker !== undefined && later(taker.stamp, stamp) ? taker.stamp : undefined;
  };
  const by = (one: Placed | Stamp | undefined) => {
    const at = one === undefined ? undefined : "stamp" in one ? one.stamp : one;
    return at === undefined ? {} : { by: { seat: at.seat, clock: at.clock } };
  };
  const told: Array<LostOp> = [];
  let some = false;
  step.ops.forEach((op) => {
    if (op.op === "make") {
      // A page another seat drew in since is told so; whether it goes is the fold's to say,
      // alike wherever and whenever the drawing is heard (`fileNow`).
      const drawn = after.find(
        (one) =>
          one.stamp.seat !== step.seat &&
          one.op.op !== "delete" &&
          one.op.op !== "undo" &&
          (!("id" in one.op) || typeof one.op.id !== "string" || standing.has(one.op.id)),
      );
      if (drawn !== undefined) told.push({ step, op, ...by(drawn) });
      some = true;
      return;
    }
    if (op.op === "insert") {
      // Somebody's change inside counts while what it put or changed stands: one they took away
      // since (a drawing deleted again, a deletion itself) loses nothing with the addition.
      const inside = after.find(
        (one) =>
          one.stamp.seat !== step.seat &&
          one.op.op !== "delete" &&
          "id" in one.op &&
          typeof one.op.id === "string" &&
          standing.has(one.op.id) &&
          [...needsOf(one.op), one.op.id, ...namedIn(one.op)].some(madeHere),
      );
      // Kept by the fold while that change stands, with the whole step (`heldOf`); told so, of the
      // line where that change is to the words around it (`lineChangedBy`).
      if (inside !== undefined) {
        const line = lineChangedBy(step, inside.step);
        told.push({ step, op, ...by(inside), ...(line === undefined ? {} : { line }) });
        some = true;
        return;
      }
    }
    // Its own making taken back where somebody took the thing away since: the deletion took what
    // the undo would, and nothing of it is lost.
    if (op.op === "insert" && !standing.has(op.id)) {
      some = true;
      return;
    }
    // A token or an entry is no element: it is never deleted since, only set otherwise (R1).
    if (
      "id" in op &&
      typeof op.id === "string" &&
      op.op !== "restore" &&
      op.op !== "delete" &&
      op.op !== "token" &&
      op.op !== "entry" &&
      !standing.has(op.id)
    ) {
      told.push({ step, op, ...by(deletedBy(op.id)) });
      return;
    }
    // A deletion whose place was deleted since has nowhere to come back to.
    if (op.op === "delete" && !standing.has(op.parent)) {
      told.push({ step, op, ...by(deletedBy(op.parent)) });
      return;
    }
    some = true;
  });
  if (!some) return { refused: told };
  return {
    step: {
      seat: step.seat,
      clock,
      file: step.file,
      ops: [
        {
          op: "undo",
          of: { seat: step.seat, clock: step.clock },
        },
      ],
    },
    told,
  };
}

/** A made file's elements with the ids its step gives them. */
export const madeIds = (
  text: string,
  step: { readonly seat: string; readonly clock: number },
): IdMap =>
  new Map(
    ordered(readScreen(text)).map(
      (_, at) => [at, `s:${step.seat}:${String(step.clock)}:${String(at)}`] as const,
    ),
  );

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
/**
 * A list item's own key: its id (a note, a live screen), else when it was written (a reply), else
 * its name (a group of pages), else itself (a screen's file in a group, a slide).
 */
const itemKey = (item: unknown): string | null =>
  typeof item === "string"
    ? item
    : isObject(item)
      ? typeof item.id === "string"
        ? item.id
        : typeof item.at === "string"
          ? item.at
          : typeof item.name === "string"
            ? item.name
            : null
      : null;
/** A list whose items each have a key of their own, none twice: each item is an entry, and its order one more. */
const isList = (value: unknown): value is ReadonlyArray<unknown> =>
  Array.isArray(value) &&
  value.every((item) => itemKey(item) !== null) &&
  new Set(value.map(itemKey)).size === value.length;
const ORDER = "#order";
const listEntries = (at: string, list: ReadonlyArray<unknown>): Array<readonly [Id, unknown]> => {
  const out: Array<readonly [Id, unknown]> = [[`${at}${ORDER}`, list.map(itemKey)]];
  for (const item of list) {
    const key = `${at}/${pathPart(itemKey(item)!)}`;
    if (!isObject(item)) {
      out.push([key, true]);
      continue;
    }
    const own: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(item))
      if (isList(value)) out.push(...listEntries(`${key}/${pathPart(field)}`, value));
      else own[field] = value;
    out.push([key, own]);
  }
  return out;
};

/** Whether an entry is an item of a keyed list (`/notes/<id>`): its list's order stands beside it. */
const isItemOf = (entries: ReadonlyMap<Id, unknown>, id: Id): boolean =>
  entries.has(`${id.slice(0, id.lastIndexOf("/"))}${ORDER}`);
/**
 * An item of a keyed list as the ops on it that stand leave it, field by field: each field as the
 * latest of them that changed it set it (its `to` where it differs from its `from`), the others as
 * the item stood before the first of them. Two people changing one note at once, her words and his
 * Done, both stand. An op that makes the item (from nothing) or takes it away sets it whole.
 */
const fieldsOf = (first: Op, standing: ReadonlyArray<Placed>): unknown => {
  const from = first.op === "entry" ? first.from : null;
  let item: unknown = from;
  for (const { op } of standing) {
    if (op.op !== "entry") continue;
    if (!isObject(op.to) || !isObject(op.from) || !isObject(item)) {
      item = op.to;
      continue;
    }
    const next: Record<string, unknown> = { ...item };
    for (const field of new Set([...Object.keys(op.from), ...Object.keys(op.to)])) {
      const [was, now] = [op.from[field], op.to[field]];
      if (JSON.stringify(was) === JSON.stringify(now)) continue;
      if (now === undefined) delete next[field];
      else next[field] = now;
    }
    item = next;
  }
  return item;
};

/**
 * The JSON a set of entries says (`entriesOf`), each list in its order, what is new at its end in
 * the order its entries came: the steps' own order, so a fold that starts before two adds and one
 * that starts between them list them alike.
 */
interface EntryNode {
  value?: unknown;
  order?: ReadonlyArray<string>;
  readonly kids: Map<string, EntryNode>;
}
const unPath = (part: string) =>
  part.replaceAll("~2", "#").replaceAll("~1", "/").replaceAll("~0", "~");
function jsonOfEntries(
  entries: ReadonlyMap<Id, unknown>,
  /** Entries taken away, with what they held: where a group's pages went. */
  away: ReadonlyMap<Id, unknown>,
): Record<string, unknown> {
  const root: EntryNode = { kids: new Map() };
  const nodeAt = (parts: ReadonlyArray<string>) => {
    let node = root;
    for (const part of parts) {
      let next = node.kids.get(part);
      if (next === undefined) node.kids.set(part, (next = { kids: new Map() }));
      node = next;
    }
    return node;
  };
  for (const [id, value] of entries) {
    const parts = id.split("/").slice(1);
    const last = parts.at(-1)!;
    if (last.endsWith(ORDER))
      nodeAt([...parts.slice(0, -1), last.slice(0, -ORDER.length)]).order =
        value as ReadonlyArray<string>;
    else nodeAt(parts).value = value;
  }
  // A list whose order went (every item of it taken away) is a list still while something put
  // into one of its items stands (`listOf`).
  const isListNode = (node: EntryNode) =>
    node.value === undefined &&
    (node.order !== undefined || away.has(`/${pathOf(node).join("/")}${ORDER}`));
  const itemOf = (key: string, node: EntryNode): unknown => {
    if (node.value === true && node.kids.size === 0) return unPath(key);
    const item: Record<string, unknown> = { ...(isObject(node.value) ? node.value : {}) };
    for (const [field, kid] of node.kids)
      if (isListNode(kid)) item[unPath(field)] = listOf(kid, `${field}`);
    return item;
  };
  const listOf = (node: EntryNode, _field: string): ReadonlyArray<unknown> => {
    const here = [...node.kids].filter(([, kid]) => kid.value !== undefined);
    const named = new Set(node.order ?? []);
    const keys = [
      ...(node.order ?? []).map(pathPart).filter((key) => node.kids.get(key)?.value !== undefined),
      ...here.map(([key]) => key).filter((key) => !named.has(unPath(key))),
    ];
    // An item taken away whose own list still holds something somebody put there: that goes to
    // the item that holds what the taken one held (a group renamed); else the item stands again,
    // kept by what was put into it, as another's later work keeps a thing (a reply to a note
    // taken away meanwhile brings the note back, never under another note).
    for (const [key, kid] of node.kids) {
      if (kid.value !== undefined) continue;
      for (const [field, list] of kid.kids) {
        const left = [...list.kids].filter(([, one]) => one.value !== undefined);
        if (left.length === 0) continue;
        const held = new Set(
          [...away.keys()].flatMap((id) => {
            const prefix = `/${[...pathOf(node), key, field].join("/")}/`;
            return id.startsWith(prefix) ? [id.slice(prefix.length)] : [];
          }),
        );
        const into = keys.find((other) =>
          [...(node.kids.get(other)?.kids.get(field)?.kids.keys() ?? [])].some((one) =>
            held.has(one),
          ),
        );
        if (into === undefined) {
          // Nothing else stands to take it: the item stands again, holding only what was put there.
          const was = away.get(`/${[...pathOf(node), key].join("/")}`);
          kid.value = isObject(was) ? was : {};
          keys.push(key);
          list.order ??= [];
          continue;
        }
        const target = nodeAt([...pathOf(node), into, field]);
        for (const [one, entry] of left) if (!target.kids.has(one)) target.kids.set(one, entry);
        target.order ??= [];
      }
    }
    return keys.map((key) => itemOf(key, node.kids.get(key)!));
  };
  const paths = new Map<EntryNode, ReadonlyArray<string>>();
  const walk = (node: EntryNode, parts: ReadonlyArray<string>) => {
    paths.set(node, parts);
    for (const [key, kid] of node.kids) walk(kid, [...parts, key]);
  };
  walk(root, []);
  const pathOf = (node: EntryNode) => paths.get(node) ?? [];
  const out: Record<string, unknown> = {};
  for (const [key, node] of root.kids) {
    if (isListNode(node)) out[unPath(key)] = listOf(node, key);
    else if (node.value !== undefined) out[unPath(key)] = node.value;
    else if (node.kids.size > 0)
      out[unPath(key)] = Object.fromEntries(
        [...node.kids].flatMap(([inner, kid]) =>
          kid.value === undefined ? [] : [[unPath(inner), kid.value]],
        ),
      );
  }
  return out;
}

/**
 * One file of a design with the steps on it put together: whether it stands (made, dropped: the
 * latest that stands; a drop stands against any change after it), then its ops by kind: a page's
 * or component's elements (`pageNow`), the theme's tokens, `design.json`'s entries (an entry's
 * id is its path in the JSON, `/places/home.html`, `/notes/<id>`), any other file whole. Per
 * value the latest op that stands; a `whole` op writes the file anew, and what came after it goes
 * on top.
 */
/**
 * Whether a file stands, by its makes and drops in the order that stand: a make of a name that
 * stands already is lost (`outdone`, by what stood: two new pages of one name, the Mate names the
 * later one anew before it comes here), a drop of what does not stand does nothing. Before them:
 * the project's file, unless the project holds it as the first make's page. One answer for the
 * fold and for what a step of a page waits on (`designOps`).
 */
function lifeOf(
  placed: ReadonlyArray<Placed>,
  project: IdText | null,
  holds: ((step: OpStep) => boolean) | undefined,
): {
  readonly standing: Placed | "before" | null;
  readonly dropped: Placed | undefined;
  /** Every drop that took the page, in the order: what a page made again leaves behind. */
  readonly drops: ReadonlyArray<Placed>;
  readonly outdone: ReadonlyArray<{ readonly make: Placed; readonly by: Placed | "before" }>;
} {
  const lives = placed.filter(({ op }) => op.op === "make" || op.op === "drop");
  // A drop an undo here names: what the project holds of the page is that undo's, not a make's.
  const undone = new Set(placed.flatMap(({ op }) => (op.op === "undo" ? [stepKey(op.of)] : [])));
  const first = lives[0];
  let standing: Placed | "before" | null =
    (project !== null && first?.op.op !== "make") || first?.op.op === "drop" ? "before" : null;
  let dropped: Placed | undefined;
  const drops: Array<Placed> = [];
  const outdone: Array<{ readonly make: Placed; readonly by: Placed | "before" }> = [];
  // A page taken back while somebody's later work stands in it stands (`heldOf`).
  // A saved drop with no make known after it, while the project holds the page: a make after it
  // was saved and is no longer known here (a log pruned with a hole, before suffixes were kept).
  const unknownMakeAfter = (drop: Placed) =>
    project !== null &&
    holds?.(drop.step) === true &&
    !undone.has(stepKey(drop.step)) &&
    !lives.some((one) => one.op.op === "make" && beforeIn(drop, one));
  for (const one of lives) {
    if (!one.live) continue;
    if (one.op.op === "drop") {
      if (unknownMakeAfter(one)) continue;
      if (standing !== null) {
        [standing, dropped] = [null, one];
        drops.push(one);
      }
    } else if (standing === null) standing = one;
    else outdone.push({ make: one, by: standing });
  }
  return { standing, dropped, drops, outdone };
}

/**
 * The undos whose things somebody's later work keeps (`heldBy`), each told to its maker once, by
 * that work: of a fold, or of every step known where a save already decided it (`designOps`).
 */
function heldUndos(
  file: string,
  placed: ReadonlyArray<Placed>,
  holds: ((step: OpStep) => boolean) | undefined,
): ReadonlyArray<LostOp> {
  const stepAt = (at: Stamp) =>
    placed.find(({ step }) => step.seat === at.seat && step.clock === at.clock)?.step;
  return placed.flatMap(({ heldBy, op, step }) => {
    if (heldBy === undefined) return [];
    const undone = op.op === "undo" ? stepAt(op.of) : undefined;
    const holder = stepAt(heldBy);
    const line =
      undone === undefined || holder === undefined ? undefined : lineChangedBy(undone, holder);
    return [
      {
        step,
        op,
        by: { seat: heldBy.seat, clock: heldBy.clock },
        kept: holds?.({ ...heldBy, file, ops: [] }) === true ? "saved" : "unsaved",
        ...(line === undefined ? {} : { line }),
      },
    ];
  });
}

/**
 * Which make a file's page is as its steps put together leave it (`lifeOf`): the step that made it,
 * `before` where it stood before every step known, null where it stands nowhere. The same while
 * the page is written over or a drop of it is taken back.
 */
export function pageMade(
  file: string,
  project: IdText | null,
  steps: ReadonlyArray<OpStep>,
  holds?: (step: OpStep) => boolean,
): Stamp | "before" | null {
  // Where no undo of any file names a make or drop of this one, each stands as made, and the steps
  // that hold them give them in the order without the whole fold.
  const life = (op: Op) => op.op === "make" || op.op === "drop";
  const made = steps.filter((step) => step.file === file && step.ops.some(life));
  const named = byStamp<true>();
  for (const step of steps) for (const op of step.ops) if (op.op === "undo") named.set(op.of, true);
  const { standing } = lifeOf(
    placedOf(file, made.some((step) => named.has(step)) ? steps : made),
    project,
    holds,
  );
  return standing === null || standing === "before" ? standing : standing.stamp;
}

export function fileNow(
  file: string,
  project: IdText | null,
  steps: ReadonlyArray<OpStep>,
  options: {
    /** Whether the project's saves hold a step: where given, the project is the base of a page
     * made again exactly where its saves hold that make and it stood in them. */
    readonly holds?: (step: OpStep) => boolean;
    /** The steps' ops in the order (`placedOf`), where the caller has them already. */
    readonly placed?: ReadonlyArray<Placed>;
  } = {},
): {
  readonly file: IdText | null;
  readonly lost: ReadonlyArray<LostOp>;
} {
  const placed = options.placed ?? placedOf(file, steps);
  // No step: the page is its text, byte for byte, whatever it holds.
  if (placed.length === 0) return { file: project, lost: [] };
  const life = (op: Op) => op.op === "make" || op.op === "drop";
  const lives = placed.filter((one) => life(one.op));
  const first = lives[0];
  const { standing, dropped, drops, outdone } = lifeOf(placed, project, options.holds);
  const lost: Array<LostOp> = outdone.map(({ make, by }) => ({
    step: make.step,
    op: make.op,
    ...(by === "before" ? {} : { by: { seat: by.stamp.seat, clock: by.stamp.clock } }),
  }));
  lost.push(...heldUndos(file, placed, options.holds));
  let base: IdText | null = null;
  let from: Placed | undefined;
  if (standing === "before")
    base =
      project ??
      (first?.op.op === "drop"
        ? {
            text: first.op.was,
            ids:
              first.op.ids === undefined
                ? madeIds(first.op.was, first.stamp)
                : new Map(first.op.ids.map((id, at) => [at, id] as const)),
          }
        : null);
  else if (standing !== null && standing.op.op === "make") {
    from = standing;
    // The project's page is this make's page where its saves hold the make and it stood in them
    // (read from their holds, never guessed from the page): its values are its saved steps', which
    // a fold reads only in part (`knownFor`). Else the make's own text, with every step on it.
    const holds = options.holds;
    const saved = (): Stamp | null => {
      if (holds === undefined) return null;
      const held = steps.filter(holds);
      // A make or drop stands unless an undo names its step: where no held undo names one, each
      // stands, and the steps that hold them give them in the order without the whole fold.
      const lives = once(held).filter((step) => step.file === file && step.ops.some(life));
      const named = byStamp<true>();
      for (const step of held)
        for (const op of step.ops) if (op.op === "undo") named.set(op.of, true);
      const kept = placedOf(file, lives.some((step) => named.has(step)) ? held : lives).filter(
        (one) => life(one.op),
      );
      // From where every fold of the file starts: before its first make or drop.
      let at: Placed | "before" | null =
        (project !== null && first?.op.op !== "make") || first?.op.op === "drop" ? "before" : null;
      for (const one of kept)
        if (one.live && one.op.op === "drop") at = null;
        else if (one.live && at === null) at = one;
      return at === null || at === "before" ? null : at.stamp;
    };
    // The first make too: where the saves' standing make is another (a later one that stood while
    // this was taken back, then redone), the project is that one's page.
    const savedMake = saved();
    const holdsIt =
      project !== null &&
      (savedMake === null ? standing === first : stepKey(savedMake) === stepKey(standing.stamp));
    // Unless it holds a thing that went with the page before (a save made before that page's drop
    // was heard): then it is no page of this make's, and the make's own text is (with every saved
    // step on a dropped page, `knownFor`).
    const went = holdsIt && drops.length > 0 ? wentWith(placed, drops, standing) : null;
    const held = new Set(project?.ids.values() ?? []);
    const stale =
      went !== null &&
      placed.some(
        (one) =>
          went.has(placeKey(one)) &&
          one.op.op === "insert" &&
          insertedIds(one.op).some((id) => held.has(id)),
      );
    base =
      holdsIt && !stale
        ? project
        : { text: standing.op.text, ids: madeIds(standing.op.text, standing.stamp) };
  } else if (dropped !== undefined) {
    const drop = dropped;
    for (const one of placed)
      if (one.live && !life(one.op) && one.op.op !== "undo" && beforeIn(drop, one))
        if (one.stamp.seat !== drop.stamp.seat)
          lost.push({
            step: one.step,
            op: one.op,
            by: { seat: drop.stamp.seat, clock: drop.stamp.clock },
          });
    return { file: null, lost };
  }
  const rest = placed.filter((one) => !life(one.op) && (from === undefined || beforeIn(from, one)));
  if (base === null) {
    // A page made and taken back: what others did on it is told with who took it back.
    const by = lives.findLast((one) => one.op.op === "make")?.undoneBy;
    for (const one of rest)
      if (one.live && one.op.op !== "undo" && by?.seat !== one.stamp.seat)
        lost.push({ step: one.step, op: one.op, ...(by === undefined ? {} : { by }) });
    return { file: null, lost };
  }
  const kind = designFileKind(file);
  if (kind === "screen" || kind === "part") {
    const folded = foldPage(
      file,
      base,
      steps,
      from === undefined || drops.length === 0 ? null : wentWith(placed, drops, from),
      placed,
      base === project ? options.holds : undefined,
    );
    return {
      file: { text: folded.text, ids: folded.ids },
      lost: [...lost, ...folded.lost],
    };
  }
  // A file written anew: the latest that stands, then what came after it. Every one taken back: what
  // stood before the first, as a value taken back goes to its first op's `from`, never the text a
  // save of it holds.
  const whole = rest.findLast((one) => one.live && one.op.op === "whole");
  const firstWrite = rest.find((one) => one.op.op === "whole");
  const written = whole ?? firstWrite;
  if (written !== undefined && written.op.op === "whole") {
    const text = whole === undefined ? written.op.from : written.op.to;
    if (text === null) return { file: null, lost };
    base = { text, ids: base.ids };
  }
  if (kind !== "theme" && kind !== "manifest") return { file: base, lost };
  // A theme or design.json written whole says, of each token or entry, what it changed (its `from`
  // against its `to`), and is folded key by key with everybody's token and entry ops: a key it did
  // not change stands as the latest of the others' steps on it has it, whatever their order; the
  // text's shape (order, comments, imports, fonts) is the latest whole's that stands.
  // Per key the latest that stands; one whose every op is taken back goes to what stood before.
  const keys = new Map<string, { first: Placed; last?: Placed; standing: Placed[] }>();
  // Whether a key has an op of its own (not only what a whole said): its entries are written anew.
  const said = new Set<string>();
  for (const one of rest) {
    for (const op of keysChanged(file, one.op)) {
      if (op.op !== "token" && op.op !== "entry") continue;
      if (one.op.op !== "whole") said.add(op.id);
      const placed = { ...one, op };
      const at = keys.get(op.id) ?? { first: placed, standing: [] };
      keys.set(op.id, one.live ? { ...at, last: placed, standing: [...at.standing, placed] } : at);
    }
  }
  let text = base.text;
  // design.json: its entries as the base holds them, each changed by the latest op that stands.
  let entries: Map<Id, unknown> | null = null;
  let anew = false;
  const away = new Map<Id, unknown>();
  for (const [id, { first: earliest, last, standing }] of keys) {
    const op = (last ?? earliest).op;
    if (op.op === "token") {
      const set = last === undefined ? op.from : op.to;
      // The text as it stands already says it: its own bytes stay.
      if ((tokensOf(text).get(id) ?? null) !== set) text = withKey(file, text, id, set);
    } else if (op.op === "entry") {
      entries ??= new Map(entriesOf(readJson(text.trim() === "" ? "{}" : text) ?? {}));
      const item = isItemOf(entries, id) || keys.has(`${id.slice(0, id.lastIndexOf("/"))}${ORDER}`);
      const value = last === undefined ? op.from : item ? fieldsOf(earliest.op, standing) : op.to;
      if (said.has(id) || !sameJson(entries.get(id) ?? null, value ?? null)) anew = true;
      if (value === null || value === undefined) {
        if (entries.has(id) || op.from !== null) away.set(id, entries.get(id) ?? op.from);
        entries.delete(id);
      } else entries.set(id, value);
    }
  }
  if (entries !== null && anew) text = `${JSON.stringify(jsonOfEntries(entries, away), null, 2)}\n`;
  return { file: { text, ids: base.ids }, lost };
}

/**
 * What an op of a theme or design.json changes, key by key, as token or entry ops: a token or entry
 * op itself; a whole write of the file each token or entry its `from` and `to` say differently (the
 * fold reads it so, `fileNow`, and so does the law for an agent's write). Nothing for another op
 * or another file.
 */
export function keysChanged(file: string, op: Op): ReadonlyArray<Op> {
  const kind = designFileKind(file);
  if (op.op === "token" || op.op === "entry") return [op];
  if (op.op !== "whole" || (kind !== "theme" && kind !== "manifest")) return [];
  if (kind === "theme") {
    const [was, now] = [tokensOf(op.from ?? ""), tokensOf(op.to ?? "")];
    return [...new Set([...was.keys(), ...now.keys()])].flatMap((id): ReadonlyArray<Op> => {
      const [from, to] = [was.get(id) ?? null, now.get(id) ?? null];
      return from === to ? [] : [{ op: "token", id, to, from }];
    });
  }
  const [a, b] = [readJson(op.from ?? "{}"), readJson(op.to ?? "{}")];
  if (a === null || b === null) return [];
  const [was, now] = [entriesOf(a), entriesOf(b)];
  return [...new Set([...was.keys(), ...now.keys()])].flatMap((id): ReadonlyArray<Op> => {
    const [from, to] = [was.get(id) ?? null, now.get(id) ?? null];
    return sameJson(from, to) ? [] : [{ op: "entry", id, to, from }];
  });
}

/** A theme's text with one token set to `value`, or design.json's with one entry (null: taken away). */
export function withKey(file: string, text: string, id: Id, value: unknown): string {
  if (designFileKind(file) === "theme") {
    const [name, theme = null] = id.slice(2).split("@") as [string, string?];
    return setToken(text, { name, theme, value: typeof value === "string" ? value : null });
  }
  const said = new Map(entriesOf(readJson(text.trim() === "" ? "{}" : text) ?? {}));
  const away = new Map<Id, unknown>();
  if (value === null || value === undefined) {
    if (said.has(id)) away.set(id, said.get(id));
    said.delete(id);
  } else said.set(id, value);
  return `${JSON.stringify(jsonOfEntries(said, away), null, 2)}\n`;
}

/** A token's value in a theme's text, or an entry's in design.json's; null: none. */
export function keyValueOf(file: string, text: string, id: Id): unknown {
  if (designFileKind(file) === "theme") return tokensOf(text).get(id) ?? null;
  return entriesOf(readJson(text.trim() === "" ? "{}" : text) ?? {}).get(id) ?? null;
}

/**
 * What went with a page before it was made again (SAVES-OPS §3): of the ops before the make, each
 * on a thing a drop took (in its `ids`, as its deleter had the page) or put into one, and what
 * such an op put in; the head's and the page's outer parts, which name no element, where they
 * came before the last drop. A drop without `ids` (a commit from outside) takes every op before
 * it. Whatever no drop had stays: a thing put into the body unheard, before or after the make.
 */
function wentWith(
  placed: ReadonlyArray<Placed>,
  drops: ReadonlyArray<Placed>,
  make: Placed,
): ReadonlySet<string> {
  const gone = new Set<Id>();
  let blind: Placed | undefined;
  for (const drop of drops)
    if (drop.op.op === "drop")
      if (drop.op.ids === undefined) blind = drop;
      else for (const id of drop.op.ids) gone.add(id);
  const last = drops.at(-1)!;
  const went = new Set<string>();
  for (const one of placed) {
    if (!beforeIn(one, make)) break;
    const { op } = one;
    if (op.op === "make" || op.op === "drop" || op.op === "undo") continue;
    const named = [
      "id" in op && typeof op.id === "string" ? op.id : null,
      "parent" in op && typeof op.parent === "string" ? op.parent : null,
    ].filter((id): id is Id => id !== null && id !== "body");
    const goes =
      (blind !== undefined && beforeIn(one, blind)) ||
      (named.length === 0 ? beforeIn(one, last) : named.some((id) => gone.has(id)));
    if (!goes) continue;
    went.add(placeKey(one));
    // What it put in or moved went with it: later ops on that go too.
    if (op.op === "insert")
      parentsIn(op.html, op).forEach((_, n) => gone.add(n === 0 ? op.id : nextOf(op.id, n)));
    else if (op.op === "move" || op.op === "restore") {
      gone.add(op.id);
      if (op.op === "restore") for (const id of op.ids) gone.add(id);
    }
  }
  return went;
}

const isLoose = (part: string) => part.startsWith("in:words:") || part.startsWith(PLACED);
/**
 * Loose words beside an element's boxes are named by where they stand: their holder and the
 * element right before them ("" first). Parts written before this were named by their text
 * (`in:words:<name>`): those are still read so, never written.
 */
const PLACED = "in:words@";
const placeName = (holder: Id, after: Id | null) => `${PLACED}${holder}/${after ?? ""}`;
/** The loose words beside what an element holds (`in:words` parts), in their order. */
const looseOf = (text: string, tree: ScreenTree, node: NodeId): ReadonlyArray<string> =>
  innerParts(text, tree).flatMap((one) =>
    one.parent === node && isLoose(one.part) ? [one.text] : [],
  );

/**
 * What came from outside (an agent's page written anew, somebody's git, a save whose ops were
 * never heard), as ops, diffed ONCE by likeness against the page with its ids (SAVES-OPS.md §5):
 * elements found again keep their ids and say what changed on them, class by class and attribute
 * by attribute; what is new is put in, taking the step's own ids; what is not found again is
 * deleted; one found under another parent, or out of its order among its siblings, is moved; a
 * line of words whose own words or order changed says its words (`runs`, its things by id); the
 * head says what changed of it.
 */
export const diffOps = (
  page: IdText,
  after: string,
  step: { readonly seat: string; readonly clock: number },
): ReadonlyArray<Op> => diffPage(page, after, step).ops;

/** The ids `diffOps` gives the elements of `after`, by their places in it: those its ops make or keep. */
export const diffIds = (
  page: IdText,
  after: string,
  step: { readonly seat: string; readonly clock: number },
): IdMap => {
  const { ids } = diffPage(page, after, step);
  return new Map(ordered(readScreen(after)).map((node, at) => [at, ids.get(node)!] as const));
};

/**
 * `diffOps`, with the ids it gives the page after. `anew`: elements of the page after (by its
 * reading) said whole as new, with all they hold: nothing in them is found again.
 */
function diffPage(
  page: IdText,
  after: string,
  step: { readonly seat: string; readonly clock: number },
  anew?: ReadonlySet<NodeId>,
): { readonly ops: ReadonlyArray<Op>; readonly ids: ReadonlyMap<NodeId, Id> } {
  const was = readScreen(page.text);
  const now = readScreen(after);
  const order = ordered(was);
  const idOf = (node: NodeId) => (node === was.body ? "body" : page.ids.get(order.indexOf(node))!);
  const inAnew = (node: NodeId): boolean => {
    for (let at: NodeId | null = node; at !== null; at = now.nodes.get(at)!.parent)
      if (anew?.has(at) === true) return true;
    return false;
  };
  const to = new Map(
    [...followNodes(was, now, order)].filter(([, b]) => anew === undefined || !inAnew(b)),
  );
  const from = new Map([...to].map(([a, b]) => [b, a] as const));
  from.set(now.body, was.body);
  const ops: Array<Op> = [];
  const nowIds = new Map<NodeId, Id>([[now.body, "body"]]);
  for (const [a, b] of to) nowIds.set(b, idOf(a));
  let made = 0;
  // The elements whose loose words beside what they held are their own words now: their `text`
  // ops say them.
  const crossed = new Set<Id>();
  // What changed on an element, class by class, attribute by attribute (the body's own too).
  const changedOn = (id: Id, a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>) => {
    const classes = (of: ReadonlyMap<string, string>) =>
      new Set((of.get("class") ?? "").split(/\s+/u).filter(Boolean));
    const [ca, cb] = [classes(a), classes(b)];
    for (const name of cb)
      if (!ca.has(name)) ops.push({ op: "class", id, name, to: true, from: false });
    for (const name of ca)
      if (!cb.has(name)) ops.push({ op: "class", id, name, to: false, from: true });
    for (const name of new Set([...a.keys(), ...b.keys()])) {
      if (name === "class") continue;
      if (name === "style") {
        // One op per property: two people's left and top on one element both stand.
        const [was, now] = [
          readDeclarations(a.get(name) ?? ""),
          readDeclarations(b.get(name) ?? ""),
        ];
        for (const prop of new Set([...was.keys(), ...now.keys()])) {
          const [x, y] = [was.get(prop) ?? null, now.get(prop) ?? null];
          if (x !== y) ops.push({ op: "attr", id, name: `style:${prop}`, to: y, from: x });
        }
        continue;
      }
      const [x, y] = [a.get(name) ?? null, b.get(name) ?? null];
      if (x !== y) ops.push({ op: "attr", id, name, to: y, from: x });
    }
  };
  changedOn("body", was.nodes.get(was.body)!.attributes, now.nodes.get(now.body)!.attributes);
  // What stands outside the body, part by part: the html element's tag, the head's elements.
  {
    const [a, b] = [outerTexts(page.text), outerTexts(after)];
    // A part put in says the part right before it on its side of the root (null: first).
    const order = outerParts(after).parts.map(({ part }) => part);
    const priorOf = (part: string) => {
      const side = part.startsWith("after:");
      const at = order.indexOf(part);
      const prior = order
        .slice(0, at)
        .findLast(
          (one) => one.startsWith("after:") === side && one !== "html" && one !== "doctype",
        );
      return prior ?? null;
    };
    // A part named by its text and changed is the same part changed, not one out and one in:
    // those of one kind no longer found as they were pair up in their order.
    const nameless = (part: string) => /:[0-9a-f]{8}(?:#\d+)?$/u.test(part);
    const kindOf = (part: string) => part.replace(/:[0-9a-f]{8}(?:#\d+)?$/u, "");
    const gone = [...a.keys()].filter((part) => nameless(part) && !b.has(part));
    const come = [...b.keys()].filter((part) => nameless(part) && !a.has(part));
    const paired = new Map<string, string>();
    for (const part of gone) {
      const other = come.find(
        (one) => kindOf(one) === kindOf(part) && ![...paired.values()].includes(one),
      );
      if (other !== undefined) paired.set(part, other);
    }
    const taken = new Set(paired.values());
    // A part on both pages whose neighbour before it, among those on both, is another is moved:
    // said with the part now before it, its text the same or changed.
    const toB = (part: string) => paired.get(part) ?? part;
    const kept = [...a.keys()].filter((part) => b.has(toB(part)));
    const beforeIn = (text: string, names: ReadonlySet<string>, part: string) => {
      const list = outerParts(text).parts.map((one) => one.part);
      const side = part.startsWith("after:");
      return (
        list
          .slice(0, list.indexOf(part))
          .findLast((one) => names.has(one) && one.startsWith("after:") === side) ?? null
      );
    };
    const [keptA, keptB] = [new Set(kept), new Set(kept.map(toB))];
    const moved = new Set(
      kept.filter((part) => {
        const was = beforeIn(page.text, keptA, part);
        return (was === null ? null : toB(was)) !== beforeIn(after, keptB, toB(part));
      }),
    );
    const place = (part: string) => (moved.has(part) ? { after: priorOf(toB(part)) } : {});
    for (const [part, now] of paired)
      ops.push({ op: "outer", part, to: b.get(now)!, from: a.get(part)!, ...place(part) });
    for (const part of new Set([...a.keys(), ...b.keys()])) {
      if (paired.has(part) || taken.has(part)) continue;
      const [from, to] = [a.get(part) ?? null, b.get(part) ?? null];
      if (from === to && moved.has(part)) ops.push({ op: "outer", part, to, from, ...place(part) });
      if (from === to) continue;
      ops.push({
        op: "outer",
        part,
        to,
        from,
        ...(from === null && to !== null ? { after: priorOf(part) } : {}),
      });
    }
  }
  // The page's end, where a later text of it writes end tags the page lacks (an agent's script
  // wrote it in two bursts, cut before them): it has reached its end (`endPage`). Never taken
  // away, so a page that leaves them out stays as it was written.
  {
    const [had, has] = [readPage(page.text), readPage(after)];
    const lacks = (read: Read) => [read.root.close === "", !HTML_END.test(read.after)] as const;
    const [[body, html], [bodyNow, htmlNow]] = [lacks(had), lacks(has)];
    if ((body && !bodyNow) || (html && !htmlNow))
      ops.push({
        op: "outer",
        part: PAGE_END,
        to: `${has.root.close}${has.after}`.trim(),
        from: null,
      });
  }
  // The page's title and size, as the canvas's `head` edit says them.
  const fields = (["title", "width", "height"] as const).filter(
    (field) => was.head[field] !== now.head[field],
  );
  if (fields.length > 0)
    ops.push({
      op: "head",
      to: Object.fromEntries(fields.map((field) => [field, now.head[field]])),
      from: Object.fromEntries(fields.map((field) => [field, was.head[field]])),
    });
  // A line of words whose own words, or the order of the things in it found on both sides,
  // changed: its words are said whole, its things by id, so they also stand where it put them.
  const spoken = (runs: ReadonlyArray<WordRun>, name: (node: NodeId) => Id | undefined) =>
    runs.map((run) =>
      typeof run === "string" || "break" in run ? run : { ...run, node: name(run.node) ?? "" },
    );
  const shallow = (runs: ReadonlyArray<WordRun>, both: (id: Id) => boolean, kept: boolean) => {
    const out: Array<string> = [];
    for (const run of runs) {
      const said =
        typeof run === "string"
          ? run
          : "break" in run
            ? "<br>"
            : both(run.node)
              ? `<${run.node}>`
              : "";
      if (said === "") continue;
      const last = out.length - 1;
      if (!said.startsWith("<") && last >= 0 && !out[last]!.startsWith("<")) out[last] += said;
      else out.push(said);
    }
    return out.map((one) =>
      one.startsWith("<") || kept ? one : one.replace(/[ \t]+/gu, " ").trim(),
    );
  };
  const named = (runs: ReadonlyArray<WordRun>, name: (node: NodeId) => Id | undefined) =>
    runs.map((run): WordRun =>
      typeof run === "string" || "break" in run
        ? run
        : { ...run, node: name(run.node) ?? "", runs: named(run.runs, name) },
    );
  const lines = new Set<NodeId>();
  /** Each line's words by its op's place: an element they hold that this write puts in has no id
   * yet; named by the id its insert gives it once given (below). */
  const wordsAt = new Map<number, NodeId>();
  for (const [old, node] of to) {
    const [a, b] = [was.nodes.get(old)!, now.nodes.get(node)!];
    if (a.children.length === 0 && b.children.length === 0) continue;
    if (!writesWords(now, node) || !writesWords(was, old)) continue;
    const [ra, rb] = [
      spoken(runsOf(page.text, was, old), (one) => (one === was.body ? "body" : idOf(one))),
      spoken(runsOf(after, now, node), (one) => nowIds.get(one)),
    ];
    const aIds = new Set(
      ra.flatMap((run) => (typeof run === "object" && "node" in run ? [run.node] : [])),
    );
    const bIds = new Set(
      rb.flatMap((run) => (typeof run === "object" && "node" in run ? [run.node] : [])),
    );
    const both = (id: Id) => aIds.has(id) && bIds.has(id);
    const kept = blanksKeptOn(now, node);
    if (JSON.stringify(shallow(ra, both, kept)) === JSON.stringify(shallow(rb, both, kept)))
      continue;
    lines.add(node);
    wordsAt.set(ops.length, node);
    ops.push({
      op: "runs",
      id: idOf(old),
      to: named(runsOf(after, now, node), (one) => nowIds.get(one)),
      from: named(runsOf(page.text, was, old), idOf),
    });
  }
  // Among siblings that stay in one parent, those out of their order move: all but the longest
  // run that kept its order (a line of words says its own order).
  const reordered = new Set<NodeId>();
  for (const parent of [now.body, ...ordered(now)]) {
    if (lines.has(parent)) continue;
    const old = from.get(parent);
    if (old === undefined) continue;
    const oldKids = was.nodes.get(old)!.children;
    const stayed = now.nodes
      .get(parent)!
      .children.filter((kid) => from.get(kid) !== undefined && oldKids.includes(from.get(kid)!));
    const at = stayed.map((kid) => oldKids.indexOf(from.get(kid)!));
    // The longest increasing run of their old places stands; the rest is moved.
    const tails: Array<number> = [];
    const back: Array<number> = [];
    at.forEach((x, n) => {
      let lo = 0;
      let hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (at[tails[mid]!]! < x) lo = mid + 1;
        else hi = mid;
      }
      back[n] = lo > 0 ? tails[lo - 1]! : -1;
      tails[lo] = n;
    });
    const kept = new Set<number>();
    for (let n = tails.at(-1) ?? -1; n >= 0; n = back[n]!) kept.add(n);
    stayed.forEach((kid, n) => {
      if (!kept.has(n)) reordered.add(kid);
    });
  }

  // Deleted: the outermost of what is not found again, without what it held that was found again
  // (that moves out by its own op); after the puts and moves, so what leaves it is out first.
  const deletes: Array<Op> = [];
  for (const node of order) {
    if (to.has(node)) continue;
    const parent = was.nodes.get(node)!.parent;
    if (parent !== null && parent !== was.body && !to.has(parent)) continue;
    const siblings = was.nodes.get(parent ?? was.body)!.children;
    const before = siblings[siblings.indexOf(node) - 1];
    const { text: piece, inside } = pieceWithout(page.text, was, node, (one) => to.has(one));
    deletes.push({
      op: "delete",
      id: idOf(node),
      was: piece,
      ids: inside.map(idOf),
      parent: parent === null ? "body" : idOf(parent),
      after: before === undefined ? null : idOf(before),
      ...(amongWordsOf(page.text, was, node) === undefined
        ? {}
        : { among: amongWordsOf(page.text, was, node)! }),
    });
  }
  // An element's own words, also where they took the place of what it held (deleted by their own
  // ops). Words that cross between its own and loose parts beside what it holds are said once, by
  // the shape they have after: loose words that are its own now by its `text` op alone; its own
  // words that now stand beside a new child are taken out by it and put in as loose parts.
  const ownWords = (id: Id, old: NodeId, node: NodeId) => {
    const [a, b] = [was.nodes.get(old)!, now.nodes.get(node)!];
    const loose = looseOf(page.text, was, old);
    if (!lines.has(node) && b.children.length === 0 && b.text !== null) {
      if (loose.length > 0) {
        ops.push({ op: "text", id, to: b.text, from: loose.join(" ") });
        crossed.add(id);
      } else if (a.text !== b.text) ops.push({ op: "text", id, to: b.text, from: a.text ?? "" });
    } else if (
      !lines.has(node) &&
      a.children.length === 0 &&
      (a.text ?? "") !== "" &&
      b.children.length > 0 &&
      !writesWords(now, node)
    )
      ops.push({ op: "text", id, to: "", from: a.text ?? "" });
  };
  // Put in and moved, in document order, so each one's neighbour stands first.
  for (const node of ordered(now)) {
    const parent = now.nodes.get(node)!.parent ?? now.body;
    const siblings = now.nodes.get(parent)!.children;
    const prior = siblings[siblings.indexOf(node) - 1];
    const among = amongWordsOf(after, now, node);
    const place = {
      parent: nowIds.get(parent) ?? "body",
      after: prior === undefined ? null : (nowIds.get(prior) ?? null),
      ...(among === undefined ? {} : { among }),
    };
    const old = from.get(node);
    if (old === undefined) {
      // Put in already with the new element it stands in.
      if (nowIds.has(node) || !nowIds.has(parent)) continue;
      // A line break in a line that says its words is one of them.
      if (lines.has(parent) && now.nodes.get(node)!.tag === "br") continue;
      // What it holds that was found again stays out of it: moved in by its own op, its id kept.
      const { text: html, inside: fresh } = pieceWithout(after, now, node, (one) => from.has(one));
      fresh.forEach((one, n) =>
        nowIds.set(one, `s:${step.seat}:${String(step.clock)}:${String(made + n)}`),
      );
      const id = nowIds.get(node)!;
      made += fresh.length;
      ops.push({ op: "insert", id, html: asBlock(html), ...place });
      continue;
    }
    const id = idOf(old);
    const oldParent = was.nodes.get(old)!.parent ?? was.body;
    if (from.get(parent) !== oldParent || reordered.has(node)) {
      const oldSiblings = was.nodes.get(oldParent)!.children;
      const oldPrior = oldSiblings[oldSiblings.indexOf(old) - 1];
      ops.push({
        op: "move",
        id,
        ...place,
        from: {
          parent: idOf(oldParent),
          after: oldPrior === undefined ? null : idOf(oldPrior),
          ...(amongWordsOf(page.text, was, old) === undefined
            ? {}
            : { among: amongWordsOf(page.text, was, old)! }),
        },
      });
    }
    // What changed on it, class by class, attribute by attribute, and its own words.
    changedOn(id, was.nodes.get(old)!.attributes, now.nodes.get(node)!.attributes);
    ownWords(id, old, node);
  }
  // A line's words name what this write put in among them by the id its insert gave it: laid as
  // written, never as words without it and a piece placed beside them.
  for (const [at, node] of wordsAt) {
    const op = ops[at]!;
    if (op.op === "runs")
      ops[at] = { ...op, to: named(runsOf(after, now, node), (one) => nowIds.get(one)) };
  }
  // The body's own words too: an ungroup of its last box leaves it words alone, a group of what
  // stands beside them takes them away.
  ownWords("body", was.body, now.body);
  // (After the puts, so a new neighbour has its id.)
  // Styles, scripts and comments among what the page draws: by name, each with its holder and
  // the element before it; one of the same kind changed in its holder is the same one changed.
  {
    const name = (node: NodeId | null, ids: (node: NodeId) => Id | undefined) =>
      node === null ? null : (ids(node) ?? null);
    const a = innerParts(page.text, was).map((one) => ({
      ...one,
      holder: one.parent === was.body ? "body" : idOf(one.parent),
      prior: name(one.after, (node) => (node === was.body ? "body" : idOf(node))),
    }));
    const b = innerParts(after, now).map((one) => ({
      ...one,
      holder: nowIds.get(one.parent) ?? "body",
      prior: name(one.after, (node) => nowIds.get(node)),
    }));
    const kindOf = (part: string) => part.slice(0, part.lastIndexOf(":"));
    const left = [...b];
    // What goes is said first: two parts that come to stand side by side as one (a thing between
    // them moved away) are the one changed and the other taken away, and the taking away must find
    // the words where they stood, never inside the change.
    const away: Array<Op> = [];
    const said: Array<Op> = [];
    // Loose words are named by where they stand (`placeName`): found again at the same place first.
    const nameOf = (one: (typeof a)[number]) =>
      isLoose(one.part) ? placeName(one.holder, one.prior) : one.part;
    for (const one of a) {
      const same =
        (isLoose(one.part)
          ? left.find(
              (other) =>
                isLoose(other.part) && other.holder === one.holder && other.prior === one.prior,
            )
          : undefined) ??
        left.find((other) => other.part === one.part && other.holder === one.holder) ??
        left.find(
          (other) =>
            kindOf(other.part) === kindOf(one.part) &&
            other.holder === one.holder &&
            !a.some((x) => x.part === other.part && x.holder === other.holder),
        );
      if (same !== undefined) left.splice(left.indexOf(same), 1);
      if (same !== undefined && same.text === one.text && same.prior === one.prior) continue;
      // Loose words that became the holder's own words: its `text` op says them.
      if (same === undefined && crossed.has(one.holder) && isLoose(one.part)) continue;
      const at = same ?? one;
      (same === undefined ? away : said).push({
        op: "outer",
        part: nameOf(one),
        to: same?.text ?? null,
        from: one.text,
        parent: at.holder,
        after: at.prior,
        ...(at.among === undefined ? {} : { among: at.among }),
      });
    }
    const made = `s:${step.seat}:${String(step.clock)}:`;
    for (const one of left) {
      // An element this step puts in holds its words in its own html.
      if (isLoose(one.part) && one.holder.startsWith(made)) continue;
      // Words gone from one holder and come to another (an ungroup) are the same words moved.
      const moved = isLoose(one.part)
        ? away.find(
            (gone) =>
              gone.op === "outer" &&
              gone.from === one.text &&
              gone.parent !== one.holder &&
              !said.some((put) => put.op === "outer" && put.part === gone.part),
          )
        : undefined;
      said.push({
        op: "outer",
        part:
          moved?.op === "outer"
            ? moved.part
            : isLoose(one.part)
              ? placeName(one.holder, one.prior)
              : one.part,
        to: one.text,
        from: null,
        parent: one.holder,
        after: one.prior,
        ...(one.among === undefined ? {} : { among: one.among }),
      });
    }
    ops.push(...away, ...said);
  }
  return { ops: [...ops, ...deletes], ids: nowIds };
}

/**
 * An element's text without what it holds that `found` names (the outermost of them, with their
 * lines where they stand on their own), and the elements left in it, in document order.
 */
function pieceWithout(
  text: string,
  tree: ScreenTree,
  node: NodeId,
  found: (one: NodeId) => boolean,
): { readonly text: string; readonly inside: ReadonlyArray<NodeId> } {
  const [x, y] = tree.nodes.get(node)!.range;
  const within = (one: NodeId, [u, v]: TextRange) => {
    const [a, b] = tree.nodes.get(one)!.range;
    return a >= u && b <= v;
  };
  const inner = ordered(tree).filter((one) => one !== node && within(one, [x, y]));
  const out = inner.filter(
    (one) =>
      found(one) &&
      !inner.some(
        (other) => other !== one && found(other) && within(one, tree.nodes.get(other)!.range),
      ),
  );
  const inside = [
    node,
    ...inner.filter((one) => !out.some((top) => within(one, tree.nodes.get(top)!.range))),
  ];
  let piece = "";
  let cursor = x;
  for (const top of out) {
    let [u, v] = tree.nodes.get(top)!.range;
    // On lines of its own, its lines go with it.
    const start = text.lastIndexOf("\n", u - 1) + 1;
    const end = text.indexOf("\n", v);
    if (/^[ \t]*$/u.test(text.slice(start, u)) && end >= 0 && /^[ \t]*$/u.test(text.slice(v, end)))
      [u, v] = [start, end + 1];
    piece += text.slice(cursor, Math.max(cursor, u));
    cursor = Math.max(cursor, v);
  }
  return { text: piece + text.slice(cursor, y), inside };
}

/** A theme's tokens by their id, `t:--name` for the base value and `t:--name@dark` for a theme's. */
const tokensOf = (text: string): ReadonlyMap<Id, string> => {
  const found = new Map<Id, string>();
  for (const token of readTokens(text).tokens) {
    if (token.value !== "") found.set(`t:${token.name}`, token.value);
    for (const [theme, value] of Object.entries(token.themes))
      found.set(`t:${token.name}@${theme}`, value);
  }
  return found;
};

/** Two JSON values alike, whatever order their keys stand in. */
const sameJson = (a: unknown, b: unknown): boolean => {
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((one, at) => sameJson(one, b[at]))
    );
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => key in b && sameJson(a[key], b[key]))
    );
  }
  return a === b;
};

const readJson = (text: string): Record<string, unknown> | null => {
  try {
    const json: unknown = JSON.parse(text.trim() === "" ? "{}" : text);
    return isObject(json) ? json : null;
  } catch {
    return null;
  }
};
const pathPart = (key: string) =>
  key.replaceAll("~", "~0").replaceAll("/", "~1").replaceAll("#", "~2");
/**
 * `design.json`'s entries by their path: a key; an object's keys one deeper (`/places/home.html`);
 * a list whose items all have their own key, each item by it (`/notes/<id>`).
 */
const entriesOf = (json: Record<string, unknown>): ReadonlyMap<Id, unknown> =>
  new Map(
    Object.entries(json).flatMap(([key, value]): ReadonlyArray<readonly [Id, unknown]> => {
      if (isObject(value))
        return Object.entries(value).map(([inner, one]) => [
          `/${pathPart(key)}/${pathPart(inner)}`,
          one,
        ]);
      if (isList(value)) return listEntries(`/${pathPart(key)}`, value);
      return [[`/${pathPart(key)}`, value]];
    }),
  );

/**
 * A write said as ops. `unsaid`: what of it its ops do not say (folded onto the page before, they
 * do not give the page after); the ops say what they can, and the caller tells it aloud.
 */
export type FileOps = ReadonlyArray<Op> & { readonly unsaid?: string };

/** A blank of what keeps them (`keepsBlanks`) as a mark of its own, which no `\s` reads. */
const BLANK_MARKS: Readonly<Record<string, string>> = {
  " ": "\ue000",
  "\t": "\ue001",
  "\n": "\ue002",
  "\r": "\ue003",
  "\f": "\ue004",
};
const TAG = /<(\/?)([a-z][\w:-]*)\b([^>]*)>/giu;
const ATTRIBUTE_OF = (name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "iu");
/**
 * A page's text with the blanks of the words that keep them (`keepsBlanks`, and what stands inside
 * one) as marks of their own, so reading blanks as one leaves them as they are written.
 */
const blanksMarked = (text: string): string => {
  if (!/<(?:pre|textarea)\b|whitespace-|white-space/iu.test(text)) return text;
  let out = "";
  let at = 0;
  const open: Array<{ readonly tag: string; readonly kept: boolean }> = [];
  for (const found of text.matchAll(TAG)) {
    const between = text.slice(at, found.index);
    out +=
      open.at(-1)?.kept === true
        ? between.replace(/[ \t\n\r\f]/gu, (blank) => BLANK_MARKS[blank]!)
        : between;
    out += found[0];
    at = found.index + found[0].length;
    const [, close, name, rest = ""] = found;
    const tag = name!.toLowerCase();
    if (close === "/") {
      const last = open.findLastIndex((one) => one.tag === tag);
      if (last >= 0) open.length = last;
      continue;
    }
    if (VOID_ELEMENTS.has(tag) || rest.endsWith("/")) continue;
    const valueOf = (attribute: string) => {
      const value = ATTRIBUTE_OF(attribute).exec(rest);
      return value === null ? null : (value[1] ?? value[2] ?? value[3] ?? "");
    };
    const attributes = new Map<string, string>();
    for (const attribute of ["class", "style"]) {
      const value = valueOf(attribute);
      if (value !== null) attributes.set(attribute, value);
    }
    open.push({ tag, kept: open.at(-1)?.kept === true || keepsBlanks(tag, attributes) });
  }
  return out + text.slice(at);
};

/**
 * A page as a reader and the inspector take it: blanks as one (but where they are the words' own,
 * `keepsBlanks`), none beside a block's tags (that is
 * the page's layout), classes in any order.
 */
export const meaningOf = (text: string) =>
  blanksMarked(text)
    // A character as an entity is that character (`&nbsp;`, `&rsquo;`, `&#8217;`); those that
    // would make markup stay as written.
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+\d*);/giu, (whole, name: string) => {
      const code = name.startsWith("#")
        ? Number.parseInt(
            name.slice(name[1] === "x" || name[1] === "X" ? 2 : 1),
            name[1] === "x" || name[1] === "X" ? 16 : 10,
          )
        : NAMED_SIGNS[name];
      return code === undefined || Number.isNaN(code) || MARKUP_SIGNS.has(code)
        ? whole
        : String.fromCodePoint(code);
    })
    // Inside a tag: a value in single quotes or none is the same value in double quotes; a style's
    // declarations in any order and spacing are the same style.
    .replace(/<[a-z][^>]*>/giu, (tag) =>
      tag
        .replace(/(\s[^\s=>/"']+)='([^']*)'/gu, '$1="$2"')
        .replace(/(\s[^\s=>/"']+)=([^\s"'=<>`]+?)(?=\s|\/?>)/gu, '$1="$2"')
        .replace(/ style="([^"]*)"/gu, (_, list: string) => {
          const sorted = list
            .split(";")
            .map((one) =>
              one
                .trim()
                .replace(/\s*:\s*/u, ":")
                .replace(/\s+/gu, " "),
            )
            .filter(Boolean)
            .toSorted()
            .join(";");
          return sorted === "" ? "" : ` style="${sorted}"`;
        }),
    )
    // Inside an svg, outside its words, the space between tags is nothing.
    .replace(/<svg\b[\s\S]*?<\/svg>/giu, (svg) =>
      svg
        .split(/(<text\b[\s\S]*?<\/text>)/iu)
        .map((part, at) => (at % 2 === 1 ? part : part.replace(/>\s+</gu, "><")))
        .join(""),
    )
    // An element closed with a slash (`<br />`, an svg `<path … />`, as generators write them) is
    // the same element: a void one has no end, another an empty one.
    .replace(VOID_CLOSED, "<$1$2>")
    .replace(/<([a-z][\w:-]*)\b([^>]*?)\s*\/>/giu, "<$1$2></$1>")
    .replace(/ class="([^"]*)"/gu, (_, list: string) => {
      const sorted = list.split(/\s+/u).filter(Boolean).toSorted().join(" ");
      return sorted === "" ? "" : ` class="${sorted}"`;
    })
    // A tag's attributes in any order mean the same (a new one is written last).
    .replace(
      /<([a-z][\w-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)+)(\s*\/?)>/giu,
      (_, tag: string, list: string, end: string) => {
        const sorted = (list.match(/[^\s=>/]+(?:="[^"]*")?/gu) ?? []).toSorted().join(" ");
        return `<${tag} ${sorted}${end}>`;
      },
    )
    .replace(/\s+/gu, " ")
    .replace(BLOCK_TAG, "$1")
    .trim();
/** Named entities writers use for signs, by code point; the markup's own stay as written. */
const NAMED_SIGNS: Readonly<Record<string, number>> = {
  nbsp: 0xa0,
  rsquo: 0x2019,
  lsquo: 0x2018,
  rdquo: 0x201d,
  ldquo: 0x201c,
  ndash: 0x2013,
  mdash: 0x2014,
  hellip: 0x2026,
  middot: 0xb7,
  times: 0xd7,
  copy: 0xa9,
  reg: 0xae,
  euro: 0x20ac,
  deg: 0xb0,
  thinsp: 0x2009,
};
const MARKUP_SIGNS = new Set([0x22, 0x26, 0x27, 0x3c, 0x3e]);
/** Rounds of saying a write's misses anew by their own elements before the body is said anew. */
const ROUNDS_ANEW = 2;
const VOID_CLOSED =
  /<(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b([^>]*?)\s*\/>/giu;
const BLOCK_TAG =
  /\s?(<\/?(?:html|head|body|title|meta|link|div|p|h[1-6]|section|header|footer|nav|main|article|aside|ul|ol|li|table|tr|td|th|form|template)\b[^>]*>)\s?/giu;

/**
 * A write of a page as ops that, folded on the page before, give the page after (SAVES-OPS.md §2).
 * Where likeness's ops do not, what they miss is said the plainest way that does: the smallest
 * element around each miss deleted and put in whole, each by itself, everything else keeping its
 * ids; where that still does not, the one around it, up to the body. A write is never taken with a
 * word of it lost or doubled.
 */
function pageOps(
  file: string,
  before: IdText,
  after: string,
  stamp: { readonly seat: string; readonly clock: number },
): FileOps {
  const meant = meaningOf(after);
  const first = diffPage(before, after, stamp);
  const put = applyOps(file, before.text, before.ids, first.ops, stamp);
  if (meaningOf(put.text) === meant) return first.ops;
  const now = readScreen(after);
  const meaningAt = (text: string, tree: ScreenTree, node: NodeId) => {
    const [x, y] = tree.nodes.get(node)!.range;
    return meaningOf(text.slice(x, y));
  };
  /**
   * What ops that gave `put` (the page after's elements by `ids`) make otherwise than written, or
   * do not make; and around what they make that was not written, the nearest element written.
   */
  const missedBy = (put: IdText, ids: ReadonlyMap<NodeId, Id>): Array<NodeId> => {
    const read = readScreen(put.text);
    const putIds = new Map(ordered(read).map((node, at) => [node, put.ids.get(at)!] as const));
    const putOf = new Map([...putIds].map(([node, id]) => [id, node] as const));
    const writtenOf = new Map([...ids].map(([node, id]) => [id, node] as const));
    const missed = ordered(now).filter((node) => {
      const there = putOf.get(ids.get(node) ?? "");
      return (
        there === undefined || meaningAt(put.text, read, there) !== meaningAt(after, now, node)
      );
    });
    for (const [node, id] of putIds) {
      if (writtenOf.has(id)) continue;
      let up = read.nodes.get(node)!.parent;
      while (up !== null && up !== read.body && !writtenOf.has(putIds.get(up)!))
        up = read.nodes.get(up)!.parent;
      missed.push(up === null || up === read.body ? now.body : writtenOf.get(putIds.get(up)!)!);
    }
    return missed;
  };
  const missed = missedBy(put, first.ids);
  // Each missed thing's own smallest element is said anew by itself (one per chain from the body,
  // the innermost; an element around one missed is missed by it); only one that still does not
  // come right goes one up. A spelling nobody thought of costs one small element, never the page.
  const chainOf = (node: NodeId) => {
    const out: Array<NodeId> = [];
    for (
      let at: NodeId | null = node;
      at !== null && at !== now.body;
      at = now.nodes.get(at)!.parent
    )
      out.unshift(at);
    return out;
  };
  const innermost = (nodes: ReadonlyArray<NodeId>) => {
    const chains = nodes.map(chainOf);
    return new Set(
      chains
        .filter(
          (one, n, all) =>
            !all.some(
              (other, m) =>
                m !== n && other.length > one.length && other.includes(one.at(-1) ?? now.body),
            ),
        )
        .map((one) => one.at(-1) ?? now.body),
    );
  };
  const within = (node: NodeId, around: NodeId) => {
    for (let at: NodeId | null = node; at !== null; at = now.nodes.get(at)!.parent)
      if (at === around) return true;
    return false;
  };
  // What is said anew only grows, so the rounds end: each round a miss outside it is added by
  // itself, or an element said anew with a miss still inside it goes one up (where nothing is
  // missed yet the page differs, all of them do); kept as the outermost elements, never one inside
  // another; at the body it ends. After ROUNDS_ANEW rounds the body at once: one page said anew
  // costs less than a take of seconds.
  const outermost = (nodes: Iterable<NodeId>) => {
    const all = [...new Set(nodes)];
    return new Set(all.filter((one) => !all.some((other) => other !== one && within(one, other))));
  };
  let anew = innermost(missed);
  if (anew.size === 0) anew = new Set([now.body]);
  for (let round = 0; ; round++) {
    const tried = diffPage(before, after, stamp, anew);
    const put = applyOps(file, before.text, before.ids, tried.ops, stamp);
    if (meaningOf(put.text) === meant) return tried.ops;
    if (anew.has(now.body)) break;
    if (round >= ROUNDS_ANEW) {
      anew = new Set([now.body]);
      continue;
    }
    const still = missedBy(put, tried.ids);
    const outside = still.filter((node) => ![...anew].some((one) => within(node, one)));
    const around = [...anew].filter((one) => still.some((node) => within(node, one)));
    const climbs = new Set(around.length > 0 || outside.length > 0 ? around : anew);
    anew = outermost([
      ...[...anew].map((one) => (climbs.has(one) ? (now.nodes.get(one)!.parent ?? now.body) : one)),
      ...innermost(outside),
    ]);
  }
  return Object.assign([...first.ops], {
    unsaid: `its ops on the page before do not give the page after (${file})`,
  });
}

/**
 * What a write of `file` did, as ops (SAVES-OPS.md §5): `before` the text it was made on with its
 * ids (null: no such file), `after` what it left (null: it took the file away). A page by likeness
 * (`diffOps`), new elements taking the step's ids; the theme by its tokens and `design.json` by its
 * entries, or whole where those alone would not write what was written; any other file whole.
 */
/**
 * design.json as a write means it: a reply it adds to a note that names no id of its own (an
 * agent writes design.json by hand and knows no stamp, a person's canvas writes none either) is
 * named by the write's stamp, `s:<seat>:<clock>:<n>`, so two replies of one millisecond are two.
 * A reply the file held already keeps what named it.
 */
function repliesNamed(
  was: Record<string, unknown>,
  now: Record<string, unknown>,
  stamp: { readonly seat: string; readonly clock: number },
): Record<string, unknown> {
  if (!Array.isArray(now.notes)) return now;
  const held = new Set(
    (Array.isArray(was.notes) ? was.notes : []).flatMap((note) =>
      isObject(note) && Array.isArray(note.replies)
        ? note.replies.map((reply) => `${String(note.id)}\u0000${JSON.stringify(reply)}`)
        : [],
    ),
  );
  let n = 0;
  let named = false;
  const notes = now.notes.map((note) => {
    if (!isObject(note) || !Array.isArray(note.replies)) return note;
    const replies = note.replies.map((reply) => {
      if (!isObject(reply) || typeof reply.id === "string") return reply;
      if (held.has(`${String(note.id)}\u0000${JSON.stringify(reply)}`)) return reply;
      named = true;
      return { id: `s:${stamp.seat}:${String(stamp.clock)}:${String(n++)}`, ...reply };
    });
    return { ...note, replies };
  });
  return named ? { ...now, notes } : now;
}

export function fileOps(
  file: string,
  before: IdText | null,
  after: string | null,
  stamp: { readonly seat: string; readonly clock: number },
): FileOps {
  if (before === null) return after === null ? [] : [{ op: "make", file, text: after }];
  if (after === null)
    return [{ op: "drop", file, was: before.text, ids: [...before.ids.values()] }];
  if (before.text === after) return [];
  const kind = designFileKind(file);
  if (kind === "screen" || kind === "part") return pageOps(file, before, after, stamp);
  const whole: ReadonlyArray<Op> = [{ op: "whole", file, to: after, from: before.text }];
  let ops: ReadonlyArray<Op> = whole;
  /** design.json as the write means it, its new replies named (`repliesNamed`). */
  let wanted: Record<string, unknown> | null = null;
  if (kind === "theme") {
    const [was, now] = [tokensOf(before.text), tokensOf(after)];
    ops = [...new Set([...was.keys(), ...now.keys()])].flatMap((id): ReadonlyArray<Op> => {
      const [from, to] = [was.get(id) ?? null, now.get(id) ?? null];
      return from === to ? [] : [{ op: "token", id, to, from }];
    });
  } else if (kind === "manifest") {
    const [a, written] = [readJson(before.text), readJson(after)];
    // Not JSON (yet): its writer is not done.
    if (a === null || written === null) return [];
    const b = repliesNamed(a, written, stamp);
    wanted = b;
    const [was, now] = [entriesOf(a), entriesOf(b)];
    ops = [...new Set([...was.keys(), ...now.keys()])].flatMap((id): ReadonlyArray<Op> => {
      const [from, to] = [was.get(id) ?? null, now.get(id) ?? null];
      if (JSON.stringify(from) === JSON.stringify(to)) return [];
      // An order says only what was moved: items put at the end (their entries come in that
      // order) or taken away move nothing, so a colleague's order at the same time stands
      // beside them.
      if (id.endsWith(ORDER) && Array.isArray(from) && Array.isArray(to)) {
        const kept = to.filter((key) => from.includes(key));
        const added = to.slice(kept.length);
        const same =
          JSON.stringify(kept) === JSON.stringify(from.filter((key) => to.includes(key)));
        if (
          same &&
          added.every((key) => !from.includes(key)) &&
          to.slice(0, kept.length).every((key) => from.includes(key))
        )
          return [];
      }
      return [{ op: "entry", id, to, from }];
    });
  }
  if (ops === whole) return whole;
  const step = { ...stamp, file, ops };
  // design.json written by another hand: the same JSON is the same file, its new replies named.
  const written = fileNow(file, before, [step]).file?.text ?? null;
  const same =
    written === after ||
    (kind === "manifest" &&
      written !== null &&
      sameJson(readJson(written), wanted ?? readJson(after)));
  // A theme's tokens taken back on the text a save of them holds give back what stood before
  // (a theme block they brought goes with them): else only the whole file says it.
  const undo = {
    seat: stamp.seat,
    clock: stamp.clock + 1,
    file,
    ops: [{ op: "undo" as const, of: stamp }],
  };
  const back =
    kind === "theme"
      ? (fileNow(file, { text: after, ids: before.ids }, [step, undo], {
          holds: (one) => one === step,
        }).file?.text ?? null)
      : before.text;
  return same && back === before.text ? ops : whole;
}
