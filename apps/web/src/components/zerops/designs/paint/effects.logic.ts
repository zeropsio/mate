/**
 * The effects CSS has no single property for, read from what the frame measures and written back
 * as CSS: glass (a background blur that also lifts colour), a fade (a mask that runs out to
 * transparent at one side or at the edges) and a clip by shape.
 */
import type { NodeId, ScreenEdit } from "@t3tools/shared/design/model";

import { readBlur, readGradient, splitTopLevel, type Shadow } from "../inspector/css.logic";

// ── Glass ────────────────────────────────────────────────────────────────────────────────────

/** Glass is a background blur with saturation: what stands behind shows blurred and vivid. */
export function readGlass(backdrop: string): number | null {
  if (!/saturate\(/u.test(backdrop)) return null;
  return readBlur(backdrop);
}

/** The backdrop filter for glass of `blur` px; null takes glass away (and any other backdrop). */
export const writeGlass = (blur: number | null): string | null =>
  blur === null ? null : `blur(${Math.round(blur)}px) saturate(1.8)`;

/** What glass also sets when it comes, each only where the element has none of its own. */
export const GLASS_TINT = "rgb(255 255 255 / 0.14)";
export const GLASS_EDGE = "inset 0 1px 0 0 rgb(255 255 255 / 0.35)";

// ── Fade ─────────────────────────────────────────────────────────────────────────────────────

export const FADE_SIDES = ["bottom", "top", "left", "right", "edges"] as const;
export type FadeSide = (typeof FADE_SIDES)[number];

export interface Fade {
  readonly side: FadeSide;
  /** Percent from the far side where the fade begins; the element is whole before it. */
  readonly from: number;
}

const ANGLE_SIDE: Readonly<Record<number, FadeSide>> = {
  180: "bottom",
  0: "top",
  270: "left",
  90: "right",
};
const SIDE_ANGLE: Readonly<Record<Exclude<FadeSide, "edges">, number>> = {
  bottom: 180,
  top: 0,
  left: 270,
  right: 90,
};

/** A mask that is one of ours: opaque, then transparent toward a side or the edges. */
export function readFade(mask: string): Fade | null {
  if (mask.trim() === "" || mask.trim() === "none" || splitTopLevel(mask, ",").length > 1)
    return null;
  const gradient = readGradient(mask);
  if (gradient === null || gradient.stops.length !== 2) return null;
  const from = gradient.stops[0]?.at ?? 0;
  if (gradient.kind === "radial") return { side: "edges", from };
  if (gradient.kind !== "linear") return null;
  const side = ANGLE_SIDE[Math.round(gradient.angle) % 360];
  return side === undefined ? null : { side, from };
}

export function writeFade(fade: Fade | null): string | null {
  if (fade === null) return null;
  const from = Math.round(Math.min(99, Math.max(0, fade.from)));
  return fade.side === "edges"
    ? `radial-gradient(closest-side, #000 ${from}%, transparent 100%)`
    : `linear-gradient(${SIDE_ANGLE[fade.side]}deg, #000 ${from}%, transparent 100%)`;
}

// ── Clip by shape ────────────────────────────────────────────────────────────────────────────

export const CLIP_SHAPES = [
  { value: "circle", label: "Circle", css: "circle(50% at 50% 50%)" },
  { value: "ellipse", label: "Ellipse", css: "ellipse(50% 50% at 50% 50%)" },
  { value: "diamond", label: "Diamond", css: "polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)" },
  { value: "triangle", label: "Triangle", css: "polygon(50% 0%, 100% 100%, 0% 100%)" },
  {
    value: "hexagon",
    label: "Hexagon",
    css: "polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)",
  },
  {
    value: "star",
    label: "Star",
    css: "polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)",
  },
  { value: "arch", label: "Arch", css: "inset(0% 0% 0% 0% round 50% 50% 0% 0%)" },
  {
    value: "ticket",
    label: "Notched",
    css: "polygon(0% 0%, 100% 0%, 100% 40%, 96% 50%, 100% 60%, 100% 100%, 0% 100%, 0% 60%, 4% 50%, 0% 40%)",
  },
] as const;
export type ClipShape = (typeof CLIP_SHAPES)[number]["value"];

/** Spacing and zeros as a browser writes them differ from ours: compared without either. */
const plain = (css: string) =>
  css
    .toLowerCase()
    .replaceAll(/\s+/gu, "")
    .replaceAll(/(^|[^\d.])0(px|%)/gu, "$10")
    .replace(/at50%50%/u, "");

/** The shape of ours a `clip-path` is; "custom" for any other, null for none. */
export function readClip(clip: string): ClipShape | "custom" | null {
  const trimmed = clip.trim();
  if (trimmed === "" || trimmed === "none") return null;
  return CLIP_SHAPES.find((shape) => plain(shape.css) === plain(trimmed))?.value ?? "custom";
}

// ── A shadow outside a mask ──────────────────────────────────────────────────────────────────

/**
 * An element's own clip or mask clips its own shadow too (CSS applies filter, then clip-path,
 * then mask, to its whole painting), so a masked or clipped element's shadows stand on a wrapper
 * around it, as `drop-shadow()`: each follows what shows through, letters or a blob, as a design
 * tool's does. The wrapper comes with the first shadow and goes with the last; an inner shadow has
 * no drop-shadow, so a masked element has none.
 */
export const masksItself = (computed: {
  readonly "clip-path"?: string | undefined;
  readonly "mask-image"?: string | undefined;
}) => (computed["clip-path"] ?? "none") !== "none" || (computed["mask-image"] ?? "none") !== "none";

/** The wrapper a masked element's shadows stand on: one child, its filter only drop-shadows. */
export const isShadowHolder = (node: {
  readonly children: ReadonlyArray<string>;
  readonly attributes: ReadonlyMap<string, string>;
}) =>
  node.children.length === 1 &&
  /(?:^|\s)\[filter:drop-shadow\(/u.test(node.attributes.get("class") ?? "");

/** A filter's `drop-shadow()`s as shadows (never inset, no spread); others are not read. */
export function readDropShadows(filter: string): Shadow[] {
  const out: Shadow[] = [];
  for (
    let at = filter.indexOf("drop-shadow(");
    at !== -1;
    at = filter.indexOf("drop-shadow(", at)
  ) {
    let depth = 0;
    let end = at + "drop-shadow(".length;
    for (; end < filter.length; end++) {
      if (filter[end] === "(") depth++;
      else if (filter[end] === ")") {
        if (depth === 0) break;
        depth--;
      }
    }
    const tokens = splitTopLevel(filter.slice(at + "drop-shadow(".length, end).trim(), " ");
    const lengths: number[] = [];
    const colour: string[] = [];
    for (const token of tokens) {
      const px = /^(-?[\d.]+)(px)?$/u.exec(token);
      if (px !== null) lengths.push(Number(px[1]));
      else colour.push(token);
    }
    const [x = 0, y = 0, blur = 0] = lengths;
    out.push({
      inset: false,
      x,
      y,
      blur,
      spread: 0,
      color: colour.join(" ") || "rgb(0 0 0 / 25%)",
    });
    at = end;
  }
  return out;
}

/** Shadows as a filter of `drop-shadow()`s; null for none. */
export function writeDropShadows(shadows: ReadonlyArray<Shadow>): string | null {
  const outer = shadows.filter((shadow) => !shadow.inset);
  if (outer.length === 0) return null;
  const round = (value: number) => Math.round(value * 100) / 100;
  return outer
    .map(
      (shadow) =>
        `drop-shadow(${round(shadow.x)}px ${round(shadow.y)}px ${round(shadow.blur)}px ${shadow.color})`,
    )
    .join(" ");
}

/** Where a masked element and its shadow's wrapper stand, as the file writes them. */
export interface ShadowPlace {
  readonly element: NodeId;
  /** Its wrapper, when one stands; null before the first shadow. */
  readonly holder: NodeId | null;
  /** What the wrapper stands in, or the element without one; and its index there. */
  readonly parent: NodeId;
  readonly index: number;
  /** The masked element's own markup as the file writes it. */
  readonly markup: string;
  /** The wrapper's class; empty without one. */
  readonly holderClasses: string;
}

/**
 * The edits that give a masked element `next` as its shadows: its wrapper made with the first one
 * (holding the element's place in its parent, so nothing moves), its filter changed while some
 * stay, taken away with the last and the place given back.
 */
export function maskedShadowEdits(at: ShadowPlace, next: ReadonlyArray<Shadow>): ScreenEdit[] {
  const filter = writeDropShadows(next);
  if (at.holder === null) {
    if (filter === null) return [];
    return [
      { kind: "remove", nodes: [at.element] },
      {
        kind: "insert",
        parent: at.parent,
        index: at.index,
        html: shadowWrapper(at.markup, filter),
      },
    ];
  }
  if (filter === null) {
    return [
      { kind: "remove", nodes: [at.holder] },
      {
        kind: "insert",
        parent: at.parent,
        index: at.index,
        html: withoutShadowWrapper(at.holderClasses, at.markup),
      },
    ];
  }
  const classes = at.holderClasses
    .split(/\s+/u)
    .map((token) => (token.startsWith("[filter:") ? filterClass(filter) : token))
    .join(" ");
  return [{ kind: "attribute", nodes: [at.holder], name: "class", value: classes }];
}

/**
 * What of an element's classes says where it stands in its parent, not what it is: its own place
 * in a flex or a grid (self-, grow, basis, order, a grid cell), its margin, a place taken out of the
 * flow (absolute, fixed, sticky and their insets, z) and a size given as a share of the parent.
 * When a wrapper comes around it for its shadow, these go to the wrapper and come back with it.
 */
const PLACE =
  /^-?(?:(?:justify-|place-)?self-|flex-(?:1|auto|initial|none|\[)|grow|shrink|basis-|order-|col-|row-(?:span|start|end|auto)|m[trblxyse]?-|absolute$|fixed$|sticky$|inset-|top-|right-|bottom-|left-|start-|end-|z-|float-|(?:w|h|size)-(?:full|screen|\d+\/\d+|\[\d+(?:\.\d+)?%\]))/u;

const utilityOf = (token: string) => token.slice(token.lastIndexOf(":") + 1).replace(/^!/u, "");

/** An element's classes split into its place in its parent and the rest, in their order. */
export function splitPlace(classes: string): { readonly place: string[]; readonly own: string[] } {
  const place: string[] = [];
  const own: string[] = [];
  for (const token of classes.split(/\s+/u)) {
    if (token === "") continue;
    (PLACE.test(utilityOf(token)) ? place : own).push(token);
  }
  return { place, own };
}

/** A filter of drop-shadows as one Tailwind class of its own. */
export const filterClass = (filter: string) =>
  `[filter:${filter.replaceAll("_", "\\_").replaceAll(" ", "_")}]`;

/** An element's markup with its class attribute set to `classes` (taken away when empty). */
export function withClasses(markup: string, classes: ReadonlyArray<string>): string {
  const tagEnd = markup.indexOf(">");
  const start = markup.slice(0, tagEnd);
  const rest = markup.slice(tagEnd);
  const value = classes.join(" ");
  const has = /\sclass=(["'])[\s\S]*?\1/u;
  if (has.test(start)) return start.replace(has, value === "" ? "" : ` class="${value}"`) + rest;
  if (value === "") return markup;
  const name = /^<[^\s/>]+/u.exec(start)?.[0] ?? start;
  return `${name} class="${value}"${start.slice(name.length)}${rest}`;
}

/** The class an element's markup writes; empty for none. */
export const classesOf = (markup: string) =>
  /\sclass=(["'])([\s\S]*?)\1/u.exec(markup.slice(0, markup.indexOf(">")))?.[2] ?? "";

/**
 * The wrapper a masked element's shadow stands on, around its markup: a grid, so the one child
 * stretches in both directions as it did in its parent, holding the child's place there.
 */
export function shadowWrapper(child: string, filter: string): string {
  const { place, own } = splitPlace(classesOf(child));
  return `<div class="${["grid", filterClass(filter), ...place].join(" ")}">${withClasses(child.trim(), own)}</div>`;
}

/** The child of a shadow wrapper as it stands again without it: its place given back. */
export function withoutShadowWrapper(wrapperClasses: string, child: string): string {
  const place = wrapperClasses
    .split(/\s+/u)
    .filter((token) => token !== "" && token !== "grid" && !token.startsWith("[filter:"));
  const own = classesOf(child)
    .split(/\s+/u)
    .filter((token) => token !== "");
  return withClasses(child.trim(), [...place, ...own]);
}
