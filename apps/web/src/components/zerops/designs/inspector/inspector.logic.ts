/**
 * What the design inspector shows for a selection and the edit each of its controls makes. Pure:
 * it reads the selected nodes, their measured boxes and styles and the design's variables, and
 * answers sections, values and `ScreenEdit`s. It holds nothing of the design.
 */
import { BROUGHT_ATTRIBUTE } from "@t3tools/shared/design/compose";
import { isJoinedOutline, joinKindOf } from "@t3tools/shared/design/joined";
import { partNameOf } from "@t3tools/shared/design/parts";
import { isTextStyleName } from "@t3tools/shared/design/textStyles";
import { themedValue } from "@t3tools/shared/design/tokens";
import type {
  Box,
  DesignPart,
  DesignToken,
  NodeId,
  ScreenEdit,
  ScreenHead,
  ScreenNode,
  ScreenTree,
} from "@t3tools/shared/design/model";

import { contrastOf, parseColor } from "~/components/ui/color.logic";

/** What the frame runtime measures for a selected element: `getComputedStyle` of these. */
export const INSPECTED_PROPERTIES = [
  "display",
  "position",
  "flex-direction",
  "flex-wrap",
  "flex-grow",
  "justify-content",
  "align-items",
  "align-self",
  "justify-items",
  "row-gap",
  "column-gap",
  "grid-template-columns",
  "width",
  "height",
  "left",
  "top",
  "rotate",
  "aspect-ratio",
  "scale",
  "transform-origin",
  "margin-left",
  "margin-right",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font-family",
  "font-weight",
  "font-size",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-transform",
  "text-decoration-line",
  "color",
  "background-color",
  "background-image",
  "background-size",
  "background-position",
  "background-repeat",
  "background-blend-mode",
  "object-fit",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-color",
  "border-top-style",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "box-shadow",
  "filter",
  "backdrop-filter",
  "opacity",
  "mix-blend-mode",
  "clip-path",
  "mask-image",
  "overflow",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "fill",
] as const;

export type InspectedProperty = (typeof INSPECTED_PROPERTIES)[number];

/** One selected element as the canvas measures it in its screen's frame. */
export interface InspectedElement {
  readonly node: ScreenNode;
  /** Where it stands in its screen, in CSS pixels from the screen's top left. */
  readonly box: Box;
  /** `getComputedStyle` of `INSPECTED_PROPERTIES`. */
  readonly computed: Readonly<Partial<Record<InspectedProperty, string>>>;
  /**
   * The values the file itself sets, as written (`var(--color-brand)`, `1.5rem`), from its
   * classes' rules and its `style`; a property the file leaves alone is missing.
   */
  readonly declared: Readonly<Partial<Record<string, string>>>;
  /** Its parent element, which decides what its size and place mean; null for the body. */
  readonly parent: {
    readonly box: Box;
    readonly display: string;
    readonly flexDirection: string;
    readonly alignItems: string;
    readonly position: string;
    /** Its computed `filter`: a mask group's shadow stands on its wrapper (`paint/masks.ts`). */
    readonly filter: string;
  } | null;
  /** The one colour behind its words, as the frame paints it; null behind a picture or a gradient. */
  readonly ground?: string | null;
}

export type InspectorSelection =
  | { readonly kind: "none" }
  /** A screen itself: its `<title>`, viewport and theme, and its body's look. */
  | {
      readonly kind: "screen";
      readonly head: ScreenHead;
      readonly body: InspectedElement;
      /** The screen's tree: what its body holds. */
      readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
    }
  /** A component's own card: its props are its template's attributes, its slots its `<slot>`s. */
  | {
      readonly kind: "component";
      readonly part: DesignPart;
      readonly template: ScreenNode;
      /** Its file as it stands: what each prop is bound to. */
      readonly text: string;
    }
  | {
      readonly kind: "elements";
      readonly elements: ReadonlyArray<InspectedElement>;
      /** The screen's tree, for what fills an instance's slots. */
      readonly nodes: ReadonlyMap<NodeId, ScreenNode>;
      /** The component whose card they stand in, with its file's text: what each use may change. */
      readonly card: { readonly part: DesignPart; readonly text: string } | null;
    };

export type InspectorSectionId =
  | "screen"
  | "definition"
  | "uses"
  | "component"
  | "position"
  | "layout"
  | "type"
  | "fill"
  | "stroke"
  | "path"
  | "shape"
  | "effects"
  | "layer"
  /** The layout grids a page or one frame is drawn to. */
  | "grid";

/** Elements that hold no children of their own. */
const VOID = new Set([
  "img",
  "input",
  "br",
  "hr",
  "video",
  "iframe",
  "svg",
  "textarea",
  "select",
  "canvas",
]);
/** Elements whose words are what they are for. */
const WORDS = new Set([
  "p",
  "span",
  "a",
  "button",
  "label",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "em",
  "small",
  "blockquote",
  "figcaption",
  "td",
  "th",
  "code",
  "input",
  "textarea",
]);

export const isInstance = (node: ScreenNode): boolean => node.tag.startsWith("x-");

/** The component an instance draws: `x-button` → `button`. */
export const partOf = (
  node: ScreenNode,
  parts: ReadonlyArray<DesignPart>,
): DesignPart | undefined =>
  isInstance(node) ? parts.find((part) => `x-${part.name}` === node.tag) : undefined;

/** Tags only a drawing (`<svg>`) holds, and the drawing itself: what its fill and stroke colour. */
const DRAWN = new Set([
  "svg",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "textpath",
  "g",
  "use",
]);
export const isDrawn = (tag: string) => DRAWN.has(tag.toLowerCase());

const isFlexOrGrid = (element: InspectedElement) =>
  /flex|grid/u.test(element.computed.display ?? "");

/**
 * Which sections show, in the one order learned once: each only where every selected element has
 * it, and where it stands first for every kind, so a place and a size are read at the same spot
 * from one selection to the next.
 */
export function inspectorSections(
  selection: InspectorSelection,
  parts: ReadonlyArray<DesignPart>,
  /**
   * In a phone's sheet a text's type comes before its place: words are what a thumb changes.
   * `drawn`: the screen is a page the canvas draws from the theme, whose look is the theme's own.
   */
  {
    wordsFirst = false,
    drawn = false,
  }: { readonly wordsFirst?: boolean; readonly drawn?: boolean } = {},
): ReadonlyArray<InspectorSectionId> {
  if (selection.kind === "none") return [];
  if (selection.kind === "screen") return drawn ? ["screen"] : ["screen", "layout", "fill", "grid"];
  if (selection.kind === "component") return ["definition"];
  const { elements } = selection;
  if (elements.length === 0) return [];
  const every = (test: (element: InspectedElement) => boolean) => elements.every(test);
  const first = elements[0]!.node.tag;
  // A joined shape's parts are unseen: where they stand and their own shape is all they have; the
  // look is the joined shape's.
  if (
    elements.every(
      (e) =>
        joinKindOf(selection.nodes.get(e.node.parent ?? "")) !== null && !isJoinedOutline(e.node),
    )
  ) {
    return ["position", "shape"];
  }
  const sections: InspectorSectionId[] = [];
  // One element of a component's own card: what of it each use may change comes first.
  if (selection.card !== null && elements.length === 1) sections.push("uses");
  if (every((e) => e.node.tag === first && partOf(e.node, parts) !== undefined)) {
    sections.push("component");
  }
  // A use's words are its component's: they are changed by going in. On the use itself a type set
  // reaches only the words that set nothing of their own, so a use offers no Type.
  const words = every(
    (e) => !isInstance(e.node) && (e.node.text !== null || WORDS.has(e.node.tag)),
  );
  if (words && wordsFirst) sections.push("type");
  sections.push("position");
  // A drawing's shapes lay nothing out: their places are the drawing's coordinates.
  const laysOut = (e: InspectedElement) =>
    isFlexOrGrid(e) ||
    (!VOID.has(e.node.tag) &&
      e.node.text === null &&
      (!isDrawn(e.node.tag) || e.node.tag === "svg"));
  if (every(laysOut)) {
    sections.push("layout");
  }
  if (words && !wordsFirst) sections.push("type");
  // A drawing and every shape and word in it are coloured by their own stroke and fill, not a
  // box's background and border: a circle's gradient and a word's white are its fill.
  if (every((e) => isDrawn(e.node.tag))) {
    sections.push("path", "effects", "layer");
  } else {
    sections.push("fill", "stroke", "effects", "layer");
  }
  // One frame that holds others may be drawn to a grid of its own, as a page is.
  if (elements.length === 1 && every(laysOut) && !every((e) => isDrawn(e.node.tag))) {
    sections.push("grid");
  }
  return sections;
}

/** The selected elements a section's edits go to: the body for a screen. */
export const targetsOf = (selection: InspectorSelection): ReadonlyArray<InspectedElement> =>
  selection.kind === "screen"
    ? [selection.body]
    : selection.kind === "elements"
      ? selection.elements
      : [];

/** The one value every element has, or null when they differ: the field says Mixed. */
export function sharedOf<T>(
  elements: ReadonlyArray<InspectedElement>,
  read: (element: InspectedElement) => T,
): T | null {
  const [first, ...rest] = elements;
  if (first === undefined) return null;
  const value = read(first);
  return rest.every((element) => read(element) === value) ? value : null;
}

const VARIABLE = /^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/u;

/**
 * The variable a property is set to, `--color-brand`, or null when it is a plain value. A text
 * style's own (`--text-title--line-height`) is no variable the text is bound to: the style row says
 * the style, and the field the value it gives.
 */
/** A variable's colour at an amount, as Tailwind's `text-ink/70` and the panel write it. */
const VARIABLE_AMOUNT =
  /^color-mix\(\s*in\s+[\w-]+\s*,\s*var\(\s*(--[\w-]+)\s*\)\s+([\d.]+)%\s*,\s*transparent\s*\)$/u;

/** The utility a colour property is written by: `text-ink/70` is the color's. */
const COLOUR_PREFIX: Readonly<Record<string, string>> = {
  color: "text",
  "background-color": "bg",
  "border-color": "border",
  fill: "fill",
  stroke: "stroke",
};

/**
 * A theme colour at an amount as its class says it (`text-ink/70`): the page's own rule names the
 * colour by its value first, so the class is where the variable is read.
 */
const classAmountOf = (element: InspectedElement, property: string) => {
  const prefix = COLOUR_PREFIX[property];
  if (prefix === undefined) return null;
  const found = new RegExp(`(?:^|\\s)${prefix}-([a-z][\\w-]*)/(\\d{1,3})(?=\\s|$)`, "u").exec(
    element.node.attributes.get("class") ?? "",
  );
  return found ? { name: `--color-${found[1]!}`, amount: Number(found[2]) } : null;
};

/** How much of its variable's colour a value shows, 0 to 100; 100 where it is the variable itself. */
export function variableAmountOf(element: InspectedElement, property: string): number {
  const amount = VARIABLE_AMOUNT.exec(element.declared[property]?.trim() ?? "")?.[2];
  return amount === undefined ? (classAmountOf(element, property)?.amount ?? 100) : Number(amount);
}

/** A colour variable at an amount: the variable itself at 100. */
export const variableAtAmount = (name: string, amount: number): string =>
  amount >= 100
    ? `var(${name})`
    : `color-mix(in oklab, var(${name}) ${String(Math.max(0, Math.round(amount)))}%, transparent)`;

export function variableOf(element: InspectedElement, property: string): string | null {
  const declared = element.declared[property]?.trim();
  const variable =
    declared === undefined
      ? null
      : (VARIABLE.exec(declared)?.[1] ??
        VARIABLE_AMOUNT.exec(declared)?.[1] ??
        classAmountOf(element, property)?.name ??
        null);
  const style = /^--text-([\w-]+?)(?:--[\w-]+)?$/u.exec(variable ?? "")?.[1];
  return style !== undefined && isTextStyleName(style) ? null : variable;
}

/**
 * A length as the field shows it: in pixels, as the element measures, whatever the file writes
 * (`1.5rem` reads 24). A bare number is a line height's multiple of its font size and stands as
 * written; `normal`, `auto` and `none` stand as words.
 */
export function lengthOf(element: InspectedElement, property: InspectedProperty): string {
  const computed = element.computed[property] ?? "";
  const measured = Number.parseFloat(computed);
  const declared = element.declared[property]?.trim() ?? "";
  if (/^-?(?:\d+\.?\d*|\.\d+)$/u.test(declared)) return declared;
  // A text style's line height is its share of the size, as the style writes it.
  if (property === "line-height" && declared.includes("var(--text-")) {
    const size = Number.parseFloat(element.computed["font-size"] ?? "");
    if (Number.isFinite(measured) && size > 0)
      return String(Math.round((measured / size) * 100) / 100);
  }
  if (computed === "normal" || computed === "auto" || computed === "none") return computed;
  return Number.isFinite(measured) ? `${Math.round(measured * 100) / 100}px` : computed;
}

/** A corner at or above half the element's shorter side reads Full: it is as round as it can be. */
export const FULL_RADIUS = "Full";

export function cornerOf(element: InspectedElement, property: InspectedProperty): string {
  const radius = lengthOf(element, property);
  const pixels = Number.parseFloat(element.computed[property] ?? "");
  const half = Math.min(element.box.width, element.box.height) / 2;
  return Number.isFinite(pixels) && half > 0 && pixels >= half ? FULL_RADIUS : radius;
}

/**
 * A style edit of the elements. Its set lists what it takes away before what it sets: a page shows
 * a held value by laying the set on property by property, and a side taken away after the axis
 * that sets it (`padding-top` after `padding-block`, `border-radius` after the four corners, the
 * two gaps after `gap`) would wipe it while the value is held.
 */
export const styleEdit = (
  elements: ReadonlyArray<InspectedElement>,
  set: Readonly<Record<string, string | null>>,
): ScreenEdit => ({
  kind: "style",
  nodes: elements.map((element) => element.node.id),
  set: Object.fromEntries([
    ...Object.entries(set).filter(([, value]) => value === null),
    ...Object.entries(set).filter(([, value]) => value !== null),
  ]),
});

export const attributeEdit = (
  elements: ReadonlyArray<InspectedElement>,
  name: string,
  value: string | null,
): ScreenEdit => ({
  kind: "attribute",
  nodes: elements.map((element) => element.node.id),
  name,
  value,
});

// ── Position and size ──────────────────────────────────────────────────────────────────────────

export type Axis = "width" | "height";
export type Sizing = "fixed" | "fill" | "hug";

const isRow = (direction: string) => !direction.startsWith("column");

/** Fixed, Fill or Hug, read from what the file sets and what its parent's layout does with it. */
export function sizingOf(element: InspectedElement, axis: Axis): Sizing {
  const { declared, parent } = element;
  const set = declared[axis]?.trim();
  if (set === "100%" || set === "stretch") return "fill";
  if (set === "fit-content" || set === "max-content") return "hug";
  if (set !== undefined && set !== "auto") return "fixed";
  // Taken out of the layout, it is as wide as what it holds: a text placed freely hugs.
  if (/absolute|fixed/u.test(element.computed.position ?? "")) return "hug";
  const display = element.computed.display ?? "block";
  if (parent !== null && /flex/u.test(parent.display)) {
    const main = isRow(parent.flexDirection) === (axis === "width");
    if (main) {
      const grow = Number.parseFloat(element.computed["flex-grow"] ?? "0");
      return grow > 0 ? "fill" : "hug";
    }
    const self = element.computed["align-self"] ?? "auto";
    const stretches =
      self === "stretch" || (self === "auto" && /normal|stretch/u.test(parent.alignItems));
    return stretches ? "fill" : "hug";
  }
  if (axis === "width" && /^(block|flex|grid|list-item|table)$/u.test(display)) return "fill";
  return "hug";
}

/** The edit that makes the elements Fixed (at their measured size), Fill or Hug on one axis. */
export function sizingEdit(
  elements: ReadonlyArray<InspectedElement>,
  axis: Axis,
  sizing: Sizing,
): ScreenEdit {
  const first = elements[0];
  const parent = first?.parent ?? null;
  const flex = parent !== null && /flex/u.test(parent.display);
  const main = flex && isRow(parent.flexDirection) === (axis === "width");
  const size = (element: InspectedElement) =>
    `${Math.round(axis === "width" ? element.box.width : element.box.height)}px`;
  // A use of a component draws its root, whose own size the component sets: taking the use's
  // size away leaves that one, so a use is given its own `auto`, which goes over the root's.
  const unset = elements.some((element) => partNameOf(element.node.tag) !== null) ? "auto" : null;
  if (sizing === "fixed") {
    const value = sharedOf(elements, size) ?? (first === undefined ? "0px" : size(first));
    return styleEdit(
      elements,
      main
        ? { [axis]: value, flex: null, "flex-grow": null, "flex-shrink": "0" }
        : { [axis]: value, "align-self": null },
    );
  }
  if (sizing === "fill") {
    if (main) return styleEdit(elements, { [axis]: unset, flex: "1 1 0%", "flex-shrink": null });
    if (flex) return styleEdit(elements, { [axis]: unset, "align-self": "stretch" });
    return styleEdit(elements, { [axis]: axis === "width" ? unset : "100%" });
  }
  if (main)
    return styleEdit(elements, {
      [axis]: unset,
      flex: null,
      "flex-grow": null,
      "flex-shrink": null,
    });
  if (flex) {
    const stretched = /normal|stretch/u.test(parent.alignItems);
    return styleEdit(elements, { [axis]: unset, "align-self": stretched ? "flex-start" : null });
  }
  return styleEdit(elements, { [axis]: axis === "width" ? "fit-content" : null });
}

export const isPlacedFreely = (element: InspectedElement): boolean =>
  /absolute|fixed/u.test(element.computed.position ?? "");

/**
 * Its own box: where it stands as it is drawn before it is turned. A turned thing's box in the
 * page is the larger one round its corners; its own width and height are what was written, and
 * it turns round its middle, which both share.
 */
export const ownBox = (element: InspectedElement): Box => {
  const rotate = element.computed.rotate ?? "none";
  const width = Number.parseFloat(element.computed.width ?? "");
  const height = Number.parseFloat(element.computed.height ?? "");
  const { box } = element;
  if (rotate === "none" || Number.parseFloat(rotate) === 0) return box;
  if (!Number.isFinite(width) || !Number.isFinite(height)) return box;
  return {
    x: box.x + box.width / 2 - width / 2,
    y: box.y + box.height / 2 - height / 2,
    width,
    height,
  };
};

/** The proportion it keeps, width over height (its `aspect-ratio`); null where it keeps none. */
export const keptRatioOf = (element: InspectedElement): number | null => {
  // `auto …` is a picture's own, from its attributes: nothing a person set to keep.
  const match = /^([\d.]+)(?:\s*\/\s*([\d.]+))?$/u.exec(element.computed["aspect-ratio"] ?? "");
  const ratio = match ? Number(match[1]) / Number(match[2] ?? "1") : Number.NaN;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
};

/** Its width and height kept together, as they stand now, or let go of each other. */
export function keepRatioEdits(
  elements: ReadonlyArray<InspectedElement>,
  kept: boolean,
): ReadonlyArray<ScreenEdit> {
  if (!kept) return [styleEdit(elements, { "aspect-ratio": null })];
  return elements.flatMap((element) => {
    const { width, height } = ownBox(element);
    if (width <= 0 || height <= 0) return [];
    const round = (value: number) => String(Math.round(value * 100) / 100);
    return [styleEdit([element], { "aspect-ratio": `${round(width)} / ${round(height)}` })];
  });
}

/**
 * A width or height as its field says it: a share of its parent where the file writes one
 * (`w-[50%]` says 50%), else the pixels it stands at. All of it is Fill, which the sizing press
 * beside the field says; the field then gives its pixels.
 */
export function sizeOf(element: InspectedElement, axis: Axis): string {
  const written = element.declared[axis]?.trim() ?? "";
  if (/^\d+(?:\.\d+)?%$/u.test(written) && written !== "100%") return written;
  return `${Math.round(ownBox(element)[axis] * 100) / 100}px`;
}

/**
 * A width or height typed: with the proportion kept the other side goes with it, as it does
 * where the canvas resizes it. Several that keep different proportions take the length alone.
 */
export function sizeEdit(
  elements: ReadonlyArray<InspectedElement>,
  axis: Axis,
  value: string,
): ScreenEdit {
  const ratio = sharedOf(elements, keptRatioOf);
  const length = Number.parseFloat(value);
  if (ratio === null || !/^\d+(?:\.\d+)?px$/u.test(value.trim()) || !Number.isFinite(length))
    return styleEdit(elements, { [axis]: value });
  const other = axis === "width" ? length / ratio : length * ratio;
  return styleEdit(elements, {
    [axis]: value,
    [axis === "width" ? "height" : "width"]: `${Math.round(other * 100) / 100}px`,
  });
}

/** Its place inside its parent, in whole pixels: its own box's, turned or not. */
export const placeOf = (element: InspectedElement): { readonly x: number; readonly y: number } => {
  const own = ownBox(element);
  return {
    x: Math.round(own.x - (element.parent?.box.x ?? 0)),
    y: Math.round(own.y - (element.parent?.box.y ?? 0)),
  };
};

/** A gap among a parent's children as they stand, where something goes into its layout. */
export interface LayoutGap {
  readonly parent: NodeId;
  readonly index: number;
}

/**
 * Taking the elements out of their parent's layout where they stand, or putting them back: into
 * `back`, the gap of the layout where they stand, in the order they stand (1.27), else where the
 * file has them. A parent that places nothing (`static`) becomes `relative` first, so the place
 * means its parent's.
 */
export function freePlacementEdits(
  elements: ReadonlyArray<InspectedElement>,
  free: boolean,
  back: LayoutGap | null = null,
): ReadonlyArray<ScreenEdit> {
  if (!free) {
    const flowing = styleEdit(elements, { position: null, left: null, top: null });
    if (back === null) return [flowing];
    const parent = elements[0]?.parent;
    const row =
      parent !== null &&
      parent !== undefined &&
      ((/flex/u.test(parent.display) && isRow(parent.flexDirection)) ||
        /grid/u.test(parent.display));
    const nodes = elements
      .toSorted((a, b) => (row ? a.box.x - b.box.x : a.box.y - b.box.y))
      .map((element) => element.node.id);
    return [flowing, { kind: "move", nodes, parent: back.parent, index: back.index }];
  }
  const parents = elements.flatMap((element) =>
    element.parent !== null && element.parent.position === "static" && element.node.parent !== null
      ? [element.node.parent]
      : [],
  );
  const edits: ScreenEdit[] = [];
  if (parents.length > 0) {
    edits.push({ kind: "style", nodes: [...new Set(parents)], set: { position: "relative" } });
  }
  for (const element of elements) {
    const { x, y } = placeOf(element);
    edits.push(styleEdit([element], { position: "absolute", left: `${x}px`, top: `${y}px` }));
  }
  return edits;
}

export const ALIGN_TO = ["start", "center", "end"] as const;
const ALIGN_WORDS = ["flex-start", "center", "flex-end"] as const;
export type AlignTo = (typeof ALIGN_TO)[number];

/**
 * Aligning on one axis: freely placed elements move inside their parent (one) or to the edge of
 * all of them (several); an element in a flex layout aligns itself across it; a block centres
 * by its margins. Null when its parent's layout places it on that axis: the press says so.
 */
export function alignEdits(
  elements: ReadonlyArray<InspectedElement>,
  axis: "x" | "y",
  to: AlignTo,
): ReadonlyArray<ScreenEdit> | null {
  if (elements.length === 0) return null;
  if (elements.every(isPlacedFreely)) {
    const size = (element: InspectedElement) =>
      axis === "x" ? element.box.width : element.box.height;
    const start = (element: InspectedElement) => (axis === "x" ? element.box.x : element.box.y);
    const parentStart = (element: InspectedElement) =>
      axis === "x" ? (element.parent?.box.x ?? 0) : (element.parent?.box.y ?? 0);
    const single = elements.length === 1 ? elements[0]! : null;
    const from = single === null ? Math.min(...elements.map(start)) : parentStart(single);
    const to_ =
      single === null
        ? Math.max(...elements.map((element) => start(element) + size(element)))
        : from +
          (axis === "x" ? (single.parent?.box.width ?? 0) : (single.parent?.box.height ?? 0));
    return elements.map((element) => {
      const at =
        to === "start"
          ? from
          : to === "end"
            ? to_ - size(element)
            : (from + to_ - size(element)) / 2;
      return styleEdit([element], {
        [axis === "x" ? "left" : "top"]: `${Math.round(at - parentStart(element))}px`,
      });
    });
  }
  const parent = elements[0]!.parent;
  if (parent === null || elements.some((element) => element.parent?.display !== parent.display)) {
    return null;
  }
  if (/flex/u.test(parent.display)) {
    const across = isRow(parent.flexDirection) ? "y" : "x";
    if (axis !== across) return null;
    return [styleEdit(elements, { "align-self": ALIGN_WORDS[ALIGN_TO.indexOf(to)] ?? null })];
  }
  if (axis === "y") return null;
  return [
    styleEdit(elements, {
      "margin-left": to === "start" ? null : "auto",
      "margin-right": to === "end" ? null : "auto",
    }),
  ];
}

// ── Layout ─────────────────────────────────────────────────────────────────────────────────────

export const LAYOUT_MODES = ["none", "row", "column", "wrap", "grid"] as const;
export type LayoutMode = (typeof LAYOUT_MODES)[number];

export function layoutOf(element: InspectedElement): LayoutMode {
  const display = element.computed.display ?? "block";
  if (/grid/u.test(display)) return "grid";
  if (!/flex/u.test(display)) return "none";
  if ((element.computed["flex-direction"] ?? "row").startsWith("column")) return "column";
  return element.computed["flex-wrap"] === "wrap" ? "wrap" : "row";
}

export function layoutEdit(
  elements: ReadonlyArray<InspectedElement>,
  mode: LayoutMode,
): ScreenEdit {
  const reset = { "flex-direction": null, "flex-wrap": null, "grid-template-columns": null };
  switch (mode) {
    case "none":
      return styleEdit(elements, {
        ...reset,
        display: null,
        gap: null,
        "justify-content": null,
        "align-items": null,
      });
    case "row":
      return styleEdit(elements, { ...reset, display: "flex" });
    case "column":
      return styleEdit(elements, { ...reset, display: "flex", "flex-direction": "column" });
    case "wrap":
      return styleEdit(elements, { ...reset, display: "flex", "flex-wrap": "wrap" });
    case "grid":
      return styleEdit(elements, {
        ...reset,
        display: "grid",
        "grid-template-columns": "repeat(2, minmax(0, 1fr))",
      });
  }
}

const FLEX_ALIGN = ["flex-start", "center", "flex-end"] as const;

/** How a child shares its parent's flow, by its own classes and style: grows, stretches, placed. */
const shareOf = (node: ScreenNode) => {
  const tokens = (node.attributes.get("class") ?? "").split(/\s+/u);
  const style = node.attributes.get("style") ?? "";
  return {
    grows:
      tokens.some((token) => /^(?:flex-1|grow|flex-auto)$/u.test(token)) ||
      /(?:^|;)\s*flex(?:-grow)?\s*:\s*[1-9]/u.test(style),
    stretches: tokens.includes("self-stretch") || /(?:^|;)\s*align-self\s*:\s*stretch/u.test(style),
    placed:
      tokens.some((token) => token === "absolute" || token === "fixed") ||
      /(?:^|;)\s*position\s*:\s*(?:absolute|fixed)/u.test(style),
  };
};

/**
 * A layout chosen with what it holds kept as it stood: from a row to a column (or back) a child
 * that filled the width still fills it and one that filled the height still fills it, and where
 * they sat (middle left) stays where they sit; turned on, what lay pinned in it joins the flow.
 */
export function layoutEdits(
  elements: ReadonlyArray<InspectedElement>,
  mode: LayoutMode,
  nodes: ReadonlyMap<NodeId, ScreenNode>,
): ReadonlyArray<ScreenEdit> {
  const edits: ScreenEdit[] = [layoutEdit(elements, mode)];
  for (const element of elements) {
    const was = layoutOf(element);
    const children = element.node.children.flatMap((id) => {
      const child = nodes.get(id);
      return child !== undefined && !child.tag.startsWith("x-set") ? [child] : [];
    });
    const turned = (was === "row" && mode === "column") || (was === "column" && mode === "row");
    if (turned) {
      const pad = padOf(element);
      // The pad's dot stands where it stood: the axes swap, so the two values do.
      edits.push(
        styleEdit([element], {
          "justify-content": FLEX_ALIGN[mode === "column" ? pad.y : pad.x],
          "align-items": FLEX_ALIGN[mode === "column" ? pad.x : pad.y],
        }),
      );
      for (const child of children) {
        const share = shareOf(child);
        if (share.grows === share.stretches) continue;
        edits.push({
          kind: "style",
          nodes: [child.id],
          set: share.grows
            ? { flex: null, "flex-grow": null, "align-self": "stretch" }
            : { "align-self": null, flex: "1 1 0%" },
        });
      }
    }
    if (was === "none" && mode !== "none") {
      const placed = children.filter((child) => shareOf(child).placed).map((child) => child.id);
      if (placed.length > 0) {
        edits.push({
          kind: "style",
          nodes: placed,
          set: { position: null, left: null, top: null, right: null, bottom: null },
        });
      }
    }
  }
  return edits;
}

/** A cell of the 3 × 3 alignment pad: 0 start, 1 centre, 2 end on each axis. */
export interface PadCell {
  readonly x: 0 | 1 | 2;
  readonly y: 0 | 1 | 2;
}

const cellOf = (value: string | undefined): 0 | 1 | 2 =>
  /center/u.test(value ?? "") ? 1 : /end/u.test(value ?? "") ? 2 : 0;
const GRID_WORDS = ["start", "center", "end"] as const;

/** Where the pad's dot stands: its children's alignment, by the layout's own axes. */
export function padOf(element: InspectedElement): PadCell {
  const mode = layoutOf(element);
  const justify = cellOf(element.computed[mode === "grid" ? "justify-items" : "justify-content"]);
  const align = cellOf(element.computed["align-items"]);
  return mode === "column" ? { x: align, y: justify } : { x: justify, y: align };
}

export const spacesBetween = (element: InspectedElement): boolean =>
  element.computed["justify-content"] === "space-between";

export function padEdit(
  elements: ReadonlyArray<InspectedElement>,
  mode: LayoutMode,
  cell: PadCell,
  between: boolean,
): ScreenEdit {
  if (mode === "grid") {
    return styleEdit(elements, {
      "justify-items": GRID_WORDS[cell.x],
      "align-items": GRID_WORDS[cell.y],
    });
  }
  const [main, across] = mode === "column" ? [cell.y, cell.x] : [cell.x, cell.y];
  return styleEdit(elements, {
    "justify-content": between ? "space-between" : main === 0 ? null : ALIGN_WORDS[main],
    "align-items": ALIGN_WORDS[across],
  });
}

// ── Padding and corners: one, two or four values ───────────────────────────────────────────────

export type SidesShape = "one" | "two" | "four";
const PADDING = ["padding-top", "padding-right", "padding-bottom", "padding-left"] as const;
export const CORNERS = [
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
] as const;

/** Top, right, bottom, left as each field shows them. */
export const paddingOf = (element: InspectedElement): readonly [string, string, string, string] => [
  lengthOf(element, PADDING[0]),
  lengthOf(element, PADDING[1]),
  lengthOf(element, PADDING[2]),
  lengthOf(element, PADDING[3]),
];

export function sidesShapeOf(sides: readonly [string, string, string, string]): SidesShape {
  const [top, right, bottom, left] = sides;
  if (top === right && right === bottom && bottom === left) return "one";
  if (top === bottom && left === right) return "two";
  return "four";
}

/** Padding written in the fewest words: all, vertical and horizontal, or each side. */
export function paddingEdit(
  elements: ReadonlyArray<InspectedElement>,
  sides: readonly [string, string, string, string],
): ScreenEdit {
  const clear = {
    padding: null,
    "padding-block": null,
    "padding-inline": null,
    "padding-top": null,
    "padding-right": null,
    "padding-bottom": null,
    "padding-left": null,
  };
  const [top, right, bottom, left] = sides;
  switch (sidesShapeOf(sides)) {
    case "one":
      return styleEdit(elements, { ...clear, padding: top });
    case "two":
      return styleEdit(elements, { ...clear, "padding-block": top, "padding-inline": right });
    case "four":
      return styleEdit(elements, {
        ...clear,
        "padding-top": top,
        "padding-right": right,
        "padding-bottom": bottom,
        "padding-left": left,
      });
  }
}

export const cornersOf = (element: InspectedElement): readonly [string, string, string, string] => [
  cornerOf(element, CORNERS[0]),
  cornerOf(element, CORNERS[1]),
  cornerOf(element, CORNERS[2]),
  cornerOf(element, CORNERS[3]),
];

/** Full is written as the round value Tailwind calls `rounded-full`. */
const writtenCorner = (corner: string) => (corner.toLowerCase() === "full" ? "9999px" : corner);

export function cornersEdit(
  elements: ReadonlyArray<InspectedElement>,
  corners: readonly [string, string, string, string],
): ScreenEdit {
  const clear = Object.fromEntries(CORNERS.map((corner) => [corner, null]));
  // 0 on a plain element is no radius of its own; an instance's component may round its root, so
  // there 0 is a value the instance sets.
  const zeroIsNone = !elements.some((element) => isInstance(element.node));
  if (sidesShapeOf(corners) === "one") {
    return styleEdit(elements, {
      ...clear,
      "border-radius": corners[0] === "0px" && zeroIsNone ? null : writtenCorner(corners[0]),
    });
  }
  return styleEdit(elements, {
    ...clear,
    "border-radius": null,
    ...Object.fromEntries(
      CORNERS.map((corner, index) => [corner, writtenCorner(corners[index] ?? "0px")]),
    ),
  });
}

// ── Stroke ─────────────────────────────────────────────────────────────────────────────────────

const BORDER_WIDTHS = [
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
] as const;

export const strokeWidthsOf = (
  element: InspectedElement,
): readonly [string, string, string, string] => [
  lengthOf(element, BORDER_WIDTHS[0]),
  lengthOf(element, BORDER_WIDTHS[1]),
  lengthOf(element, BORDER_WIDTHS[2]),
  lengthOf(element, BORDER_WIDTHS[3]),
];

export const hasStroke = (element: InspectedElement): boolean =>
  (element.computed["border-top-style"] ?? "none") !== "none" &&
  strokeWidthsOf(element).some((width) => Number.parseFloat(width) > 0);

export function strokeWidthEdit(
  elements: ReadonlyArray<InspectedElement>,
  widths: readonly [string, string, string, string],
): ScreenEdit {
  const clear = Object.fromEntries(BORDER_WIDTHS.map((side) => [side, null]));
  if (sidesShapeOf(widths) === "one") {
    return styleEdit(elements, { ...clear, "border-width": widths[0] });
  }
  return styleEdit(elements, {
    ...clear,
    "border-width": null,
    ...Object.fromEntries(BORDER_WIDTHS.map((side, index) => [side, widths[index] ?? "0px"])),
  });
}

/**
 * The colour a new stroke is written in: the design's own content, any theme of ours aside. Black,
 * as in Figma: a light grey line on a drawn shape's grey could not be seen (4.26).
 */
const NEW_STROKE = "#000000";

export const addStrokeEdit = (elements: ReadonlyArray<InspectedElement>): ScreenEdit =>
  styleEdit(elements, {
    "border-width": "1px",
    "border-style": "solid",
    "border-color": NEW_STROKE,
  });

/** The same new stroke on a drawing's path. */
export const addPathStrokeEdit = (elements: ReadonlyArray<InspectedElement>): ScreenEdit =>
  styleEdit(elements, { stroke: NEW_STROKE, "stroke-width": "1" });

export const removeStrokeEdit = (elements: ReadonlyArray<InspectedElement>): ScreenEdit =>
  styleEdit(elements, {
    "border-width": null,
    "border-style": null,
    "border-color": null,
    ...Object.fromEntries(BORDER_WIDTHS.map((side) => [side, null])),
  });

// ── Type ───────────────────────────────────────────────────────────────────────────────────────

export const FONT_WEIGHTS = [
  ["100", "Thin"],
  ["200", "Extra light"],
  ["300", "Light"],
  ["400", "Regular"],
  ["500", "Medium"],
  ["600", "Semibold"],
  ["700", "Bold"],
  ["800", "Extra bold"],
  ["900", "Black"],
] as const;

/** The family's first name, unquoted: `"Inter", system-ui` → `Inter`. */
export const fontNameOf = (family: string): string =>
  (family.split(",")[0] ?? "").trim().replace(/^["']|["']$/gu, "");

/** The system's own faces, and the generic ones, as a person names them. */
const FONT_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:-apple-system|blinkmacsystemfont|system-ui|ui-sans-serif|segoe ui)$/iu, "System"],
  [/^(?:ui-serif|serif)$/iu, "Serif"],
  [/^(?:ui-monospace|monospace|sfmono-regular|menlo|consolas)$/iu, "Mono"],
  [/^sans-serif$/iu, "Sans"],
  [/^(?:ui-rounded)$/iu, "Rounded"],
];

/**
 * A font as a person reads it: its first family (`Fraunces`), the system's own stack as System,
 * a generic one as Serif, Sans or Mono. The whole stack stays the value and the tooltip.
 */
export const fontWords = (family: string): string => {
  const first = fontNameOf(family);
  return FONT_WORDS.find(([pattern]) => pattern.test(first))?.[1] ?? first;
};

/** Fonts a person picks from: the design's font variables first, then the ones its screens use. */
export function fontChoices(
  tokens: ReadonlyArray<DesignToken>,
  used: ReadonlyArray<string>,
): ReadonlyArray<{ readonly value: string; readonly label: string }> {
  const fromTokens = tokens
    .filter((token) => token.kind === "font")
    .map((token) => ({ value: `var(${token.name})`, label: tokenLabel(token.name) }));
  const plain = [
    ...new Set([...used.map(fontNameOf), "Inter", "system-ui", "Georgia", "ui-monospace"]),
  ]
    .filter((name) => name !== "")
    .map((name) => ({ value: /\s/u.test(name) ? `"${name}"` : name, label: fontWords(name) }))
    // -apple-system and system-ui both read System: the one the screens use stands.
    .filter((choice, index, all) => all.findIndex((each) => each.label === choice.label) === index);
  return [...fromTokens, ...plain];
}

/** A variable named for a person: `--color-brand` → `brand`, `--radius-lg` → `radius lg`. */
/**
 * A colour or a paint as the card draws it: each design variable it names (`var(--color-brand)`)
 * as that variable's value, for the card stands outside the page that defines them.
 */
export function drawnColors(
  css: string,
  tokens: ReadonlyArray<DesignToken>,
  drawnIn: Readonly<Record<string, string | null>>,
): string {
  return css.replace(/var\((--[\w-]+)\s*(?:,[^)]*)?\)/gu, (whole, name: string) => {
    const token = tokens.find((each) => each.name === name);
    return token === undefined ? whole : themedValue(token, drawnIn);
  });
}

/** The variables a paint names, as their labels: "brand to page". */
export function colorNames(css: string): ReadonlyArray<string> {
  return [...css.matchAll(/var\((--[\w-]+)/gu)].map((match) => tokenLabel(match[1]!));
}

export function tokenLabel(name: string): string {
  const bare = name.replace(/^--/u, "");
  const known = /^(color|font|text|spacing)-(.+)$/u.exec(bare);
  return (known?.[2] ?? bare).replaceAll("-", " ");
}

/** The namespaces whose variables only one property takes: a type size only `--text-*`. */
const OWN_NAMESPACES: ReadonlyArray<readonly [test: RegExp, prefix: string]> = [
  [/^font-size$/u, "--text-"],
  [/radius$/u, "--radius-"],
  [/^line-height$/u, "--leading-"],
  [/^letter-spacing$/u, "--tracking-"],
  [/^font-weight$/u, "--font-weight-"],
];

/**
 * The variables a field offers: of its kind, and of its property's own namespace where it has one
 * (a type size offers the design's type sizes, never its corners); a padding or a width offers
 * the lengths no other property owns. The spacing step itself (`--spacing`) is no value.
 */
export const tokensFor = (
  tokens: ReadonlyArray<DesignToken>,
  kind: DesignToken["kind"],
  property: string,
): ReadonlyArray<DesignToken> => {
  const own = OWN_NAMESPACES.find(([test]) => test.test(property))?.[1];
  return tokens.filter(
    (token) =>
      token.kind === kind &&
      token.name !== "--spacing" &&
      (own === undefined
        ? OWN_NAMESPACES.every(([, prefix]) => !token.name.startsWith(prefix))
        : token.name.startsWith(own)),
  );
};

// ── Screen ─────────────────────────────────────────────────────────────────────────────────────

export const SCREEN_PRESETS = [
  { id: "desktop", label: "Desktop", width: 1440, height: 900 },
  { id: "laptop", label: "Laptop", width: 1280, height: 800 },
  { id: "tablet", label: "Tablet", width: 768, height: 1024 },
  { id: "phone", label: "Phone", width: 390, height: 844 },
  { id: "phone-small", label: "Small phone", width: 360, height: 640 },
] as const;

/** The preset a screen's width is, or null for a size of its own. */
export const screenPresetOf = (head: ScreenHead) =>
  SCREEN_PRESETS.find((preset) => preset.width === head.width) ?? null;

/** Its theme: the body's `data-theme`, null for the base one. */
export const themeOf = (body: InspectedElement): string | null =>
  body.node.attributes.get("data-theme") ?? null;

/**
 * Whether choosing a theme changes a page: always for the design's own pages; for one brought in
 * as it stood (its look written out, `data-brought`), only where it uses a variable a theme sets
 * anew or says a look of its own for dark.
 */
export function themeReaches(text: string, tokens: ReadonlyArray<DesignToken>): boolean {
  if (!text.includes(BROUGHT_ATTRIBUTE)) return true;
  if (/(?:^|[\s"'])(?:[\w-]+:)*dark:/u.test(text)) return true;
  return tokens.some((token) => {
    if (Object.keys(token.themes).length === 0) return false;
    const bare = token.name.replace(/^--(?:[a-z]+-)?/u, "").replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const name = token.name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    return new RegExp(`var\\(${name}[,)]|-${bare}(?![\\w-])`, "u").test(text);
  });
}

// ── Component instance ─────────────────────────────────────────────────────────────────────────

/** A prop's value on an instance: its attribute, else the component's default. */
export const propValueOf = (node: ScreenNode, name: string, fallback: string): string =>
  node.attributes.get(name) ?? fallback;

/** Setting a prop to its default takes the attribute away, so the file says only what differs. */
export const propEdit = (
  elements: ReadonlyArray<InspectedElement>,
  name: string,
  value: string,
  fallback: string,
): ScreenEdit => attributeEdit(elements, name, value === fallback ? null : value);

/** What fills each slot of an instance: its children with `slot="name"`, the rest the default one. */
export function slotFillers(
  node: ScreenNode,
  nodes: ReadonlyMap<NodeId, ScreenNode>,
  slots: ReadonlyArray<string>,
): ReadonlyArray<{ readonly slot: string; readonly children: ReadonlyArray<ScreenNode> }> {
  const children = node.children.flatMap((id) => {
    const child = nodes.get(id);
    return child === undefined ? [] : [child];
  });
  return slots.map((slot) => ({
    slot,
    children: children.filter((child) => (child.attributes.get("slot") ?? "") === slot),
  }));
}

// ── Layer ──────────────────────────────────────────────────────────────────────────────────────

export const BLEND_MODES = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
] as const;

/** Hidden by HTML's own word: the `hidden` attribute, which the layers list shows too. */
export const isHidden = (element: InspectedElement): boolean =>
  element.node.attributes.has("hidden");

// ── From the canvas ────────────────────────────────────────────────────────────────────────────

/** What the canvas's frame measures for an element (its `NodeLook`), in the inspector's terms. */
export interface MeasuredLook {
  readonly node: NodeId;
  readonly box: Box;
  readonly style: Readonly<Record<string, string>>;
  readonly declared: Readonly<Record<string, string>>;
  readonly parent: InspectedElement["parent"];
  readonly ground?: string | null;
}

/**
 * The inspector's selection from the canvas's: a screen alone (its body measured), or elements of
 * one screen. Elements are shown once every one of them is measured, never a part of them.
 */
export function selectionFromCanvas(input: {
  readonly tree: ScreenTree | null;
  /** null: a screen itself is selected; else its elements. */
  readonly nodes: ReadonlyArray<NodeId> | null;
  readonly looks: ReadonlyArray<MeasuredLook>;
  /** The component whose card is selected, when it is one: its definition, not a screen's head. */
  readonly part: DesignPart | null;
  /** The card's file as it stands, when `part` is one. */
  readonly partText?: string | null;
}): InspectorSelection {
  const { tree, nodes, looks, part } = input;
  if (tree === null) return { kind: "none" };
  const template = tree.nodes.get(tree.body);
  if (nodes === null && part !== null && template !== undefined) {
    return { kind: "component", part, template, text: input.partText ?? "" };
  }
  const inspected = (id: NodeId): InspectedElement | null => {
    const look = looks.find((each) => each.node === id);
    const node = tree.nodes.get(id);
    if (look === undefined || node === undefined) return null;
    return {
      node,
      box: look.box,
      computed: look.style,
      declared: look.declared,
      parent: look.parent,
      ground: look.ground ?? null,
    };
  };
  if (nodes === null) {
    const body = inspected(tree.body);
    return body === null
      ? { kind: "none" }
      : { kind: "screen", head: tree.head, body, nodes: tree.nodes };
  }
  const elements = nodes.map(inspected);
  if (elements.length === 0 || elements.some((element) => element === null))
    return { kind: "none" };
  return {
    kind: "elements",
    elements: elements.filter((element): element is InspectedElement => element !== null),
    nodes: tree.nodes,
    card: part === null || input.partText == null ? null : { part, text: input.partText },
  };
}

const COLOR_WORDS = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\([^)]*\)/giu;
const FONT_FAMILY = /font-family\s*:\s*([^;"}]+)/giu;

/** The colours and font families a design's files write, most written first. */
/**
 * Each text's own counts of colours and fonts: a design's change rereads only what changed. Only
 * the texts asked last are kept: a text a change left behind is never asked again.
 */
let countsByText = new Map<
  string,
  { readonly colors: ReadonlyMap<string, number>; readonly fonts: ReadonlyMap<string, number> }
>();
function countsOf(text: string) {
  const known = countsByText.get(text);
  if (known) return known;
  const count = (pattern: RegExp, group: number) => {
    const counts = new Map<string, number>();
    for (const match of text.matchAll(pattern)) {
      const value = (match[group] ?? "").trim();
      if (value !== "" && !value.includes("var(")) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return counts;
  };
  const counts = { colors: count(COLOR_WORDS, 0), fonts: count(FONT_FAMILY, 1) };
  countsByText.set(text, counts);
  return counts;
}

export function usedInDesign(texts: ReadonlyArray<string>): {
  readonly colors: ReadonlyArray<string>;
  readonly fonts: ReadonlyArray<string>;
} {
  const sum = (of: "colors" | "fonts") => {
    const counts = new Map<string, number>();
    for (const text of texts)
      for (const [value, n] of countsOf(text)[of]) counts.set(value, (counts.get(value) ?? 0) + n);
    return [...counts].toSorted((a, b) => b[1] - a[1]).map(([value]) => value);
  };
  const used = { colors: sum("colors").slice(0, 16), fonts: sum("fonts").slice(0, 8) };
  countsByText = new Map(texts.flatMap((text) => [[text, countsOf(text)] as const]));
  return used;
}

/** A prop as its template writes it: its choices (`solid | ghost`), else its default. */
export const propSpecOf = (prop: DesignPart["props"][number]): string =>
  prop.choices === null ? prop.fallback : prop.choices.join(" | ");

/**
 * An element's words on what stands behind them, by the one contrast rule: its text colour on its
 * ground, large at 24 px or 18.66 px bold. Null where no single colour stands behind it.
 */
export function textContrastOf(element: InspectedElement): ReturnType<typeof contrastOf> | null {
  const text = parseColor(element.computed.color ?? "");
  const ground = element.ground == null ? null : parseColor(element.ground);
  if (text === null || ground === null) return null;
  const size = Number.parseFloat(element.computed["font-size"] ?? "16");
  const weight = Number.parseFloat(element.computed["font-weight"] ?? "400");
  return contrastOf(text, ground, size >= 24 || (size >= 18.66 && weight >= 700));
}

/** What aligning a text's lines is called, on the Type section's presses and as the canvas's acts. */
export const TEXT_ALIGN_NAMES = {
  left: "Align text left",
  center: "Centre text",
  right: "Align text right",
  justify: "Justify text",
} as const;

/** What aligning to each side is called, on the inspector's presses and as the canvas's acts. */
export const ALIGN_NAMES_BY_SIDE = {
  left: "Align left",
  center: "Align horizontal centres",
  right: "Align right",
  top: "Align top",
  middle: "Align vertical centres",
  bottom: "Align bottom",
} as const;
