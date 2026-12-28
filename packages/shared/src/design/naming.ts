/**
 * What a design's elements are called and how a list of them reads: the one name every surface
 * gives an element (the layers, the pointing chip, the inspector's head, a menu), the kind its mark
 * draws, and which elements a list leaves out because they are nothing a person would point at.
 *
 * Everything here is read from the file alone: an element's tag, its attributes, its classes as
 * they apply on a screen of its width, and what it holds. Nothing is stored and nothing measured,
 * so a name is the same wherever it is asked for, before a screen has drawn too.
 */
import { isJoinedOutline, JOIN_WORDS, joinKindOf } from "./joined.ts";
import type {
  DrawnMark,
  Layer,
  LayerFlow,
  LayerKind,
  Folded,
  NodeId,
  ScreenNode,
  ScreenTree,
} from "./model.ts";

// ── Words ──────────────────────────────────────────────────────────────────────────────────────

/** A component's or an anchor's name as words: `product-card` reads "Product card". */
export const partWords = (name: string): string => {
  const words = name
    .replace(/[-_]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  return words === "" ? name : `${words[0]!.toUpperCase()}${words.slice(1)}`;
};

/** The longest name an element takes from words, cut at a word with "…" after it. */
const NAME_LENGTH = 40;

const cutWords = (words: string): string => {
  const line = words.replace(/\s+/g, " ").trim();
  if (line.length <= NAME_LENGTH) return line;
  const cut = line.slice(0, NAME_LENGTH + 1);
  const atWord = cut.lastIndexOf(" ");
  return `${(atWord > NAME_LENGTH / 2 ? cut.slice(0, atWord) : cut.slice(0, NAME_LENGTH)).replace(/[\s,.;:·–-]+$/u, "")}…`;
};

// ── Classes as they apply ──────────────────────────────────────────────────────────────────────

/** Tailwind's own breakpoints, in px. A theme that renames them is read as if it had not. */
const BREAKPOINTS: Readonly<Record<string, number>> = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  "2xl": 1536,
};

/** `md:hover:pl-4` as its variants and its utility; a colon inside brackets is the value's own. */
const splitClass = (token: string): { variants: ReadonlyArray<string>; utility: string } => {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let index = 0; index < token.length; index++) {
    const char = token[index];
    if (char === "[" || char === "(") depth++;
    else if (char === "]" || char === ")") depth--;
    else if (char === ":" && depth === 0) {
      parts.push(token.slice(from, index));
      from = index + 1;
    }
  }
  return { variants: parts, utility: token.slice(from).replace(/^!|!$/g, "") };
};

/** How strongly a width variant applies on a screen this wide; null when it does not. */
const widthStrength = (variant: string, width: number): number | null => {
  const max = variant.startsWith("max-");
  const name = max ? variant.slice(4) : variant.startsWith("min-") ? variant.slice(4) : variant;
  const px = BREAKPOINTS[name] ?? Number(/^\[(\d+(?:\.\d+)?)px\]$/u.exec(name)?.[1] ?? Number.NaN);
  if (Number.isNaN(px)) return null;
  if (max ? width >= px : width < px) return null;
  return max ? 100_000 - px : 200_000 + px;
};

/**
 * The classes of an element that apply at rest on a screen this wide, the weakest first: a later
 * one wins. `hover:`, `dark:` and every other state's classes never apply.
 */
const classesAt = (node: ScreenNode, width: number): ReadonlyArray<string> => {
  const known = appliedClasses.get(node);
  if (known !== undefined && known.width === width) return known.classes;
  const classes = readClassesAt(node, width);
  appliedClasses.set(node, { width, classes });
  return classes;
};

/** Read once per element: a name asks for them many times over. */
const appliedClasses = new WeakMap<
  ScreenNode,
  { readonly width: number; readonly classes: ReadonlyArray<string> }
>();

const readClassesAt = (node: ScreenNode, width: number): ReadonlyArray<string> => {
  const found: Array<{ utility: string; strength: number; at: number }> = [];
  const tokens = (node.attributes.get("class") ?? "").split(/\s+/);
  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at]!;
    if (token === "") continue;
    const { variants, utility } = splitClass(token);
    let strength: number | null = 0;
    for (const variant of variants) {
      const own = widthStrength(variant, width);
      strength = own === null || strength === null ? null : Math.max(strength, own);
    }
    if (strength !== null) found.push({ utility, strength, at });
  }
  return found
    .toSorted((a, b) => a.strength - b.strength || a.at - b.at)
    .map((each) => each.utility);
};

/** One property of an element's own `style` attribute, as written. */
const inlineStyle = (node: ScreenNode, property: string): string | null => {
  const style = node.attributes.get("style");
  if (!style) return null;
  const match = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, "iu").exec(style);
  return match ? match[1]!.trim().toLowerCase() : null;
};

const lastOf = (classes: ReadonlyArray<string>, among: ReadonlySet<string>): string | null =>
  classes.findLast((utility) => among.has(utility)) ?? null;

const DISPLAYS = new Set([
  "flex",
  "inline-flex",
  "grid",
  "inline-grid",
  "block",
  "inline-block",
  "inline",
  "hidden",
  "contents",
  "table",
  "flow-root",
]);
const DIRECTIONS = new Set(["flex-row", "flex-row-reverse", "flex-col", "flex-col-reverse"]);
const WRAPS = new Set(["flex-wrap", "flex-wrap-reverse", "flex-nowrap"]);
const POSITIONS = new Set(["static", "relative", "absolute", "fixed", "sticky"]);

/** What an element's own classes and style say of its layout on a screen this wide. */
interface LayerLayout {
  /** null: plain flow, one thing under the other as a document does. */
  readonly flow: LayerFlow | null;
  /** Placed by itself (`absolute`, `fixed`), out of its parent's flow. */
  readonly absolute: boolean;
  /** Not drawn at this width: `hidden` by a class, or by its own `display: none`. */
  readonly undrawn: boolean;
}

const layoutOf = (node: ScreenNode, width: number): LayerLayout => {
  const classes = classesAt(node, width);
  const display = inlineStyle(node, "display") ?? lastOf(classes, DISPLAYS);
  const position = inlineStyle(node, "position") ?? lastOf(classes, POSITIONS);
  const flex = display === "flex" || display === "inline-flex";
  const direction = inlineStyle(node, "flex-direction") ?? lastOf(classes, DIRECTIONS);
  const wrap = inlineStyle(node, "flex-wrap") ?? lastOf(classes, WRAPS);
  return {
    flow:
      display === "grid" || display === "inline-grid"
        ? "grid"
        : !flex
          ? null
          : direction?.includes("col")
            ? "column"
            : wrap !== null && wrap !== "flex-nowrap" && wrap !== "nowrap"
              ? "wrap"
              : "row",
    absolute: position === "absolute" || position === "fixed",
    undrawn: display === "hidden" || display === "none" || classes.includes("sr-only"),
  };
};

const UNPAINTED =
  /^(?:bg-(?:transparent|none|clip-.*|origin-.*|fixed|local|scroll)|border-(?:0|none|transparent|collapse|separate|spacing-.*)|shadow-none|ring-0|outline-(?:none|hidden|0))$/u;
const PAINTED =
  /^(?:bg-|border(?:-|$)|shadow(?:-|$)|ring(?:-|$)|outline(?:-|$)|divide-|backdrop-)/u;

const paints = (utility: string) => PAINTED.test(utility) && !UNPAINTED.test(utility);

/**
 * Whether an element draws something of its own: a ground, an edge, a shadow; also one a prop's
 * value chooses (`data-[tone=moss]:bg-moss` on a component's card), painted for some value of it.
 */
const painted = (node: ScreenNode, width: number): boolean =>
  classesAt(node, width).some(paints) ||
  (node.attributes.get("class") ?? "").split(/\s+/u).some((token) => {
    const { variants, utility } = splitClass(token);
    return (
      variants.length > 0 && variants.every((one) => one.startsWith("data-")) && paints(utility)
    );
  }) ||
  /(?:^|;)\s*(?:background|border|box-shadow|outline)/iu.test(node.attributes.get("style") ?? "");

// ── Kinds ──────────────────────────────────────────────────────────────────────────────────────

const PICTURES = new Set(["img", "picture", "video", "canvas", "iframe", "image"]);
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const FIELDS = new Set(["input", "select", "textarea", "progress", "meter"]);
/** Elements that are text even with no words in them yet. */
const EMPTY_TEXT = new Set([
  "p",
  "label",
  "blockquote",
  "figcaption",
  "caption",
  "pre",
  "dt",
  "dd",
]);
/**
 * Whether an element emptied of its words is a text of its own (a heading, a paragraph, a label):
 * left so, it is nothing anyone can see or press. Any other element emptied stays what it draws.
 */
export const textWhenEmpty = (tag: string): boolean => HEADINGS.has(tag) || EMPTY_TEXT.has(tag);

/** What an SVG is drawn of: never a layer of the page, always inside its picture. */
const SVG_SHAPES: Readonly<Record<string, string>> = {
  path: "Path",
  rect: "Rectangle",
  circle: "Ellipse",
  ellipse: "Ellipse",
  line: "Line",
  polyline: "Shape",
  polygon: "Shape",
  g: "Group",
  use: "Symbol",
  defs: "Definitions",
  text: "Text",
  tspan: "Text",
};
const isSvgInside = (tag: string) =>
  tag in SVG_SHAPES ||
  /^(?:stop|mask|pattern|marker|symbol|filter|fe[a-z]+|clippath|lineargradient|radialgradient|textpath|foreignobject)$/iu.test(
    tag,
  );

/** What the tree gives a name to read with: every node, and the words an element shows. */
export interface NamingSource {
  readonly node: (id: NodeId) => ScreenNode | undefined;
  /** Every word inside an element, in reading order, white space run together. */
  readonly words: (node: ScreenNode) => string;
  /** Whether it holds words of its own, beside those of the elements inside it. */
  readonly ownWords: (node: ScreenNode) => boolean;
  readonly body: NodeId;
  /** The screen's width: which of an element's classes apply. */
  readonly width: number;
  /**
   * The first heading a component in use draws, its tag and words, which its instance holds no
   * element of: a section named by its first card's title keeps it when that card becomes a
   * component. Absent where components are not read.
   */
  readonly partHeading?: (node: ScreenNode) => PartHeading | null;
}

/** A heading as a name reads it: its tag (`h1` makes a hero) and its words. */
export interface PartHeading {
  readonly tag: string;
  readonly words: string;
}

/** On the element a mask is drawn from: its outline masks what stands after it in its group. */
export const MASK_ATTRIBUTE = "data-mask";

/**
 * A group masked by its first child, which stands unseen in it: the child names itself the mask
 * (`data-mask`, a text's or a drawing's outline), or the group carries a shape's or a picture's
 * outline as CSS (`[clip-path:…]`, `[mask-image:…]`) over an invisible first child.
 */
export const isMaskGroup = (
  node: ScreenNode,
  nodeOf: (id: NodeId) => ScreenNode | undefined,
): boolean => {
  const first = nodeOf(node.children[0] ?? "");
  if (first === undefined || node.children.length < 2) return false;
  if (first.attributes.has(MASK_ATTRIBUTE)) return true;
  return (
    /\[(?:mask-image|clip-path):/u.test(node.attributes.get("class") ?? "") &&
    /(?:^|\s)invisible(?:\s|$)/u.test(first.attributes.get("class") ?? "")
  );
};

/** The mask of a mask group: its first child. */
const isMask = (node: ScreenNode, source: NamingSource) => {
  const parent = node.parent === null ? undefined : source.node(node.parent);
  return parent !== undefined && parent.children[0] === node.id && isMaskGroup(parent, source.node);
};

const isPart = (node: ScreenNode) => node.tag.startsWith("x-") && node.tag.length > 2;
const role = (node: ScreenNode) => node.attributes.get("role")?.trim().toLowerCase() ?? "";

/**
 * A press: a button by its tag or role, or a link drawn as one, with a ground of its own and
 * padding around its words (`<a class="bg-brand px-4 py-2">Book a seat</a>`).
 */
const isButton = (node: ScreenNode, width: number) =>
  node.tag === "button" ||
  node.tag === "summary" ||
  role(node) === "button" ||
  (node.tag === "input" && /^(?:button|submit|reset)$/u.test(node.attributes.get("type") ?? "")) ||
  ((node.tag === "a" || role(node) === "link") && drawnAsButton(node, width));

const drawnAsButton = (node: ScreenNode, width: number) => {
  const classes = classesAt(node, width);
  return (
    classes.some((utility) => utility.startsWith("bg-") && !UNPAINTED.test(utility)) &&
    classes.some((utility) => /^p[xy]?-/u.test(utility))
  );
};

/** Tags that hold things, never words, whatever stands in them: a row of links is no sentence. */
const HOLDERS = new Set([
  "nav",
  "ul",
  "ol",
  "menu",
  "dl",
  "header",
  "footer",
  "main",
  "aside",
  "section",
  "article",
  "form",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "figure",
  "fieldset",
  "details",
]);

/**
 * An element that is words: it holds only words and the runs they are written in. Several runs
 * with no word between them (two stacked lines, links side by side) are things it holds instead.
 */
const isWords = (node: ScreenNode, source: NamingSource) =>
  !isPart(node) &&
  node.typable &&
  !isSvgInside(node.tag) &&
  source.words(node) !== "" &&
  (node.children.length === 0 ||
    (!HOLDERS.has(node.tag) && (node.children.length < 2 || source.ownWords(node))));

/** Words with something drawn among them (a headline with a mark in it): still a text. */
const holdsWords = (node: ScreenNode, source: NamingSource) =>
  !isPart(node) &&
  !HOLDERS.has(node.tag) &&
  !isSvgInside(node.tag) &&
  (HEADINGS.has(node.tag) || source.ownWords(node)) &&
  source.words(node) !== "";

/** An element with nothing in it. */
const isEmpty = (node: ScreenNode, source: NamingSource) =>
  node.children.length === 0 && source.words(node) === "";

const sizeOf = (node: ScreenNode, width: number): number | null => {
  for (const name of ["width", "height"]) {
    const value = Number(node.attributes.get(name));
    if (value > 0) return value;
  }
  for (const utility of classesAt(node, width)) {
    const match = /^(?:size|w|h)-(?:(\d+(?:\.\d+)?)|\[(\d+(?:\.\d+)?)px\])$/u.exec(utility);
    if (match) return match[1] !== undefined ? Number(match[1]) * 4 : Number(match[2]);
  }
  return null;
};

/** An SVG as small as a letter is an icon; a larger one is a drawing. */
const ICON_SIZE = 48;

/** Asked of an element once per reading: a container's name asks for the kinds of all it holds. */
const kinds = new WeakMap<ScreenNode, LayerKind>();
const foldedOnes = new WeakMap<ScreenNode, Folded>();

const kindIn = (node: ScreenNode, source: NamingSource): LayerKind => {
  let kind = kinds.get(node);
  if (kind === undefined) kinds.set(node, (kind = readKind(node, source)));
  return kind;
};

const readKind = (node: ScreenNode, source: NamingSource): LayerKind => {
  if (isMask(node, source)) return "mask";
  if (isPart(node)) return "component";
  // A joined shape is one shape, whatever it holds.
  if (joinKindOf(node) !== null) return "shape";
  if (node.tag === "svg") {
    const size = sizeOf(node, source.width);
    return size !== null && size <= ICON_SIZE ? "icon" : "picture";
  }
  if (PICTURES.has(node.tag) || role(node) === "img") return "picture";
  if (isSvgInside(node.tag))
    // A drawing's group stays a shape: a list drops no page element into a drawing.
    return node.tag === "line" ? "line" : node.tag === "text" ? "text" : "shape";
  if (isButton(node, source.width)) return "button";
  if (FIELDS.has(node.tag) || (node.tag === "label" && !node.typable)) return "field";
  if (node.tag === "a" || role(node) === "link") return "link";
  if (node.tag === "hr") return "line";
  if (isWords(node, source) || holdsWords(node, source)) {
    return HEADINGS.has(node.tag) ? "heading" : "text";
  }
  if (isEmpty(node, source)) {
    if (HEADINGS.has(node.tag)) return "heading";
    if (EMPTY_TEXT.has(node.tag)) return "text";
    return shapeOf(node, source.width) === "Line" ? "line" : "shape";
  }
  if (node.tag === "table") return "table";
  return faceLayout(node, source) ?? "group";
};

/** An empty element as the shape it draws. */
const shapeOf = (node: ScreenNode, width: number): string => {
  const classes = classesAt(node, width);
  const thin = classes.some((utility) => /^(?:h|w)-(?:px|0\.5|\[[12]px\])$/u.test(utility));
  const edgeOnly =
    classes.some((utility) => /^border-[tblrxy](?:-|$)/u.test(utility)) &&
    !classes.some((utility) => utility.startsWith("bg-"));
  if (thin || edgeOnly) return "Line";
  if (!painted(node, width)) return "Spacer";
  // Half of each side is an ellipse; a full radius on a square box is a circle.
  return classes.includes("rounded-[50%]") || classes.includes("rounded-full")
    ? "Ellipse"
    : "Rectangle";
};

// ── What a list leaves out ─────────────────────────────────────────────────────────────────────

/** Containers that are nothing by their tag: only a name, paint or a place makes them something. */
const PLAIN = new Set(["div", "span", "li"]);
/** A list around the only content of its parent says nothing its parent does not. */
const PLAIN_INSIDE = new Set(["div", "span", "ul", "ol", "menu"]);

const givenName = (node: ScreenNode): string | null => {
  const named = node.attributes.get("data-name")?.trim();
  return named ? named : null;
};

/** A container with nothing of its own: no name, no paint, no place, no words. */
const plain = (node: ScreenNode, source: NamingSource, among: ReadonlySet<string>) =>
  among.has(node.tag) &&
  node.id !== source.body &&
  node.children.length > 0 &&
  givenName(node) === null &&
  !node.attributes.has("aria-label") &&
  anchorName(node) === null &&
  role(node) === "" &&
  !isWords(node, source) &&
  !painted(node, source.width) &&
  !layoutOf(node, source.width).absolute &&
  !isMaskGroup(node, source.node);

/** Around one element and nothing else: a list shows the element in its place. */
const foldsIntoChild = (node: ScreenNode, source: NamingSource) =>
  node.children.length === 1 && plain(node, source, PLAIN);

/**
 * The only content of the element a list shows above it, which is something by itself (a header's
 * inner row): a list shows what it holds straight under that element.
 */
const foldsIntoParent = (node: ScreenNode, source: NamingSource) => {
  if (!plain(node, source, PLAIN_INSIDE)) return false;
  let above = node.parent === null ? undefined : source.node(node.parent);
  while (above !== undefined && foldsIntoChild(above, source)) {
    above = above.parent === null ? undefined : source.node(above.parent);
  }
  return above !== undefined && above.children.length === 1;
};

/** What in a drawing defines or runs inside another shape: never a layer of its own. */
const DEFINING =
  /^(?:defs|stop|mask|pattern|marker|symbol|filter|fe[a-z]+|clippath|lineargradient|radialgradient|title|desc|metadata|style|tspan|textpath)$/iu;
const namingDrawings = new WeakMap<ScreenNode, boolean>();
/** Whether a drawing names its parts (a dropped SVG's own: Hills, Sun, Mark). */
const namesItsParts = (svg: ScreenNode, source: NamingSource): boolean => {
  let known = namingDrawings.get(svg);
  if (known === undefined) {
    const named = (node: ScreenNode): boolean =>
      node.children.some((id) => {
        const child = source.node(id);
        return child !== undefined && (givenName(child) !== null || named(child));
      });
    known = named(svg);
    namingDrawings.set(svg, known);
  }
  return known;
};
/**
 * A shape of a drawing that names its parts, outside what defines: a layer of its own, as a
 * drawing tool lists it. In a drawing with no names (an icon) every shape is its picture's.
 */
const isDrawnPart = (node: ScreenNode, source: NamingSource): boolean => {
  // A joined shape's outline is the shape itself: its parts are its rows.
  if (isJoinedOutline(node)) return false;
  const parent = node.parent === null ? undefined : source.node(node.parent);
  if (joinKindOf(parent) !== null) return true;
  for (let at: ScreenNode | undefined = node; at !== undefined;) {
    if (at.tag === "svg") return namesItsParts(at, source);
    if (DEFINING.test(at.tag)) return false;
    at = at.parent === null ? undefined : source.node(at.parent);
  }
  return false;
};

/** A run inside words, or a shape inside an SVG: part of its text or its picture. */
const isInside = (node: ScreenNode, source: NamingSource) => {
  if (isSvgInside(node.tag)) return !isDrawnPart(node, source);
  const parent = node.parent === null ? undefined : source.node(node.parent);
  return parent !== undefined && parent.id !== source.body && isWords(parent, source);
};

const foldedIn = (node: ScreenNode, source: NamingSource): Folded => {
  let out = foldedOnes.get(node);
  if (out === undefined) {
    out = isInside(node, source)
      ? "inside"
      : foldsIntoChild(node, source) || foldsIntoParent(node, source)
        ? "wrapper"
        : null;
    foldedOnes.set(node, out);
  }
  return out;
};

/** What a list shows under an element: its children, seen through the wrappers it leaves out. */
const shownUnder = (node: ScreenNode, source: NamingSource): ReadonlyArray<ScreenNode> => {
  let shown = shownChildren.get(node);
  if (shown === undefined) {
    shown = node.children.flatMap((id) => {
      const child = source.node(id);
      if (child === undefined) return [];
      const out = foldedIn(child, source);
      return out === null ? [child] : out === "wrapper" ? shownUnder(child, source) : [];
    });
    shownChildren.set(node, shown);
  }
  return shown;
};
const shownChildren = new WeakMap<ScreenNode, ReadonlyArray<ScreenNode>>();

/** Which elements a list shows though it would leave them out, and whether it leaves any out. */
export interface LayerListing {
  /** The file as written: every wrapper, every run of a text, every shape of a picture. */
  readonly everything: boolean;
  /** Elements shown whatever they are, as one that is selected is. */
  readonly kept: ReadonlySet<NodeId>;
}

/** The rows under an element (the body: the screen's own), seen through what a list leaves out. */
export const layerChildren = (
  tree: ScreenTree,
  node: NodeId,
  listing: LayerListing,
): ReadonlyArray<NodeId> => {
  const found = tree.nodes.get(node);
  if (found === undefined) return [];
  if (listing.everything) return found.children;
  const under = (parent: ScreenNode): ReadonlyArray<NodeId> =>
    parent.children.flatMap((id) => {
      const child = tree.nodes.get(id);
      if (child === undefined) return [];
      if (listing.kept.has(id) || child.layer.folded === null) return [id];
      // A kept element inside a text or a picture still shows, under the row that holds it.
      return child.layer.folded === "wrapper" || listing.kept.size > 0 ? under(child) : [];
    });
  return under(found);
};

/** The row an element stands under: its nearest ancestor a list shows; null under the screen. */
export const layerParent = (
  tree: ScreenTree,
  node: NodeId,
  listing: LayerListing,
): NodeId | null => {
  let at = tree.nodes.get(node)?.parent ?? null;
  while (at !== null && at !== tree.body) {
    const found = tree.nodes.get(at);
    if (found === undefined) return null;
    if (listing.everything || listing.kept.has(at) || found.layer.folded === null) return at;
    at = found.parent;
  }
  return null;
};

/** The layout a row's mark draws: its own, or that of the inner wrapper shown as part of it. */
const faceLayout = (node: ScreenNode, source: NamingSource): LayerFlow | null => {
  const own = layoutOf(node, source.width).flow;
  if (own !== null || node.children.length !== 1) return own;
  const only = source.node(node.children[0]!);
  return only !== undefined && foldedIn(only, source) === "wrapper" && only.children.length > 1
    ? faceLayout(only, source)
    : null;
};

// ── Names ──────────────────────────────────────────────────────────────────────────────────────

const LANDMARKS: Readonly<Record<string, string>> = {
  nav: "Navigation",
  header: "Header",
  footer: "Footer",
  main: "Content",
  aside: "Sidebar",
  form: "Form",
  ul: "List",
  ol: "List",
  menu: "List",
  dl: "List",
  table: "Table",
  thead: "Head",
  tbody: "Rows",
  tfoot: "Foot",
  tr: "Row",
  td: "Cell",
  th: "Cell",
  figure: "Figure",
  figcaption: "Caption",
  blockquote: "Quote",
  details: "Details",
  dialog: "Dialog",
  fieldset: "Field group",
  address: "Address",
  hr: "Line",
  br: "Line break",
  video: "Video",
  canvas: "Canvas",
  iframe: "Embed",
  select: "Select",
  textarea: "Text area",
  progress: "Progress",
  meter: "Meter",
};

/** Parts of a page whose own word says more than a label an author gave them for a screen reader. */
const ROLE_NAMED = new Set(["nav", "header", "footer", "main"]);

const ROLES: Readonly<Record<string, string>> = {
  navigation: "Navigation",
  banner: "Header",
  contentinfo: "Footer",
  main: "Content",
  complementary: "Sidebar",
  search: "Search",
  form: "Form",
  list: "List",
  listitem: "Item",
  table: "Table",
  row: "Row",
  cell: "Cell",
  dialog: "Dialog",
  alertdialog: "Dialog",
  tablist: "Tabs",
  tab: "Tab",
  tabpanel: "Tab panel",
  toolbar: "Toolbar",
  menu: "Menu",
  menubar: "Menu",
  separator: "Line",
  alert: "Alert",
  status: "Status",
};

const INPUTS: Readonly<Record<string, string>> = {
  checkbox: "Checkbox",
  radio: "Radio",
  range: "Slider",
  file: "File",
  color: "Colour",
  date: "Date",
};

/**
 * Words as a component's card shows them: a prop's place (`{label}`) reads the prop's default, as
 * the card draws it, or the prop's own name where it has none. Only a component's file has props:
 * its template's attributes, which the tree reads as the body's.
 */
const propWords = (words: string, source: NamingSource): string => {
  if (!words.includes("{")) return words;
  const props = source.node(source.body)?.attributes;
  if (props === undefined) return words;
  return words.replace(/\{([\w-]+)\}/gu, (whole, name: string) => {
    const value = props.get(name);
    if (value === undefined) return whole;
    const first = value.split("|")[0]!.trim();
    return first === "" ? partWords(name) : first;
  });
};

/** A picture's file as its name: `assets/hero-2.png?v=3` reads "hero-2.png". */
const fileName = (address: string): string | null => {
  if (address === "" || address.startsWith("data:") || address.startsWith("blob:")) return null;
  const file = address
    .split(/[?#]/u)[0]!
    .split("/")
    .findLast((part) => part !== "");
  if (!file) return null;
  try {
    return decodeURIComponent(file);
  } catch {
    return file;
  }
};

/** Ids a framework or a habit puts on a page's outer boxes: no names. */
const SCAFFOLD_IDS = new Set([
  "root",
  "app",
  "main",
  "page",
  "wrapper",
  "container",
  "content",
  "layout",
]);

/** An `id` a person wrote as an anchor (`pricing`, `how-it-works`), never one a tool made. */
const anchorName = (node: ScreenNode): string | null => {
  const id = node.attributes.get("id")?.trim() ?? "";
  return /^[a-z][a-z]+(?:[-_][a-z]+)*$/iu.test(id) && !SCAFFOLD_IDS.has(id.toLowerCase())
    ? partWords(id)
    : null;
};

/** The first heading an element holds near its top, as its title. */
const headingIn = (node: ScreenNode, source: NamingSource, depth: number): PartHeading | null => {
  for (const id of node.children) {
    const child = source.node(id);
    if (child === undefined) continue;
    if (HEADINGS.has(child.tag) && source.words(child) !== "")
      return { tag: child.tag, words: propWords(source.words(child), source) };
    if (isPart(child)) {
      const drawn = source.partHeading?.(child) ?? null;
      if (drawn !== null) return drawn;
      continue;
    }
    const deeper = depth > 1 ? headingIn(child, source, depth - 1) : null;
    if (deeper !== null) return deeper;
  }
  return null;
};

const classSets = new WeakMap<ScreenNode, ReadonlySet<string>>();
const classSet = (node: ScreenNode): ReadonlySet<string> => {
  let set = classSets.get(node);
  if (set === undefined) {
    set = new Set((node.attributes.get("class") ?? "").split(/\s+/).filter(Boolean));
    classSets.set(node, set);
  }
  return set;
};

/** Whether two elements are of one make: the same component, or the same tag in mostly the same classes. */
const alike = (a: ScreenNode, b: ScreenNode): boolean => {
  if (a.tag !== b.tag) return false;
  if (isPart(a)) return true;
  const classesA = classSet(a);
  const classesB = classSet(b);
  if (classesA.size === 0 && classesB.size === 0) return true;
  let shared = 0;
  for (const name of classesA) if (classesB.has(name)) shared++;
  return shared / Math.max(classesA.size, classesB.size) >= 0.6;
};

/** How deep a block's own headline may stand for the block to be the page's hero. */
const HERO_DEPTH = 4;
const TITLE_DEPTH = 3;

/** A container's name from what it holds and how it lays it out. */
const containerName = (node: ScreenNode, source: NamingSource): string => {
  const parent = node.parent === null ? undefined : source.node(node.parent);
  const top =
    parent !== undefined &&
    (parent.id === source.body || parent.tag === "main") &&
    node.tag !== "li";
  const sectioning = node.tag === "section" || node.tag === "article";
  if (sectioning || top) {
    const heading = headingIn(node, source, sectioning ? HERO_DEPTH : TITLE_DEPTH);
    if (heading?.tag === "h1") return "Hero";
    if (sectioning && heading !== null) return cutWords(heading.words);
  }
  const flow = faceLayout(node, source);
  const held = shownUnder(node, source);
  const heldKinds = held.map((child) => kindIn(child, source));
  if (held.length >= 2) {
    const pressed = heldKinds.filter((kind) => kind === "button").length;
    const linked = heldKinds.filter((kind) => kind === "link").length;
    const parts = held.filter(
      (child) => isPart(child) && /button|btn|link|cta/iu.test(child.tag),
    ).length;
    if (pressed + linked + parts === held.length) return pressed + parts > 0 ? "Buttons" : "Links";
    const containers = held.every(
      (child) => isPart(child) || (!isWords(child, source) && child.children.length > 0),
    );
    if (containers && held.every((child) => alike(child, held[0]!))) {
      return flow === "grid"
        ? `Grid of ${held.length}`
        : flow === "row" || flow === "wrap"
          ? `Row of ${held.length}`
          : "List";
    }
  }
  if (parent !== undefined && !top && node.tag !== "section") {
    const siblings = shownUnder(parent, source);
    if (
      siblings.length >= 2 &&
      siblings.includes(node) &&
      // One of the row made a component is still one of them: the others keep their name.
      siblings.every((each) => alike(each, node) || (isPart(each) && !isPart(node)))
    ) {
      return painted(node, source.width) ? "Card" : "Item";
    }
  }
  if (held.length > 0 && heldKinds.every((kind) => kind === "text" || kind === "heading")) {
    return "Text block";
  }
  if (node.tag === "article") return "Article";
  if (sectioning || top) return "Section";
  if (node.tag === "li") return "Item";
  return flow === "grid" ? "Grid" : flow === "column" ? "Column" : flow !== null ? "Row" : "Group";
};

/**
 * What every surface calls an element. In order: the name it was given (`data-name`), its
 * component, its words when it is words, a picture's alt or file, the part of a page its tag or
 * role makes it, the name an author gave it otherwise (`aria-label`, an anchor `id`), and for a
 * plain container what it holds and how: Hero, Buttons, Row of 3, Card, Text block. Never a tag,
 * and never the words inside a container run together.
 */
export const nameOf = (node: ScreenNode, source: NamingSource): string => {
  const given = givenName(node);
  if (given !== null) return given;
  if (isMaskGroup(node, source.node)) return "Mask group";
  if (isPart(node)) return partWords(node.tag.slice(2));
  const said = node.attributes.get("aria-label")?.trim();
  const label = said ? cutWords(said) : null;
  const words = propWords(source.words(node), source);

  const join = joinKindOf(node);
  if (join !== null) return label ?? JOIN_WORDS[join].name;
  if (node.tag === "svg") {
    return label ?? (kindIn(node, source) === "icon" ? "Icon" : "Drawing");
  }
  if (isSvgInside(node.tag)) {
    return (node.tag === "text" || node.tag === "tspan") && words !== ""
      ? cutWords(words)
      : (SVG_SHAPES[node.tag] ?? "Shape");
  }
  if (node.tag === "img" || node.tag === "image" || node.tag === "picture") {
    const alt = node.attributes.get("alt")?.trim();
    const file = fileName(node.attributes.get("src") ?? node.attributes.get("href") ?? "");
    return alt || label || file || "Picture";
  }
  if (node.tag === "input" && !isButton(node, source.width)) {
    const type = node.attributes.get("type") ?? "";
    return label ?? (INPUTS[type] || node.attributes.get("placeholder")?.trim() || "Field");
  }
  if (isWords(node, source) || holdsWords(node, source)) return cutWords(words);
  // A press, a link or a field with a mark beside its words is still called by its words.
  if (isButton(node, source.width) || node.tag === "a" || node.tag === "label") {
    if (label !== null) return label;
    if (words !== "" && words.length <= NAME_LENGTH) return words;
    if (isButton(node, source.width)) return "Button";
    if (node.tag === "label") return "Field";
    return node.children.length === 0 ? "Link" : containerName(node, source);
  }
  if (!ROLE_NAMED.has(node.tag)) {
    const named = ROLES[role(node)] ?? label ?? anchorName(node);
    if (named) return named;
  }
  if (node.tag in LANDMARKS) return LANDMARKS[node.tag]!;
  if (isEmpty(node, source)) {
    if (HEADINGS.has(node.tag)) return "Heading";
    if (EMPTY_TEXT.has(node.tag)) return "Text";
    if (node.tag === "li") return "Item";
    return shapeOf(node, source.width);
  }
  return containerName(node, source);
};

// ── A row ──────────────────────────────────────────────────────────────────────────────────────

/** What a list of the page shows of an element beside its name. */
/** A drawn thing's own mark: how a joined shape joins, what shape a shape is. */
const drawnMarkOf = (node: ScreenNode, kind: LayerKind, source: NamingSource): DrawnMark | null => {
  const join = joinKindOf(node);
  if (join !== null) return join;
  const shape = node.attributes.get("data-shape");
  if (shape === "star" || shape === "polygon") return shape;
  switch (node.tag) {
    case "rect":
      return "rectangle";
    case "circle":
    case "ellipse":
      return "ellipse";
    case "polygon":
      return "polygon";
    case "path":
      return isJoinedOutline(node) ? null : "path";
    case "svg": {
      // A drawing of one pen path is a path.
      const only = node.children.length === 1 ? source.node(node.children[0]!) : undefined;
      return only?.tag === "path" ? "path" : null;
    }
  }
  if (kind !== "shape") return null;
  return shapeOf(node, source.width) === "Ellipse" ? "ellipse" : "rectangle";
};

export const layerOf = (node: ScreenNode, source: NamingSource): Layer => {
  const layout = layoutOf(node, source.width);
  const kind = kindIn(node, source);
  const drawn = drawnMarkOf(node, kind, source);
  return {
    ...(drawn === null ? {} : { drawn }),
    kind,
    absolute: layout.absolute,
    undrawn: layout.undrawn,
    folded: foldedIn(node, source),
  };
};

/** The body's own: it is the screen, never a row. */
export const BODY_LAYER: Layer = { kind: "group", absolute: false, undrawn: false, folded: null };

// ── Screens ────────────────────────────────────────────────────────────────────────────────────

const DEVICES = /^(?:phone|mobile|tablet|desktop)$/iu;

/**
 * A name written as a file's (`order-placed-phone`, `home.html`) as words: "Order placed, phone",
 * "Home". The one rule for calling a screen by its file, where it has no title or none is known.
 */
export const fileWords = (file: string): string => {
  // A canvas's tail after its words (`rectangle--7f3k.html`, `freeScreenFile`) is no word.
  const name = file
    .replace(/^.*\//u, "")
    .replace(/\.html?$/iu, "")
    .replace(/--[a-z0-9]{4}(?![a-z0-9])/gu, "");
  const words = name.split(/[-_.\s]+/u).filter((word) => word !== "");
  const device = words.length > 1 && DEVICES.test(words.at(-1)!) ? words.pop()! : null;
  const said = partWords(words.join(" ").toLowerCase());
  return device === null ? said : `${said}, ${device.toLowerCase()}`;
};

/**
 * What each screen of a design is called wherever screens are listed side by side (the canvas,
 * the layers, a reply, a mention): its title, the one its Name field edits; a screen with no title
 * is called by its file.
 */
export const screenNames = (
  screens: ReadonlyArray<{ readonly file: string; readonly title: string }>,
): ReadonlyMap<string, string> =>
  new Map(
    screens.map((screen) => {
      const title = screen.title.trim();
      if (title !== "") return [screen.file, title];
      return [screen.file, /^index\.html?$/iu.test(screen.file) ? "Home" : fileWords(screen.file)];
    }),
  );

/**
 * What a copy of a screen is called: the screen's name with the next free number (`Board`, then
 * `Board 2`, `Board 3`); a copy of a numbered one counts on from it (`Board 2` gives `Board 3`).
 * `taken` are the names the design's screens already have.
 */
export const copyName = (name: string, taken: ReadonlySet<string>): string => {
  const numbered = /^(.*\S) (\d+)$/u.exec(name);
  const base = numbered?.[1] ?? name;
  for (let n = numbered ? Number(numbered[2]) + 1 : 2; ; n += 1) {
    const candidate = `${base} ${String(n)}`;
    if (!taken.has(candidate)) return candidate;
  }
};

/**
 * A component's card as every surface reads it: titled by the component's name, which its file
 * names, and its root (the one element its template holds) called by that name too, never by the
 * prop place a heading in it shows (`{name}`).
 */
export const titledCard = (file: string, tree: ScreenTree): ScreenTree => {
  const title = partWords(file.slice(file.lastIndexOf("/") + 1).replace(/\.html?$/iu, ""));
  const head = { ...tree.head, title };
  const body = tree.nodes.get(tree.body);
  const root = body?.children.length === 1 ? tree.nodes.get(body.children[0]!) : undefined;
  if (root === undefined) return { ...tree, head };
  const nodes = new Map(tree.nodes);
  nodes.set(root.id, { ...root, label: title });
  return { ...tree, head, nodes };
};
