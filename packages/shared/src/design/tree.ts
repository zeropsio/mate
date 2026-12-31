/** Reads a screen's file as a tree whose every node knows its place in the text. */
import { parse, parseFragment, type DefaultTreeAdapterTypes } from "parse5";

import type { Layer, NodeId, ScreenHead, ScreenNode, ScreenTree, TextRange } from "./model.ts";
import { designFileKind, type DesignPages, type PageSelf } from "./format.ts";
import { BODY_LAYER, layerOf, nameOf, screenNames, type NamingSource } from "./naming.ts";

type Element = DefaultTreeAdapterTypes.Element;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;

/**
 * How wide a component's card is drawn: a small one's room for its variants side by side with a
 * calm margin, a wide one's (a bar, a section) a screen's, so it stands as a page holds it.
 */
export const COMPONENT_CARD_WIDTH = { small: 400, wide: 1200 } as const;

/**
 * Roots that stand the width of what holds them: a bar, a section, a form, a table. A `nav` is not
 * one by its tag (a breadcrumb is a nav), nor a `grid` (an icon centred in a square is one): a bar
 * says it by spreading its links apart, a layout by its columns.
 */
const WIDE_TAGS = new Set(["header", "footer", "section", "form", "table", "main", "aside"]);
const WIDE_CLASSES = /(?:^|\s)(?:w-full|w-screen|justify-between|grid-cols-\S+|container)(?:\s|$)/u;

/** Whether an element stands the width of what holds it: its component is a wide one. */
export const standsWide = (node: ScreenNode): boolean =>
  WIDE_TAGS.has(node.tag) || WIDE_CLASSES.test(node.attributes.get("class") ?? "");

/** The width a screen has when its file names none: a desktop page. */
export const DEFAULT_SCREEN_WIDTH = 1440;

/**
 * The page's own white space, as HTML counts it (never JavaScript's `\s`): a no-break space, a
 * thin space and the like are a word's, written by whoever wrote the words.
 */
const BLANKS = /[ \t\n\f\r]+/gu;
const trimBlanks = (words: string) => words.replace(/^[ \t\n\f\r]+|[ \t\n\f\r]+$/gu, "");

/**
 * Whether an element's blanks and line breaks are its words' own, as a browser shows them, never
 * the page's layout: a `pre` or a `textarea`, or one whose class or style says `white-space: pre`,
 * `pre-wrap`, `pre-line` or `break-spaces`. What stands inside one keeps them too.
 */
/** Whether an element or one around it keeps its blanks (`keepsBlanks`). */
export const blanksKeptIn = (node: ParentNode): boolean => {
  for (let at: ParentNode | null = node; at !== null && isElement(at); at = at.parentNode)
    if (keepsBlanks(at.tagName, new Map(at.attrs.map(({ name, value }) => [name, value]))))
      return true;
  return false;
};
export const keepsBlanks = (tag: string, attributes: ReadonlyMap<string, string>): boolean =>
  tag === "pre" ||
  tag === "textarea" ||
  /(?:^|\s)(?:\S+:)?whitespace-(?:pre|pre-wrap|pre-line|break-spaces)(?=\s|$)/u.test(
    attributes.get("class") ?? "",
  ) ||
  /(?:^|;)\s*white-space\s*:\s*(?:pre|pre-wrap|pre-line|break-spaces)\s*(?:;|$)/iu.test(
    attributes.get("style") ?? "",
  );

/** Elements that draw nothing on the page: they are the file's, never a node of its tree. */
export const UNDRAWN = new Set([
  "script",
  "style",
  "link",
  "meta",
  "title",
  "base",
  "template",
  "noscript",
]);

/** Elements HTML closes by themselves. */
export const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** A screen read with what the edits and the page need beside the tree: each node's parsed element. */
export interface ScreenSource {
  readonly tree: ScreenTree;
  readonly elements: ReadonlyMap<NodeId, Element>;
  /** Where each attribute of a node stands in the text, by its lower-case name. */
  readonly attributeRanges: ReadonlyMap<NodeId, ReadonlyMap<string, TextRange>>;
  /** Whether the body is the file's own `<body>` tag or one HTML assumes around the content. */
  readonly bodyWritten: boolean;
  readonly document: DefaultTreeAdapterTypes.Document;
  /** What names are read from beside the tree: each node's words, and those with words of their own. */
  readonly words: {
    readonly of: ReadonlyMap<NodeId, string>;
    readonly own: ReadonlySet<NodeId>;
    readonly reading: ScreenReading;
  };
}

export const isElement = (node: ChildNode | ParentNode): node is Element => "tagName" in node;

/**
 * The readings of the texts read last, plainly: one press reads the same page in several places
 * (the canvas's steps, the fold, the frame's names, the person's words), each a whole parse of it.
 * A reading is never changed once made, so the same text answers the same reading. A text that
 * uses no component reads the same with a `reading` (which names only what a component draws)
 * and is kept alike.
 */
const lastRead = new Map<string, ScreenSource>();
const LAST_READ = 8;
/** A component in use: `<x-card>`. Only there does a `reading` change what a text reads as. */
const USES_PART = /<x-/iu;

/** Never throws: HTML has no wrong text. The same text always reads as the same ids. */
export const readScreen = (text: string, reading: ScreenReading = {}): ScreenTree =>
  readScreenSource(text, reading).tree;

/** What a tree's names read beside the file: the headings its components in use draw. */
export interface ScreenReading {
  readonly partHeading?: NamingSource["partHeading"];
}

/**
 * The tree, built so that every node maps to bytes the file has. An element HTML invents or moves
 * (`tbody`, a `p` closed by the `div` inside it, a clone of a mis-nested `<b>`) has no node; its
 * children hang on the nearest ancestor that has one.
 */
export const readScreenSource = (text: string, reading: ScreenReading = {}): ScreenSource => {
  if (reading.partHeading !== undefined && USES_PART.test(text)) return readSource(text, reading);
  const known = lastRead.get(text);
  if (known !== undefined) {
    lastRead.delete(text);
    lastRead.set(text, known);
    return known;
  }
  const read = readSource(text, {});
  lastRead.set(text, read);
  if (lastRead.size > LAST_READ) lastRead.delete(lastRead.keys().next().value!);
  return read;
};

/** A reading of its own, nobody else's: for one that changes the document it reads (`compose`). */
export const readScreenSourceAnew = (text: string): ScreenSource => readSource(text, {});

const readSource = (text: string, reading: ScreenReading): ScreenSource => {
  const document = parse(text, { sourceCodeLocationInfo: true });
  const html = document.childNodes.find(isElement);
  const body = html?.childNodes.find(
    (node): node is Element => isElement(node) && node.tagName === "body",
  );
  // A component's file: what its template holds reads as the page, the template standing for the
  // body (its attributes are the component's props). Every other file reads as written.
  const template = soleTemplate(text, html, body);
  const root = template ?? body;

  const nodes = new Map<NodeId, ScreenNode>();
  const elements = new Map<NodeId, Element>();
  const attributeRanges = new Map<NodeId, ReadonlyMap<string, TextRange>>();
  const children = new Map<NodeId, NodeId[]>();
  let next = 0;

  const bodyLocation = root?.sourceCodeLocation;
  const bodyWritten =
    bodyLocation?.startTag !== undefined &&
    startsTag(text, bodyLocation.startTag.startOffset, root!.tagName);
  const bodyRange =
    bodyWritten && bodyLocation
      ? elementRange(text, root!, bodyLocation)
      : assumedBodyRange(text, body);
  const bodyId = `n${next++}`;
  children.set(bodyId, []);
  const bodyNode = {
    id: bodyId,
    tag: "body",
    parent: null,
    attributes: root ? attributesOf(root) : new Map<string, string>(),
    range: bodyRange.range,
    startTag: bodyRange.startTag,
    endTag: bodyRange.endTag,
  };
  if (root) elements.set(bodyId, root);
  if (bodyWritten && bodyLocation)
    attributeRanges.set(bodyId, attributeRangesOf(root!, bodyLocation));

  /** The content of a node, where its children must stand. */
  const contentOf = (node: { startTag: TextRange; endTag: TextRange | null; range: TextRange }) =>
    [node.startTag[1], node.endTag ? node.endTag[0] : node.range[1]] as const;

  const visit = (
    parentNode: ParentNode,
    parent: { id: NodeId; content: readonly [number, number]; lastEnd: { value: number } },
  ) => {
    for (const child of parentNode.childNodes) {
      if (!isElement(child) || UNDRAWN.has(child.tagName)) continue;
      const location = child.sourceCodeLocation;
      const placed =
        location?.startTag !== undefined &&
        startsTag(text, location.startTag.startOffset, child.tagName) &&
        location.startOffset >= parent.content[0] &&
        location.startOffset >= parent.lastEnd.value;
      if (!placed || !location) {
        visit(child, parent);
        continue;
      }
      // Written after the body's end (`</body>`, `</html>`): the end of the body, as HTML reads
      // it, where its own bytes stand.
      const trailing = parent.id === bodyId && location.startOffset >= bodyRange.range[1];
      const ranges = trailing
        ? elementRange(text, child, location)
        : clampedRange(text, elementRange(text, child, location), parent.content[1]);
      if (!trailing && ranges.range[1] > parent.content[1]) {
        visit(child, parent);
        continue;
      }
      const id = `n${next++}`;
      parent.lastEnd.value = ranges.range[1];
      children.get(parent.id)!.push(id);
      children.set(id, []);
      elements.set(id, child);
      attributeRanges.set(id, attributeRangesOf(child, location));
      nodes.set(id, {
        id,
        tag: child.tagName,
        parent: parent.id,
        children: children.get(id)!,
        attributes: attributesOf(child),
        text: wordsOf(child),
        typable: typable(child) && !linkGroup(child),
        ...(mixedLine(child) ? { mixed: true as const } : {}),
        ...(wordsLine(child) ? { line: true as const } : {}),
        label: "",
        layer: BODY_LAYER,
        ...ranges,
      });
      visit(child, { id, content: contentOf(ranges), lastEnd: { value: ranges.startTag[1] } });
    }
  };

  const content: ParentNode | undefined = template
    ? (template as DefaultTreeAdapterTypes.Template).content
    : body;
  if (content) {
    visit(content, {
      id: bodyId,
      content: contentOf(bodyRange),
      lastEnd: { value: bodyRange.startTag[1] },
    });
  }
  nodes.set(bodyId, {
    ...bodyNode,
    children: children.get(bodyId)!,
    text: template ? null : body ? wordsOf(body) : null,
    typable: template ? false : body ? typable(body) : true,
    label: "body",
    layer: BODY_LAYER,
  });

  // Reading order: the body first, then every node as its start tag stands in the text.
  const ordered = [...nodes.values()].toSorted(
    (a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)),
  );
  // An element's words: every text inside it, in reading order.
  const textOf = (parent: ParentNode): string =>
    parent.childNodes
      .map((child) =>
        child.nodeName === "#text"
          ? (child as DefaultTreeAdapterTypes.TextNode).value
          : isElement(child) &&
              child.tagName !== "script" &&
              child.tagName !== "style" &&
              // Words kept from a screen reader are drawn twice or are decoration: no name reads them.
              !child.attrs.some((attr) => attr.name === "aria-hidden" && attr.value === "true")
            ? ` ${textOf(child)} `
            : "",
      )
      .join("");
  const wordsIn = (node: ScreenNode): string => {
    const element = elements.get(node.id);
    return element === undefined ? (node.text ?? "") : textOf(element).replace(/\s+/g, " ").trim();
  };
  const drawn = nodes.get(nodes.get(bodyId)?.children[0] ?? "");
  const head: ScreenHead = template
    ? {
        title: "",
        width:
          drawn !== undefined && standsWide(drawn)
            ? COMPONENT_CARD_WIDTH.wide
            : COMPONENT_CARD_WIDTH.small,
        height: null,
      }
    : readHead(document);
  // What a name is read from, kept apart from the parsed elements: every node's words and whether
  // it has words of its own. Names themselves are read on first asking (below), and must not hold
  // the parsed page until then.
  const words = new Map<NodeId, string>();
  const ownWords = new Set<NodeId>();
  for (const node of ordered) {
    if (node.id === bodyId) continue;
    words.set(node.id, wordsIn(node));
    const own = elements
      .get(node.id)
      ?.childNodes.some(
        (child) =>
          child.nodeName === "#text" &&
          (child as DefaultTreeAdapterTypes.TextNode).value.trim() !== "",
      );
    if (own) ownWords.add(node.id);
  }
  const named = namesOf(ordered, {
    nodes,
    words,
    ownWords,
    body: bodyId,
    width: head.width,
    reading,
  });
  for (const node of ordered) {
    if (node.id === bodyId) continue;
    Object.defineProperties(node, {
      label: { enumerable: true, get: () => named(node.id).label },
      layer: { enumerable: true, get: () => named(node.id).layer },
    });
  }

  return {
    tree: {
      head,
      body: bodyId,
      nodes: new Map(ordered.map((node) => [node.id, node])),
    },
    elements,
    attributeRanges,
    bodyWritten,
    document,
    words: { of: words, own: ownWords, reading },
  };
};

/**
 * Each node's name and layer, read when first asked for, for the whole screen at once: an edit
 * reads the file again only to find its elements, and pays for no name.
 */
function namesOf(
  ordered: ReadonlyArray<ScreenNode>,
  input: {
    readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
    readonly words: ReadonlyMap<NodeId, string>;
    readonly ownWords: ReadonlySet<NodeId>;
    readonly body: NodeId;
    readonly width: number;
    readonly reading: ScreenReading;
  },
) {
  const { nodes, words, ownWords, body, width, reading } = input;
  const naming: NamingSource = {
    node: (id) => nodes.get(id),
    words: (node) => words.get(node.id) ?? "",
    ownWords: (node) => ownWords.has(node.id),
    body,
    width,
    ...(reading.partHeading ? { partHeading: reading.partHeading } : {}),
  };
  let named: ReadonlyMap<NodeId, { readonly label: string; readonly layer: Layer }> | null = null;
  const nameOfNode = (id: NodeId) => {
    if (named === null) {
      const all = new Map<NodeId, { readonly label: string; readonly layer: Layer }>();
      for (const node of ordered) {
        if (node.id !== body) {
          all.set(node.id, { label: nameOf(node, naming), layer: layerOf(node, naming) });
        }
      }
      named = all;
    }
    return named.get(id)!;
  };
  return nameOfNode;
}

/** `from` with each value made by `make` when first asked for, by the same keys. */
function lazyMap<K, V>(from: ReadonlyMap<K, V>, make: (key: K, value: V) => V): ReadonlyMap<K, V> {
  const get = (key: K) => {
    const value = from.get(key);
    return value === undefined ? undefined : make(key, value);
  };
  const entries = function* () {
    for (const [key, value] of from) yield [key, make(key, value)] as [K, V];
  };
  return {
    get,
    has: (key) => from.has(key),
    get size() {
      return from.size;
    },
    keys: () => from.keys(),
    *values() {
      for (const [, value] of entries()) yield value;
    },
    entries,
    forEach: (each) => {
      for (const [key, value] of entries()) each(value, key, from);
    },
    [Symbol.iterator]: entries,
  } as ReadonlyMap<K, V>;
}

/** Each reading's elements but its body, in document order: the places a file's ids are kept by. */
const orders = new WeakMap<ScreenTree, ReadonlyArray<NodeId>>();
export const elementOrder = (tree: ScreenTree): ReadonlyArray<NodeId> => {
  let order = orders.get(tree);
  if (order === undefined) {
    order = [...tree.nodes.values()]
      .filter((node) => node.id !== tree.body)
      .toSorted((a, b) => a.range[0] - b.range[0])
      .map(({ id }) => id);
    orders.set(tree, order);
  }
  return order;
};

/**
 * What carries an element: the outermost box that only stands around it (a list's row round its
 * link: a `wrapper` with that one child, up to the body), else the element itself, with how many
 * boxes in the element stands. Whatever carries a thing (moved by hand or by arrow, ordered,
 * copied, cut, pasted beside, taken away, taken out onto a page) takes its carrier; its looks
 * (colours, sizes, words, padding) stay the element's own, and it is chosen again after.
 */
export const carrierOf = (
  tree: Pick<ScreenTree, "nodes" | "body">,
  node: NodeId,
): { readonly carrier: NodeId; readonly depth: number } => {
  let carrier = node;
  let depth = 0;
  for (;;) {
    const parent = tree.nodes.get(tree.nodes.get(carrier)?.parent ?? "");
    if (!parent || parent.id === tree.body) break;
    if (parent.layer.folded !== "wrapper" || parent.children.length !== 1) break;
    carrier = parent.id;
    depth += 1;
  }
  return { carrier, depth };
};

/** The element a carrier carries `depth` boxes in (`carrierOf` back down); null where none is. */
export const carriedIn = (
  tree: Pick<ScreenTree, "nodes">,
  carrier: NodeId,
  depth: number,
): NodeId | null => {
  let at: NodeId = carrier;
  for (let step = 0; step < depth; step += 1) {
    const node = tree.nodes.get(at);
    if (!node || node.children.length !== 1) return null;
    at = node.children[0]!;
  }
  return at;
};

/** A tag name HTML reads alike wherever its start tag stands, and its attributes as written. */
const PLAIN_TAG = /^<([a-z][a-z0-9-]*)(?=[\s/>])/u;

/**
 * `after` read from `was`, the reading of `before`, where all the two differ in stands inside one
 * element's start tag after its name and changes only its look (its classes, its style): the tree and every
 * place in the text carried over, moved by what the change added, and that element's attributes
 * read from its tag as it stands. Its parsed elements and document are read from `after` only when
 * asked for (an edit of words or of the tree's shape). Null where the change is anything else, or
 * on an element of a drawing (whose attributes keep their case): read the text again.
 */
export function carriedSource(
  was: ScreenSource,
  before: string,
  after: string,
): ScreenSource | null {
  let start = 0;
  const shortest = Math.min(before.length, after.length);
  while (start < shortest && before.charCodeAt(start) === after.charCodeAt(start)) start++;
  let end = 0;
  while (
    end < shortest - start &&
    before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)
  )
    end++;
  if (start === before.length && start === after.length) return was;
  const gone = before.length - end;
  const delta = after.length - before.length;
  const tree = was.tree;
  let changed: ScreenNode | undefined;
  for (const node of tree.nodes.values())
    if (node.startTag[0] < start && gone < node.startTag[1]) {
      changed = node;
      break;
    }
  if (changed === undefined || changed.startTag[0] === changed.startTag[1]) return null;
  // A drawing's element keeps its attributes' case: read again.
  for (
    let at: ScreenNode | undefined = changed;
    at !== undefined;
    at = tree.nodes.get(at.parent ?? "")
  )
    if (at.tag === "svg" || at.tag === "math") return null;
  const tagFrom = changed.startTag[0];
  const tagTo = changed.startTag[1] + delta;
  const tag = after.slice(tagFrom, tagTo);
  const name = PLAIN_TAG.exec(tag);
  if (
    name === null ||
    name[1] !== changed.tag ||
    start < tagFrom + name[0].length ||
    !tag.endsWith(">")
  )
    return null;
  // Its attributes as a `div` would hold them: the same whatever the element, in any context.
  const fragment = parseFragment(`<div${tag.slice(name[0].length)}`, {
    sourceCodeLocationInfo: true,
  });
  const read = fragment.childNodes.find(isElement);
  const location = read?.sourceCodeLocation;
  if (
    read === undefined ||
    !location?.startTag ||
    location.startTag.endOffset !== tag.length - name[0].length + 4
  )
    return null;
  // A look alone (its classes, its style): any other attribute may change words or names.
  const attributes = attributesOf(read);
  const look = (key: string) => key === "class" || key === "style";
  for (const key of new Set([...attributes.keys(), ...changed.attributes.keys()]))
    if (!look(key) && attributes.get(key) !== changed.attributes.get(key)) return null;
  const shift = (at: number) => (at >= gone ? at + delta : at);
  const moved = (range: TextRange): TextRange => [shift(range[0]), shift(range[1])];
  const offset = tagFrom + name[0].length - 4;
  const ownRanges = new Map(
    [...attributeRangesOf(read, location)].map(
      ([key, [from, to]]) => [key, [from + offset, to + offset] as TextRange] as const,
    ),
  );
  const nodes = new Map<NodeId, ScreenNode>();
  // Names and layers read again from the new nodes when first asked for: a look changes them.
  /** In reading order, filled below before any name is asked for. */
  const ordered: ScreenNode[] = [];
  const named = namesOf(ordered, {
    nodes,
    words: was.words.of,
    ownWords: was.words.own,
    body: tree.body,
    width: tree.head.width,
    reading: was.words.reading,
  });
  for (const node of tree.nodes.values()) {
    const id = node.id;
    const fields = {
      id,
      tag: node.tag,
      parent: node.parent,
      children: node.children,
      attributes: node === changed ? attributes : node.attributes,
      text: node.text,
      typable: node.typable,
      ...(node.mixed ? { mixed: true as const } : {}),
      ...(node.line ? { line: true as const } : {}),
      range: moved(node.range),
      startTag: moved(node.startTag),
      endTag: node.endTag === null ? null : moved(node.endTag),
    };
    const copy: ScreenNode =
      id === tree.body
        ? { ...fields, label: node.label, layer: node.layer }
        : {
            ...fields,
            get label() {
              return named(id).label;
            },
            get layer() {
              return named(id).layer;
            },
          };
    nodes.set(id, copy);
    ordered.push(copy);
  }
  // Each element's attribute places, moved when first asked for: an edit asks for one or two.
  const rangesOf = new Map<NodeId, ReadonlyMap<string, TextRange>>([[changed.id, ownRanges]]);
  const attributeRanges = lazyMap(was.attributeRanges, (id, ranges) => {
    let known = rangesOf.get(id);
    if (known === undefined) {
      known = new Map([...ranges].map(([key, range]) => [key, moved(range)] as const));
      rangesOf.set(id, known);
    }
    return known;
  });
  let again: ScreenSource | null = null;
  const reread = () => (again ??= readScreenSource(after, was.words.reading));
  const carried = { head: tree.head, body: tree.body, nodes };
  // A look moves no element: the order stands.
  const order = orders.get(tree);
  if (order !== undefined) orders.set(carried, order);
  return {
    tree: carried,
    attributeRanges,
    bodyWritten: was.bodyWritten,
    words: was.words,
    get elements() {
      return reread().elements;
    },
    get document() {
      return reread().document;
    },
  };
}

/**
 * The one `<template>` a file is, when it is nothing else: a component's file (`parts/card.html`).
 * HTML puts a template first in the file into the head; what a head holds may stand beside it
 * (its own style, a font); anything drawn beside it makes the file a screen.
 */
const soleTemplate = (
  text: string,
  html: Element | undefined,
  body: Element | undefined,
): Element | null => {
  const bare = text.replace(/<!--[\s\S]*?-->/gu, "").trim();
  // A component's file never writes a page's own frame; beside its template it may hold what a
  // page's head would (its own style, a font, a script), before or after it.
  if (/<(?:html|head|body)[\s>]/iu.test(bare) || !/<template[\s>]/iu.test(bare)) return null;
  const head = html?.childNodes.find(
    (node): node is Element => isElement(node) && node.tagName === "head",
  );
  const templates = [...(head?.childNodes ?? []), ...(body?.childNodes ?? [])].filter(
    (node): node is Element => isElement(node) && node.tagName === "template",
  );
  const beside = (head?.childNodes ?? []).every(
    (node) =>
      !isElement(node) ||
      node.tagName === "template" ||
      ["style", "link", "script", "meta", "base", "noscript"].includes(node.tagName),
  );
  if (!beside) return null;
  const drawn = (body?.childNodes ?? []).some(
    (node) =>
      (isElement(node) && node.tagName !== "template") ||
      (node.nodeName === "#text" && (node as DefaultTreeAdapterTypes.TextNode).value.trim() !== ""),
  );
  return templates.length === 1 && !drawn ? templates[0]! : null;
};

const startsTag = (text: string, offset: number, tag: string) =>
  text.charCodeAt(offset) === 60 /* < */ &&
  text.slice(offset + 1, offset + 1 + tag.length).toLowerCase() === tag.toLowerCase() &&
  /[\s/>]/.test(text.charAt(offset + 1 + tag.length) || ">");

const elementRange = (
  text: string,
  element: Element,
  location: NonNullable<Element["sourceCodeLocation"]>,
): { range: TextRange; startTag: TextRange; endTag: TextRange | null } => {
  const startTag: TextRange = [location.startTag!.startOffset, location.startTag!.endOffset];
  const written = location.endTag;
  if (written && startsEndTag(text, written.startOffset, element.tagName)) {
    const endTag: TextRange = [written.startOffset, written.endOffset];
    return { range: [startTag[0], endTag[1]], startTag, endTag };
  }
  if (VOID_ELEMENTS.has(element.tagName) || text.charAt(startTag[1] - 2) === "/") {
    return { range: startTag, startTag, endTag: null };
  }
  // The file leaves the end out (`<li>one<li>two`): the element ends where its last word does, and
  // never before what it holds (a body after a `<title>` written before `<html>`: the reader marks
  // its end at its start tag, its content after it).
  let end = Math.max(location.endOffset ?? startTag[1], startTag[1], lastEndIn(element));
  while (end > startTag[1] && /\s/.test(text.charAt(end - 1))) end--;
  return { range: [startTag[0], end], startTag, endTag: null };
};

/** Where the last thing an element holds, at any depth, ends in the text; -1 for none. */
const lastEndIn = (element: ParentNode): number => {
  let end = -1;
  for (const child of element.childNodes) {
    const at = (child as { sourceCodeLocation?: { endOffset?: number } | null }).sourceCodeLocation;
    if (at?.endOffset !== undefined) end = Math.max(end, at.endOffset);
    if (isElement(child)) end = Math.max(end, lastEndIn(child));
  }
  return end;
};

/** An element whose end the file leaves out ends, at the latest, where its parent's content does. */
const clampedRange = (
  text: string,
  ranges: { range: TextRange; startTag: TextRange; endTag: TextRange | null },
  limit: number,
): { range: TextRange; startTag: TextRange; endTag: TextRange | null } => {
  if (ranges.endTag !== null || ranges.range[1] <= limit || ranges.startTag[1] > limit)
    return ranges;
  let end = limit;
  while (end > ranges.startTag[1] && /\s/.test(text.charAt(end - 1))) end--;
  return { ...ranges, range: [ranges.range[0], end] };
};

const startsEndTag = (text: string, offset: number, tag: string) =>
  text.slice(offset, offset + 2) === "</" &&
  text.slice(offset + 2, offset + 2 + tag.length).toLowerCase() === tag.toLowerCase();

/** A body the file does not write stands around its content: from its first byte to its last. */
const assumedBodyRange = (
  text: string,
  body: Element | undefined,
): { range: TextRange; startTag: TextRange; endTag: TextRange | null } => {
  let from = Number.POSITIVE_INFINITY;
  let to = 0;
  for (const child of body?.childNodes ?? []) {
    const location = child.sourceCodeLocation;
    if (!location) continue;
    if (isElement(child) && UNDRAWN.has(child.tagName) && from === Number.POSITIVE_INFINITY)
      continue;
    if (!isElement(child) && child.nodeName === "#text" && from === Number.POSITIVE_INFINITY) {
      const leading = text.slice(location.startOffset, location.endOffset);
      const words = leading.search(/\S/);
      if (words < 0) continue;
      from = location.startOffset + words;
    }
    from = Math.min(from, location.startOffset);
    to = Math.max(to, location.endOffset);
  }
  if (from === Number.POSITIVE_INFINITY) {
    let end = text.length;
    while (end > 0 && /\s/.test(text.charAt(end - 1))) end--;
    return { range: [end, end], startTag: [end, end], endTag: null };
  }
  while (to > from && /\s/.test(text.charAt(to - 1))) to--;
  return { range: [from, to], startTag: [from, from], endTag: null };
};

const attributesOf = (element: Element): ReadonlyMap<string, string> =>
  new Map(element.attrs.map((attribute) => [qualifiedName(attribute), attribute.value]));

const qualifiedName = (attribute: Element["attrs"][number]) =>
  attribute.prefix ? `${attribute.prefix}:${attribute.name}` : attribute.name;

const attributeRangesOf = (
  element: Element,
  location: NonNullable<Element["sourceCodeLocation"]>,
): ReadonlyMap<string, TextRange> => {
  const ranges = new Map<string, TextRange>();
  for (const [name, at] of Object.entries(location.attrs ?? {})) {
    ranges.set(name.toLowerCase(), [at.startOffset, at.endOffset]);
  }
  for (const attribute of element.attrs) {
    const name = qualifiedName(attribute);
    const lower = name.toLowerCase();
    if (lower !== name && ranges.has(lower) && !ranges.has(name))
      ranges.set(name, ranges.get(lower)!);
  }
  return ranges;
};

/**
 * Its words when it holds only text (and line breaks, read as `\n`). Runs of the page's own white
 * space read as one space, as the page shows them; a no-break or thin space is a word's.
 */
export const wordsOf = (element: Element): string | null => {
  if (blanksKeptIn(element)) {
    // Its blanks and line breaks are its words', as written.
    let words = "";
    for (const child of element.childNodes) {
      if (child.nodeName === "#text") words += (child as DefaultTreeAdapterTypes.TextNode).value;
      else if (isElement(child)) {
        if (child.tagName !== "br") return null;
        words += "\n";
      }
    }
    return words === "" ? null : words;
  }
  let words = "";
  for (const child of element.childNodes) {
    if (child.nodeName === "#text") {
      words += (child as DefaultTreeAdapterTypes.TextNode).value.replace(BLANKS, " ");
    } else if (isElement(child)) {
      if (child.tagName !== "br") return null;
      words += "\n";
    }
  }
  const lines = words.split("\n").map(trimBlanks);
  const joined = trimBlanks(lines.join("\n"));
  return joined === "" ? null : joined;
};

/**
 * The elements words are written in: a typable element holds only these, words and `<br>`. Every
 * element HTML makes of words among words (phrasing): a quote's `<cite>`, an `<abbr>`, a `<time>`.
 */
export const INLINE_ELEMENTS = new Set([
  "em",
  "strong",
  "b",
  "i",
  "u",
  "s",
  "span",
  "a",
  "code",
  "small",
  "mark",
  "sub",
  "sup",
  "cite",
  "q",
  "abbr",
  "time",
  "kbd",
  "var",
  "samp",
  "dfn",
  "del",
  "ins",
  "data",
  "bdi",
  "bdo",
]);

/** Things that stand among words as one thing each: a drawing, a picture, a component in use. */
const isThing = (element: Element) =>
  element.tagName === "svg" ||
  element.tagName === "img" ||
  element.tagName === "picture" ||
  (element.tagName.startsWith("x-") && element.tagName !== "x-set");

/**
 * What may hold words a step writes, whatever it holds now: nothing in it but words, marks, line
 * breaks and things, never a box (a menu of links, a button with only its icon yet).
 */
const wordsLine = (element: Element): boolean => {
  if (element.tagName.startsWith("x-") || VOID_ELEMENTS.has(element.tagName)) return false;
  if (element.namespaceURI === SVG_NAMESPACE && !SVG_WORDS.has(element.tagName.toLowerCase()))
    return false;
  if (element.attrs.some((attribute) => attribute.name === "data-words")) return false;
  return element.childNodes.every(
    (child) =>
      !isElement(child) ||
      child.tagName === "br" ||
      isThing(child) ||
      (INLINE_ELEMENTS.has(child.tagName) && typable(child)),
  );
};

/**
 * A line of words with things among them: words of its own, and nothing else in it but marks,
 * line breaks and things. Never a box that holds other boxes.
 */
const mixedLine = (element: Element): boolean => {
  if (element.tagName.startsWith("x-") || VOID_ELEMENTS.has(element.tagName)) return false;
  let words = false;
  let things = false;
  for (const child of element.childNodes) {
    if (child.nodeName === "#text") {
      words ||= (child as DefaultTreeAdapterTypes.TextNode).value.trim() !== "";
    } else if (isElement(child)) {
      if (isThing(child)) things = true;
      else if (child.tagName !== "br" && !(INLINE_ELEMENTS.has(child.tagName) && typable(child)))
        return false;
    }
  }
  return words && things;
};

/**
 * Whether words can be written in an element: it holds only words and their marks (`typable`),
 * or words, marks, links and things and no box (`line`, also with no words in it yet),
 * or it is a component in use, or what a use changes of one (`x-set`), whose own content is only
 * words and their marks: a button's words are the button's own content.
 */
export const writesWords = (tree: Pick<ScreenTree, "nodes">, id: NodeId): boolean => {
  const node = tree.nodes.get(id);
  if (!node) return false;
  // Words a step wrote are the element's whatever it holds now (no words yet, links side by
  // side): what may be written is the same on every base.
  if (node.typable || node.mixed === true || node.line === true) return true;
  return (
    node.tag.startsWith("x-") &&
    node.children.every((child) => {
      const inside = tree.nodes.get(child);
      return (
        inside !== undefined &&
        (inside.tag === "br" || (inside.typable && INLINE_ELEMENTS.has(inside.tag)))
      );
    })
  );
};

/**
 * Whether an element shows words to write in: words of its own or among their marks
 * (`Beton<span>.</span>`, whose own text is no plain one), or a line with things among them. An
 * empty box, or one of line breaks alone, shows none.
 */
export const holdsWords = (tree: Pick<ScreenTree, "nodes">, id: NodeId): boolean => {
  const node = tree.nodes.get(id);
  if (!node) return false;
  if (node.mixed === true) return true;
  return (
    node.typable &&
    ((node.text ?? "").trim() !== "" ||
      node.children.some((child) => tree.nodes.get(child)?.tag !== "br"))
  );
};

/**
 * Links side by side with no words of their own between them (a nav's Shop, Care guides, Gifts)
 * are a group of things, never one line of words: each link is written in by itself, and typing
 * never puts one word in place of all of them.
 */
const linkGroup = (element: Element): boolean => {
  let links = 0;
  for (const child of element.childNodes) {
    if (child.nodeName === "#text") {
      if ((child as DefaultTreeAdapterTypes.TextNode).value.trim() !== "") return false;
    } else if (isElement(child) && child.tagName === "a") links += 1;
  }
  return links > 1;
};

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
/** In a drawing only its words are written in; a shape holds none, however empty. */
const SVG_WORDS = new Set(["text", "tspan", "textpath"]);

const typable = (element: Element): boolean =>
  !element.tagName.startsWith("x-") &&
  (element.namespaceURI !== SVG_NAMESPACE || SVG_WORDS.has(element.tagName.toLowerCase())) &&
  // Words that follow a variable are the variable's: they are changed there, not typed here.
  !element.attrs.some((attribute) => attribute.name === "data-words") &&
  !VOID_ELEMENTS.has(element.tagName) &&
  element.childNodes.every(
    (child) =>
      !isElement(child) ||
      child.tagName === "br" ||
      (INLINE_ELEMENTS.has(child.tagName) && typable(child)),
  );

const readHead = (document: DefaultTreeAdapterTypes.Document): ScreenHead => {
  let title: string | null = null;
  let viewport: string | null = null;
  const find = (parent: ParentNode) => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      if (child.tagName === "svg" || child.tagName === "math") continue;
      if (title === null && child.tagName === "title") {
        title = trimBlanks(
          child.childNodes
            .map((node) =>
              node.nodeName === "#text" ? (node as DefaultTreeAdapterTypes.TextNode).value : "",
            )
            .join("")
            .replace(BLANKS, " "),
        );
      }
      if (
        viewport === null &&
        child.tagName === "meta" &&
        child.attrs.some(
          (attribute) => attribute.name === "name" && attribute.value.toLowerCase() === "viewport",
        )
      ) {
        viewport = child.attrs.find((attribute) => attribute.name === "content")?.value ?? "";
      }
      find(child);
    }
  };
  find(document);
  const size = readViewport(viewport ?? "");
  return { title: title ?? "", width: size.width ?? DEFAULT_SCREEN_WIDTH, height: size.height };
};

/**
 * A screen's title as its file has it, read from what stands before its body: a list of sixty
 * screens' names costs sixty heads, not sixty pages. A title written elsewhere is found by
 * reading the whole file, as `readScreen` does.
 */
export const screenTitle = (text: string): string => {
  const body = /<body[\s>]/iu.exec(text);
  const head = body === null ? "" : readHead(parse(text.slice(0, body.index))).title;
  return head !== "" ? head : readScreen(text).head.title;
};

/** What a screen's text says of itself (`PageSelf`): its head alone is read. */
export const pageSelfOf = (text: string): PageSelf => {
  const body = /<body[\s>]/iu.exec(text);
  const head = readHead(parse(body === null ? text : text.slice(0, body.index)));
  return { name: head.title, width: head.width };
};

/** A design's pages as `desktopOf` reads them, from its files' texts. */
export const pagesOfTexts = (
  files: Iterable<{ readonly file: string; readonly text: string }>,
): DesignPages => {
  const selves = new Map<string, PageSelf>();
  for (const { file, text } of files)
    if (designFileKind(file) === "screen") selves.set(file, pageSelfOf(text));
  return {
    has: (file) => selves.has(file),
    keys: () => selves.keys(),
    self: (file) => selves.get(file) ?? null,
  };
};

/**
 * What each screen of a design is called among the others (`screenNames`), from the design's
 * files: every surface that lists screens side by side asks here. `titleOf` reads a screen's
 * title (`screenTitle`), where a reader keeps the titles it has read.
 */
export const namesOfScreens = <File extends { readonly file: string; readonly text: string }>(
  files: Iterable<File>,
  titleOf: (screen: File) => string = (screen) => screenTitle(screen.text),
): ReadonlyMap<string, string> =>
  screenNames(
    [...files]
      .filter((each) => designFileKind(each.file) === "screen")
      .map((each) => ({ file: each.file, title: titleOf(each) })),
  );

/** `width=1440, height=900`: the numbers it names; `device-width` and the like name none. */
export const readViewport = (content: string): { width: number | null; height: number | null } => {
  const value = (key: string) => {
    const match = new RegExp(`(?:^|[,;\\s])${key}\\s*=\\s*(\\d+(?:\\.\\d+)?)`, "i").exec(content);
    if (!match) return null;
    const number = Math.round(Number(match[1]));
    return number > 0 ? number : null;
  };
  return { width: value("width"), height: value("height") };
};

/**
 * The same elements in a later text of the screen, wherever they stand there now: a selection
 * stands while an agent writes around it and while another person moves it. An element that is gone
 * has no answer; none is guessed.
 */
export const followNodes = (
  before: ScreenTree,
  after: ScreenTree,
  nodes: ReadonlyArray<NodeId>,
): ReadonlyMap<NodeId, NodeId> => followTrees(before, after, nodes);

/** The element's own text in the file, indented as its first line stands. */
export const nodeSource = (text: string, tree: ScreenTree, node: NodeId): string => {
  const found = tree.nodes.get(node);
  if (!found) return "";
  const lineStart = text.lastIndexOf("\n", found.range[0] - 1) + 1;
  const before = text.slice(lineStart, found.range[0]);
  const indent = /^\s*$/.test(before) ? before : "";
  return indent + text.slice(found.range[0], found.range[1]);
};

/** The lines it stands on, from 1, for a message to an agent. */
export const nodeLines = (
  text: string,
  tree: ScreenTree,
  node: NodeId,
): readonly [first: number, last: number] => {
  const found = tree.nodes.get(node);
  if (!found) return [0, 0];
  const first = lineOf(text, found.range[0]);
  const last = lineOf(text, Math.max(found.range[0], found.range[1] - 1));
  return [first, last];
};

const lineOf = (text: string, offset: number) => {
  let line = 1;
  let at = text.indexOf("\n");
  while (at !== -1 && at < offset) {
    line++;
    at = text.indexOf("\n", at + 1);
  }
  return line;
};

/** What an element is, for finding it again: its tag, its attributes and its words. */
const keyOf = (node: ScreenNode) =>
  `${node.tag}\u0000${[...node.attributes]
    .map(([name, value]) => `${name}=${value}`)
    .toSorted()
    .join("\u0001")}\u0000${node.text ?? ""}`;

/** Its start tag as it reads: its tag and its attributes, without what it holds. */
const startOf = (node: ScreenNode) => keyOf({ ...node, text: null });

/**
 * Pairs equal keys of two sequences in order, as patience diff does: the common ends first, then
 * keys that stand once on each side as anchors (their longest run in order), then the gaps
 * between anchors the same way.
 */
const matchKeys = (
  a: ReadonlyArray<string>,
  b: ReadonlyArray<string>,
  out: Map<number, number>,
  range: { aFrom: number; aTo: number; bFrom: number; bTo: number },
) => {
  let { aFrom, aTo, bFrom, bTo } = range;
  while (aFrom < aTo && bFrom < bTo && a[aFrom] === b[bFrom]) out.set(aFrom++, bFrom++);
  while (aFrom < aTo && bFrom < bTo && a[aTo - 1] === b[bTo - 1]) out.set(--aTo, --bTo);
  if (aFrom >= aTo || bFrom >= bTo) return;
  const count = (keys: ReadonlyArray<string>, from: number, to: number) => {
    const seen = new Map<string, number>();
    for (let index = from; index < to; index++) {
      const key = keys[index]!;
      seen.set(key, seen.has(key) ? -1 : index);
    }
    return seen;
  };
  const inA = count(a, aFrom, aTo);
  const inB = count(b, bFrom, bTo);
  const candidates: Array<[number, number]> = [];
  for (const [key, at] of inA) {
    const there = inB.get(key);
    if (at >= 0 && there !== undefined && there >= 0) candidates.push([at, there]);
  }
  candidates.sort((x, y) => x[0] - y[0]);
  // The longest run whose places in b rise too.
  const tails: number[] = [];
  const previous: number[] = [];
  for (let index = 0; index < candidates.length; index++) {
    const value = candidates[index]![1];
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (candidates[tails[middle]!]![1] < value) low = middle + 1;
      else high = middle;
    }
    previous[index] = low > 0 ? tails[low - 1]! : -1;
    tails[low] = index;
  }
  const anchors: Array<[number, number]> = [];
  for (let at = tails.at(-1) ?? -1; at >= 0; at = previous[at]!) anchors.unshift(candidates[at]!);
  if (anchors.length === 0) return;
  let lastA = aFrom;
  let lastB = bFrom;
  for (const [atA, atB] of anchors) {
    matchKeys(a, b, out, { aFrom: lastA, aTo: atA, bFrom: lastB, bTo: atB });
    out.set(atA, atB);
    lastA = atA + 1;
    lastB = atB + 1;
  }
  matchKeys(a, b, out, { aFrom: lastA, aTo, bFrom: lastB, bTo });
};

/** Each element with all it holds as one number, the same for the same; and how many that is. */
const wholesOf = (
  tree: ScreenTree,
  keys: ReadonlyArray<string>,
  indexOf: ReadonlyMap<NodeId, number>,
  numbers: Map<string, number>,
) => {
  const nodes = [...tree.nodes.values()];
  const wholes: number[] = [];
  const sizes: number[] = [];
  const once = new Map<number, number | null>();
  // A child stands after its parent: from the last, what an element holds is known before it is.
  for (let at = nodes.length - 1; at >= 0; at--) {
    const inside = nodes[at]!.children.map((child) => indexOf.get(child)!);
    const read = `${keys[at]!}\u0002${inside.map((child) => wholes[child]).join()}`;
    const whole = numbers.get(read) ?? numbers.size;
    numbers.set(read, whole);
    wholes[at] = whole;
    sizes[at] = inside.reduce((sum, child) => sum + sizes[child]!, 1);
    once.set(whole, once.has(whole) ? null : at);
  }
  return { wholes, sizes, once };
};

/**
 * A name the canvas gives what nobody named: a drawn shape, a joined one (`JOIN_WORDS`), an element
 * of a component by its kind (`Text 2`). Two of them are no more one thing than two boxes are.
 */
const CANVAS_NAME =
  /^(?:Rectangle|Ellipse|Frame|Polygon|Star|Union|Subtraction|Intersection|Exclusion|Text|Link|Picture|Button|Item|Box)(?: \d+)?$/u;

/**
 * What an element is by its writer's word, wherever it stands: its tag and the name its writer gave
 * it (`data-name`), never one the canvas gives (`CANVAS_NAME`); null where it has none.
 */
export const writerKeyOf = (node: ScreenNode): string | null => {
  const name = node.attributes.get("data-name");
  return name === undefined || CANVAS_NAME.test(name) ? null : `${node.tag}\u0000${name}`;
};

/**
 * Which element of `after` each of `before` is, by what it is and holds, never by its place alone:
 * what reads like nothing else is itself wherever it stands now; the rest in order between those; a
 * box is the one that holds what it held. `inOrder`: the pairs that did not move.
 */
const pairTrees = (before: ScreenTree, after: ScreenTree) => {
  const [a, b] = [[...before.nodes.values()], [...after.nodes.values()]];
  const indexOfA = new Map(a.map((node, index) => [node.id, index]));
  const indexOfB = new Map(b.map((node, index) => [node.id, index]));
  const [keysA, keysB] = [a.map(keyOf), b.map(keyOf)];
  const numbers = new Map<string, number>();
  const mine = wholesOf(before, keysA, indexOfA, numbers);
  const theirs = wholesOf(after, keysB, indexOfB, numbers);
  const whole = new Map<number, number>();
  for (let at = 1; at < a.length; at++) {
    const there = theirs.once.get(mine.wholes[at]!);
    if (there == null || mine.once.get(mine.wholes[at]!) !== at) continue;
    for (const last = at + mine.sizes[at]! - 1, by = there - at; ; at++) {
      whole.set(at, at + by);
      // One of its kind on each side: where neither moved, the rest is found between them.
      keysA[at] = keysB[at + by] = `\u0002${String(at)}`;
      if (at === last) break;
    }
  }
  const inOrder = new Map<number, number>();
  matchKeys(keysA, keysB, inOrder, { aFrom: 1, aTo: a.length, bFrom: 1, bTo: b.length });
  const count = (keys: ReadonlyArray<string>) => {
    const counted = new Map<string, number>();
    for (const key of keys) counted.set(key, (counted.get(key) ?? 0) + 1);
    return counted;
  };
  const found = new Map([[0, 0], ...inOrder, ...whole]);
  // An element written with the start tag (tag and attributes) it was read with is that element:
  // nothing of its look is said changed, and a box taken out from inside it dissolves, never takes
  // its place. Of those not found yet, one whose start tag stands once on each side is itself
  // wherever it stands and whatever it holds; a box found with its start tag is taken below only by
  // another of that start tag, by what it holds (two alike to likeness).
  const [startsA, startsB] = [a.map(startOf), b.map(startOf)];
  const foundB = new Set(found.values());
  const [onceA, onceB] = [
    count(startsA.filter((_, at) => !found.has(at))),
    count(startsB.filter((_, at) => !foundB.has(at))),
  ];
  const readAt = new Map(startsA.flatMap((start, at) => (found.has(at) ? [] : [[start, at]])));
  const pinned = new Map<number, number>();
  for (let at = 1; at < b.length; at++)
    if (!foundB.has(at) && onceA.get(startsB[at]!) === 1 && onceB.get(startsB[at]!) === 1)
      pinned.set(readAt.get(startsB[at]!)!, at);
  const pairs = new Map([...found, ...pinned]);

  const of = new Map([...pairs].map(([one, two]) => [two, one]));
  // An element its writer named (`data-name`, never one the canvas gives what it draws) is the one
  // of that tag and name, wherever it stands now and whatever it holds: a section written again
  // inside a new form is that section changed. A name that stands once on the whole page on each
  // side, its holder standing still; one that repeats, only among the children of a holder found on
  // both sides, once there on each side. One whose holder went goes with it: a card taken out and
  // another made never pass a colour from one Title to the other.
  {
    const [namesA, namesB] = [a.map(writerKeyOf), b.map(writerKeyOf)];
    const [wholeA, wholeB] = [
      count(namesA.flatMap((x) => x ?? [])),
      count(namesB.flatMap((x) => x ?? [])),
    ];
    const among = (
      names: ReadonlyArray<string | null>,
      indexOf: ReadonlyMap<NodeId, number>,
      node: ScreenNode,
      name: string,
    ) =>
      node.children
        .filter((child) => names[indexOf.get(child)!] === name)
        .map((child) => indexOf.get(child)!);
    for (let moved = true; moved;) {
      moved = false;
      for (let at = 1; at < b.length; at++) {
        const name = namesB[at] ?? null;
        if (name === null || of.has(at)) continue;
        const holderB = b[at]!.parent === null ? undefined : indexOfB.get(b[at]!.parent!);
        let one: number | undefined;
        if (wholeA.get(name) === 1 && wholeB.get(name) === 1) {
          one = namesA.indexOf(name);
          const holderA = a[one]!.parent;
          if (holderA === null || !pairs.has(indexOfA.get(holderA)!)) one = undefined;
        } else if (holderB !== undefined && of.has(holderB)) {
          const [inA, inB] = [
            among(namesA, indexOfA, a[of.get(holderB)!]!, name),
            among(namesB, indexOfB, b[holderB]!, name),
          ];
          if (inA.length === 1 && inB.length === 1) one = inA[0];
        }
        if (one === undefined || pairs.has(one)) continue;
        pairs.set(one, at);
        of.set(at, one);
        moved = true;
      }
    }
  }
  /** Whether what holds a written box now was read with its start tag: another takes it only so. */
  const asRead = (box: number) => {
    const holder = of.get(box);
    return holder !== undefined && startsA[holder] === startsB[box];
  };
  const [manyA, manyB] = [count(keysA), count(keysB)];
  const holds = new Map<number, number>();
  for (let at = a.length - 1; at > 0; at--) {
    const { children, tag } = a[at]!;
    if (whole.has(at) || children.length === 0) continue;
    const now = new Map<number, number>();
    for (const child of children) {
      const there = pairs.get(indexOfA.get(child)!);
      const box = there === undefined ? null : b[there]!.parent;
      if (box !== null) now.set(indexOfB.get(box)!, (now.get(indexOfB.get(box)!) ?? 0) + 1);
    }
    const [best] = [...now]
      .filter(
        ([box, held]) =>
          b[box]!.tag === tag &&
          held > (holds.get(box) ?? 0) &&
          (startsA[at] === startsB[box] || !asRead(box)),
      )
      .toSorted((one, two) => two[1] - one[1]);
    const there = pairs.get(at);
    if (best !== undefined) {
      const [box, held] = best;
      const other = of.get(box);
      if (other !== undefined && other !== at) pairs.delete(other);
      if (there !== undefined && there !== box) of.delete(there);
      pairs.set(at, box);
      of.set(box, at);
      holds.set(box, held);
    } else if (
      there !== undefined &&
      (holds.has(there) || manyA.get(keysA[at]!) !== manyB.get(keysB[there]!))
    ) {
      // One of its look came or went, and nothing it holds says which: no answer, none guessed.
      pairs.delete(at);
      if (of.get(there) === at) of.delete(there);
    }
  }
  for (const [one, two] of inOrder) if (pairs.get(one) !== two) inOrder.delete(one);
  return { a, b, indexOfA, pairs, inOrder: inOrder.set(0, 0) };
};

const followTrees = (
  before: ScreenTree,
  after: ScreenTree,
  nodes: ReadonlyArray<NodeId>,
): ReadonlyMap<NodeId, NodeId> => {
  const { a, b, indexOfA, pairs, inOrder } = pairTrees(before, after);
  const matchedB = new Set(pairs.values());
  const mapped = (id: NodeId | null) => {
    if (id === null) return null;
    const at = pairs.get(indexOfA.get(id)!);
    return at === undefined ? null : b[at]!.id;
  };

  const found = new Map<NodeId, NodeId>();
  for (const id of nodes) {
    const index = indexOfA.get(id);
    if (index === undefined) continue;
    const exact = pairs.get(index);
    if (exact !== undefined) {
      found.set(id, b[exact]!.id);
      continue;
    }
    // Changed in place (its class, its words): the one element of its tag and parent between the
    // same two neighbours, or the one at the same place among as many such elements, where it keeps
    // something of its own (`kept`); another written in its place is another thing. Else none.
    let lowA = index - 1;
    while (lowA > 0 && !inOrder.has(lowA)) lowA--;
    let highA = index + 1;
    while (highA < a.length && !inOrder.has(highA)) highA++;
    const lowB = inOrder.get(lowA)!;
    const highB = highA < a.length ? inOrder.get(highA)! : b.length;
    const node = a[index]!;
    const parent = mapped(node.parent);
    if (parent === null) continue;
    const alike = (candidate: ScreenNode) => candidate.tag === node.tag;
    const fromA = a
      .slice(lowA + 1, highA)
      .filter(
        (candidate) =>
          alike(candidate) &&
          !pairs.has(indexOfA.get(candidate.id)!) &&
          mapped(candidate.parent) === parent,
      );
    const fromB = b
      .slice(lowB + 1, highB)
      .map((candidate, offset) => ({ candidate, at: lowB + 1 + offset }))
      .filter(
        ({ candidate, at }) => !matchedB.has(at) && alike(candidate) && candidate.parent === parent,
      );
    if (fromA.length !== fromB.length) continue;
    const { candidate } = fromB[fromA.indexOf(node)]!;
    if (kept(node, candidate)) found.set(id, candidate.id);
  }
  return found;
};

/** Its attributes but its look (`class`, `style`): an id, a name, a link, a picture's file. */
const own = (node: ScreenNode) =>
  [...node.attributes].filter(([name]) => name !== "class" && name !== "style");
const wordsOfNode = (node: ScreenNode) =>
  new Set((node.text ?? "").toLowerCase().split(/\s+/u).filter(Boolean));
const classesOf = (node: ScreenNode) =>
  new Set((node.attributes.get("class") ?? "").split(/\s+/u).filter(Boolean));

const empty = (node: ScreenNode) =>
  node.children.length === 0 && node.text === null && own(node).length === 0;

/**
 * Whether what stands in an element's place is that element changed, not another written there:
 * it keeps a word of its own, its look (all its classes), or an attribute of its own; or neither
 * holds anything nor says anything of its own but its look (an empty box, moved or restyled).
 */
const kept = (a: ScreenNode, b: ScreenNode) => {
  const words = wordsOfNode(b);
  if ([...wordsOfNode(a)].some((word) => words.has(word))) return true;
  const [look, now] = [classesOf(a), classesOf(b)];
  if (look.size === now.size && [...look].every((name) => now.has(name))) return true;
  if (own(a).some(([name, value]) => b.attributes.get(name) === value)) return true;
  return empty(a) && empty(b);
};
