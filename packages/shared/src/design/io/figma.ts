/**
 * Figma brought in, read in the browser and nowhere else: a `.fig` file (a zip of `canvas.fig`, its
 * pictures and a thumbnail; or `canvas.fig` alone) and Figma's clipboard (the same data, in Base64
 * between markers in its HTML). The data is `fig-kiwi`: a header, a deflated schema, then the
 * document zstd- or deflate-compressed, decoded by that schema (`kiwi.ts`). Learned from
 * OpenPencil's reader (MIT, github.com/open-pencil/open-pencil): the container's layout and the
 * geometry blobs' commands; no code of it is copied.
 *
 * What a design becomes: each frame on a page (or in a section) a screen; auto layout flex; texts,
 * fills, strokes, corners, effects as Tailwind classes; vector shapes inline SVG; components
 * (symbols) parts, their instances `<x-name>`; colour variables `theme.css`, a mode beyond the
 * first a theme; pictures kept, by their hash. A layer it cannot carry stands as an empty box of
 * its size, named, and is counted.
 */
import { inflateSync, unzipSync } from "fflate";
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";
import { decompress } from "fzstd";

import { BROUGHT_ATTRIBUTE } from "../compose.ts";
import { deviceHeight } from "../format.ts";
import { GRID_ATTRIBUTE, writeGrids, type LayoutGrid } from "../grids.ts";
import { broughtClassesFor } from "./brought.ts";
import { readKiwiMessage, readKiwiSchema, type KiwiValue } from "./kiwi.ts";
import { writtenStart, type PlayStart } from "./starts.ts";
import { DESIGN_ASSET_MAX_BYTES } from "@t3tools/contracts";
import { glassStyle } from "../glass.ts";
import { GRAIN_ATTRIBUTE } from "../shaders/code.ts";
import {
  isTextStyleName,
  TEXT_STYLE_PROPERTIES,
  textStyleName,
  writeTextStyle,
  type TextStyleProperty,
} from "../textStyles.ts";

type Record_ = { readonly [field: string]: KiwiValue };

/** A Figma document as read: its nodes, the blobs they name, and the pictures by hash. */
export interface FigmaDocument {
  readonly nodes: ReadonlyArray<Record_>;
  readonly blobs: ReadonlyArray<Uint8Array>;
  /** Hash (hex) → bytes; a clipboard carries none. */
  readonly pictures: ReadonlyMap<string, Uint8Array>;
  /** Copied from Figma, not a file: layers outside a frame go where the paste goes. */
  readonly clipboard?: boolean;
}

const ascii = (bytes: Uint8Array, length: number) =>
  String.fromCharCode(...bytes.subarray(0, length));

/** What a Figma file cut short or damaged says: never the words of the reader of its bytes. */
const FIG_CUT = "That Figma file is cut short or damaged, so it could not be read.";

/** `fig-kiwi` (or FigJam's, Slides') bytes as a document's nodes and blobs. */
function readCanvas(bytes: Uint8Array): Pick<FigmaDocument, "nodes" | "blobs"> {
  const header = ascii(bytes, 8);
  if (header !== "fig-kiwi" && header !== "fig-jam." && header !== "fig-deck") {
    throw new Error("That is not a Figma file.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Uint8Array[] = [];
  for (let at = 12; at + 4 <= bytes.length;) {
    const length = view.getUint32(at, true);
    at += 4;
    chunks.push(bytes.subarray(at, at + length));
    at += length;
  }
  if (chunks.length < 2) throw new Error(FIG_CUT);
  let message: Record_;
  try {
    const schema = readKiwiSchema(inflateSync(chunks[0]!));
    const data = chunks[1]!;
    const zstd = data[0] === 0x28 && data[1] === 0xb5 && data[2] === 0x2f && data[3] === 0xfd;
    message = readKiwiMessage(schema, "Message", zstd ? decompress(data) : inflateSync(data));
  } catch {
    // What a reader of compressed bytes says of a file cut short is no word for a person.
    throw new Error(FIG_CUT);
  }
  const nodes = (message.nodeChanges ?? []) as ReadonlyArray<Record_>;
  const blobs = ((message.blobs ?? []) as ReadonlyArray<Record_>).map(
    (blob) => (blob.bytes as Uint8Array | undefined) ?? new Uint8Array(),
  );
  return { nodes, blobs };
}

/** A dropped `.fig`: a zip with `canvas.fig` and `images/<hash>`, or the canvas alone. */
export function readFigFile(bytes: Uint8Array): FigmaDocument {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let files: ReturnType<typeof unzipSync>;
    try {
      files = unzipSync(bytes);
    } catch {
      throw new Error(FIG_CUT);
    }
    const canvas = files["canvas.fig"];
    if (!canvas) throw new Error("That Figma file holds no canvas.");
    const pictures = new Map<string, Uint8Array>();
    for (const [name, content] of Object.entries(files)) {
      // Pictures, and films where Figma keeps them apart, by their hash.
      const hash = /^(?:images|videos)\/([0-9a-f]{40})$/u.exec(name)?.[1];
      if (hash) pictures.set(hash, content);
    }
    return { ...readCanvas(canvas), pictures };
  }
  return { ...readCanvas(bytes), pictures: new Map() };
}

/** Whether HTML is Figma's clipboard. */
export const isFigmaClipboard = (html: string) =>
  html.includes("(figmeta)") && html.includes("(figma)");

/** Figma's clipboard as a document; null for HTML that is not one. */
export function readFigmaClipboard(html: string): FigmaDocument | null {
  const buffer = /\(figma\)([\s\S]*?)\(\/figma\)/u.exec(html)?.[1];
  if (!buffer) return null;
  const binary = atob(buffer.replace(/\s+/gu, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  const document = readCanvas(bytes);
  // A picture the clipboard carries stands in a blob its image names.
  const pictures = new Map<string, Uint8Array>();
  for (const node of document.nodes) {
    for (const paint of paintsOf(node.fillPaints)) {
      const image = paint.image as Record_ | undefined;
      const blob = image?.dataBlob;
      if (image && typeof blob === "number" && document.blobs[blob]) {
        pictures.set(hashOf(image), document.blobs[blob]!);
      }
    }
  }
  return { ...document, pictures, clipboard: true };
}

// ── The design it becomes ──────────────────────────────────────────────────────────────────────

export interface FigmaImport {
  /** New files: screens (`home.html`), parts (`parts/card.html`), and `theme.css` when it has variables. */
  readonly files: ReadonlyArray<{ readonly file: string; readonly text: string }>;
  /** Pictures to put into the design: each file's `figma-picture:<hash>` stands for its address. */
  readonly pictures: ReadonlyMap<string, Uint8Array>;
  /** Layers it could not carry, standing as empty boxes. */
  readonly missing: number;
  /** Those layers by what they were (`shape filled with a picture`), for the words that say so. */
  readonly left: ReadonlyMap<string, { readonly many: string; readonly count: number }>;
  /** What the file says beyond its layers that did not come (`press of a prototype on hover`). */
  readonly skipped: ReadonlyMap<string, { readonly many: string; readonly count: number }>;
  /** What came as near as the design has it (`drag played as a press`), said as such. */
  readonly near: ReadonlyMap<string, { readonly many: string; readonly count: number }>;
  /** Pictures named but not in the file or the clipboard. */
  readonly picturesMissing: number;
  /** Copied layers that stand outside any frame (a button, a group): HTML to put where the paste goes. */
  readonly loose: string | null;
  /** Figma's pages with their screens, in their order, when it has more than one. */
  readonly pages: ReadonlyArray<{ readonly name: string; readonly screens: ReadonlyArray<string> }>;
  /** Where each screen stood on its page of Figma's canvas, by file: they stand so to each other. */
  readonly places: Readonly<Record<string, { readonly x: number; readonly y: number }>>;
}

/** The least a frame is to be a page of its own: narrower or lower, it is a piece of a board. */
const SCREEN_LEAST = { width: 320, height: 400 } as const;

/**
 * Whether a section of Figma's canvas is one board, so one page: something stands loose in it (a
 * text, an instance, a shape), or a frame in it is too small to be a screen. Only a section of
 * screens alone is a group, each its own page. Components standing in it (their definitions) and
 * hidden layers decide nothing.
 */
export function sectionIsBoard(
  children: ReadonlyArray<{
    readonly type: string;
    readonly width: number;
    readonly height: number;
  }>,
): boolean {
  return children.some((child) =>
    child.type === "FRAME"
      ? child.width < SCREEN_LEAST.width || child.height < SCREEN_LEAST.height
      : child.type !== "SECTION" && child.type !== "SYMBOL" && child.type !== "COMPONENT_SET",
  );
}

/**
 * The screens' names as they are told apart: a name that more than one screen of the page has is
 * said with the section it stands in, "Hello › Heading"; a name of its own stands alone.
 */
export function screenTitles(
  screens: ReadonlyArray<{ readonly name: string; readonly section: string | null }>,
): ReadonlyArray<string> {
  const count = new Map<string, number>();
  for (const { name } of screens) count.set(name, (count.get(name) ?? 0) + 1);
  return screens.map(({ name, section }) =>
    (count.get(name) ?? 0) > 1 && section !== null ? `${section} › ${name}` : name,
  );
}

/** What a picture's address is in the files until the design holds it. */
export const FIGMA_PICTURE = "figma-picture:";

const idOf = (guid: KiwiValue | undefined) => {
  const record = guid as Record_ | undefined;
  return record ? `${record.sessionID}:${record.localID}` : "";
};

const hashOf = (image: Record_) => {
  const hash = image.hash;
  if (typeof hash === "string") return hash;
  if (hash instanceof Uint8Array)
    return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return "";
};

function paintsOf(value: KiwiValue | undefined): ReadonlyArray<Record_> {
  return Array.isArray(value)
    ? (value as ReadonlyArray<Record_>).filter((paint) => paint.visible !== false)
    : [];
}

const slug = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 40) || "screen";

const px = (value: number) => `${Math.round(value * 100) / 100}px`;
const num = (value: KiwiValue | undefined, fallback = 0) =>
  typeof value === "number" ? value : fallback;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

const channel = (value: KiwiValue | undefined) => Math.round(num(value) * 255);
/** A Figma colour (0–1 channels) as CSS, its paint's opacity applied. */
function cssColor(color: KiwiValue | undefined, opacity = 1): string {
  const record = (color ?? {}) as Record_;
  const alpha = Math.round(num(record.a, 1) * opacity * 1000) / 1000;
  const hex = [record.r, record.g, record.b]
    .map((value) => channel(value).toString(16).padStart(2, "0"))
    .join("");
  return alpha >= 1
    ? `#${hex}`
    : `rgb(${channel(record.r)} ${channel(record.g)} ${channel(record.b)} / ${alpha})`;
}

interface Tree {
  readonly byId: ReadonlyMap<string, Record_>;
  readonly children: ReadonlyMap<string, ReadonlyArray<Record_>>;
}

function treeOf(nodes: ReadonlyArray<Record_>): Tree {
  const byId = new Map<string, Record_>();
  const children = new Map<string, Record_[]>();
  for (const node of nodes) {
    if (node.phase === "REMOVED") continue;
    byId.set(idOf(node.guid), node);
  }
  for (const node of byId.values()) {
    const parent = idOf((node.parentIndex as Record_ | undefined)?.guid);
    if (!parent) continue;
    children.set(parent, [...(children.get(parent) ?? []), node]);
  }
  const position = (node: Record_) =>
    String((node.parentIndex as Record_ | undefined)?.position ?? "");
  for (const list of children.values())
    list.sort((a, b) => (position(a) < position(b) ? -1 : position(a) > position(b) ? 1 : 0));
  return { byId, children };
}

/**
 * CSS declarations as the file's Tailwind classes. `class` is a class as it stands; `look` one of
 * the layer's own look that a use of a component does not carry to its place.
 */
const classesOf = (css: ReadonlyArray<readonly [string, string]>) =>
  css
    .flatMap(([property, value]) =>
      property === "class" || property === "look"
        ? [value]
        : property === "font-size" && /^[\d.]+px$/u.test(value)
          ? [`text-[${value}]`]
          : broughtClassesFor(property, value),
    )
    .join(" ")
    // A class stands inside an attribute: a face named in quotes must not end it.
    .replaceAll('"', "&quot;");

/** A geometry blob's commands as an SVG path. */
function pathOf(blob: Uint8Array | undefined): string {
  if (!blob) return "";
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const counts: Record<number, number> = { 0: 0, 1: 1, 2: 1, 3: 2, 4: 3 };
  const letters: Record<number, string> = { 0: "Z", 1: "M", 2: "L", 3: "Q", 4: "C" };
  let d = "";
  for (let at = 0; at < blob.length;) {
    const command = blob[at]!;
    const count = counts[command];
    if (count === undefined || at + 1 + count * 8 > blob.length) break;
    at += 1;
    const points: string[] = [];
    for (let index = 0; index < count; index++) {
      points.push(
        `${Math.round(view.getFloat32(at, true) * 100) / 100} ${Math.round(view.getFloat32(at + 4, true) * 100) / 100}`,
      );
      at += 8;
    }
    d += `${letters[command]}${points.join(" ")}`;
  }
  return d;
}

/**
 * A vector network (what Figma keeps of a vector it has not outlined): its vertices, the segments
 * between them (cubic when a tangent is set) and the regions they close, scaled from the size it
 * was drawn at to the layer's. Each region's loops a path to fill; every segment, chained, the
 * path a stroke follows.
 */
function networkOf(
  blob: Uint8Array | undefined,
  scaleX: number,
  scaleY: number,
): { readonly fills: ReadonlyArray<{ d: string; rule: string }>; readonly stroke: string } | null {
  if (!blob || blob.length < 12) return null;
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const u32 = (at: number) => view.getUint32(at, true);
  const f32 = (at: number) => view.getFloat32(at, true);
  const vertexCount = u32(0);
  const segmentCount = u32(4);
  const regionCount = u32(8);
  if (12 + vertexCount * 12 + segmentCount * 28 > blob.length) return null;
  const round = (value: number) => Math.round(value * 100) / 100;
  const vertices: Array<readonly [number, number]> = [];
  let at = 12;
  for (let index = 0; index < vertexCount; index++, at += 12)
    vertices.push([f32(at + 4) * scaleX, f32(at + 8) * scaleY]);
  const segments: Array<{
    start: number;
    end: number;
    a: readonly [number, number];
    b: readonly [number, number];
  }> = [];
  for (let index = 0; index < segmentCount; index++, at += 28) {
    segments.push({
      start: u32(at + 4),
      a: [f32(at + 8) * scaleX, f32(at + 12) * scaleY],
      end: u32(at + 16),
      b: [f32(at + 20) * scaleX, f32(at + 24) * scaleY],
    });
  }
  const point = (index: number) => {
    const vertex = vertices[index] ?? [0, 0];
    return `${round(vertex[0])} ${round(vertex[1])}`;
  };
  /** A segment drawn from one end to the other, forwards or back. */
  const piece = (segment: (typeof segments)[number], forwards: boolean) => {
    const [from, to, out, back] = forwards
      ? [segment.start, segment.end, segment.a, segment.b]
      : [segment.end, segment.start, segment.b, segment.a];
    const straight = out[0] === 0 && out[1] === 0 && back[0] === 0 && back[1] === 0;
    if (straight) return { from, to, d: `L${point(to)}` };
    const [fx, fy] = vertices[from] ?? [0, 0];
    const [tx, ty] = vertices[to] ?? [0, 0];
    return {
      from,
      to,
      d: `C${round(fx + out[0])} ${round(fy + out[1])} ${round(tx + back[0])} ${round(ty + back[1])} ${point(to)}`,
    };
  };
  /** Segments chained end to start, each a new subpath where the chain breaks. */
  const chain = (list: ReadonlyArray<number>, close: boolean) => {
    let d = "";
    let current = -1;
    let first = -1;
    list.forEach((index, place) => {
      const segment = segments[index];
      if (!segment) return;
      let forwards = segment.start === current || current === -1;
      if (current === -1 && place + 1 < list.length) {
        const next = segments[list[place + 1]!];
        forwards = !(next && (next.start === segment.start || next.end === segment.start));
      } else if (segment.end === current) forwards = false;
      const drawn = piece(segment, forwards);
      if (drawn.from !== current) {
        if (close && d) d += "Z";
        d += `M${point(drawn.from)}`;
        first = drawn.from;
      }
      d += drawn.d;
      current = drawn.to;
    });
    return d && close && current === first ? `${d}Z` : d;
  };
  const fills: Array<{ d: string; rule: string }> = [];
  // A region: its style with the winding rule in its lowest bit (1: non-zero), its loop count,
  // then each loop's segment count and segments.
  for (let region = 0; region < regionCount && at + 8 <= blob.length; region++) {
    const rule = (u32(at) & 1) === 1 ? "nonzero" : "evenodd";
    const loops = u32(at + 4);
    at += 8;
    let d = "";
    for (let loop = 0; loop < loops && at + 4 <= blob.length; loop++) {
      const count = u32(at);
      at += 4;
      const list: number[] = [];
      for (let index = 0; index < count && at + 4 <= blob.length; index++, at += 4)
        list.push(u32(at));
      d += chain(list, true);
    }
    if (d) fills.push({ d, rule });
  }
  return {
    fills,
    stroke: chain(
      segments.map((_, index) => index),
      false,
    ),
  };
}

/**
 * A shape's paint: a colour as its attribute; a theme variable as the class that names it
 * (`fill-dark-900`), since an attribute cannot take `var()`.
 */
const svgColor = (attribute: "fill" | "stroke", color: string) => {
  const variable = /^var\(--color-([\w-]+)\)$/u.exec(color)?.[1];
  return variable ? ` class="${attribute}-${variable}"` : ` ${attribute}="${color}"`;
};

/** Path data past which a drawing is a picture file of the design rather than inline markup. */
const LARGE_DRAWING = 4_000;

/** Forty hex digits for a text, as Figma names its pictures: five FNV-1a hashes of it. */
function contentHash(text: string): string {
  let out = "";
  for (let seed = 0; seed < 5; seed++) {
    let hash = (0x811c9dc5 ^ (seed * 0x9e3779b9)) >>> 0;
    for (let index = 0; index < text.length; index++) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    out += hash.toString(16).padStart(8, "0");
  }
  return out;
}

/** A component set: Figma writes one as a frame that holds a component's variants (its state group). */
const isComponentSet = (node: Record_ | undefined) =>
  node !== undefined &&
  (node.type === "COMPONENT_SET" || (node.type === "FRAME" && node.isStateGroup === true));

const VECTORS = new Set([
  "VECTOR",
  "BOOLEAN_OPERATION",
  "STAR",
  "LINE",
  "REGULAR_POLYGON",
  "ELLIPSE",
]);
const CONTAINERS = new Set(["FRAME", "GROUP", "SYMBOL", "INSTANCE", "SECTION", "COMPONENT_SET"]);
/** Figma writes a rectangle with corners as its own type. */
const RECTANGLES = new Set(["RECTANGLE", "ROUNDED_RECTANGLE"]);

/**
 * A text's line height as CSS. Figma writes its auto line height (the font's own, CSS's `normal`)
 * as 100 percent, and a percent a person set as a `RAW` multiplier; pixels stay pixels.
 */
function lineHeightOf(value: KiwiValue | undefined): string {
  const lineHeight = (value ?? {}) as Record_;
  const amount = num(lineHeight.value);
  if (lineHeight.units === "PIXELS" && amount > 0) return px(amount);
  if (lineHeight.units === "RAW" && amount > 0) return String(Math.round(amount * 100) / 100);
  if (lineHeight.units === "PERCENT" && amount > 0 && amount !== 100)
    return String(Math.round(amount) / 100);
  return "normal";
}

/** Figma's paint transform, read as the map from a layer's own unit square into the paint's. */
function paintMatrix(paint: Record_) {
  const m = (paint.transform ?? {}) as Record_;
  return {
    a: num(m.m00, 1),
    b: num(m.m01),
    c: num(m.m02),
    d: num(m.m10),
    e: num(m.m11, 1),
    f: num(m.m12),
  };
}

/** Where a point of the paint's own square stands in the layer's unit square. */
function fromPaint(paint: Record_, x: number, y: number): readonly [number, number] {
  const { a, b, c, d, e, f } = paintMatrix(paint);
  const det = a * e - b * d || 1;
  const dx = x - c;
  const dy = y - f;
  return [(e * dx - b * dy) / det, (-d * dx + a * dy) / det];
}

/**
 * A picture cropped (Figma's STRETCH with a transform) or tiled is a ground of its layer: an
 * `<img>` cannot show part of its picture.
 */
function standsAsPicture(paint: Record_): boolean {
  if (paint.imageScaleMode === "TILE") return false;
  if (paint.imageScaleMode !== "STRETCH" || paint.transform === undefined) return true;
  const { a, b, c, d, e, f } = paintMatrix(paint);
  return (
    Math.abs(a - 1) + Math.abs(b) + Math.abs(c) + Math.abs(d) + Math.abs(e - 1) + Math.abs(f) <
    0.001
  );
}

/** Figma's blend modes as CSS's; its linear ones as the nearest CSS has. */
const BLENDS: Readonly<Record<string, string>> = {
  DARKEN: "darken",
  MULTIPLY: "multiply",
  LINEAR_BURN: "multiply",
  COLOR_BURN: "color-burn",
  LIGHTEN: "lighten",
  SCREEN: "screen",
  LINEAR_DODGE: "plus-lighter",
  COLOR_DODGE: "color-dodge",
  OVERLAY: "overlay",
  SOFT_LIGHT: "soft-light",
  HARD_LIGHT: "hard-light",
  DIFFERENCE: "difference",
  EXCLUSION: "exclusion",
  HUE: "hue",
  SATURATION: "saturation",
  COLOR: "color",
  LUMINOSITY: "luminosity",
};

/** Figma's transitions as Play's motions: the way the next screen comes in. */
const MOTIONS: Readonly<Record<string, string>> = {
  DISSOLVE: "fade",
  FADE: "fade",
  SLIDE_FROM_RIGHT: "slide",
  PUSH_FROM_RIGHT: "slide",
  MOVE_FROM_RIGHT: "slide",
  SLIDE_OUT_TO_LEFT: "slide",
  MOVE_OUT_TO_LEFT: "slide",
  SLIDE_FROM_LEFT: "slide-right",
  PUSH_FROM_LEFT: "slide-right",
  MOVE_FROM_LEFT: "slide-right",
  SLIDE_OUT_TO_RIGHT: "slide-right",
  MOVE_OUT_TO_RIGHT: "slide-right",
  SLIDE_FROM_BOTTOM: "up",
  PUSH_FROM_BOTTOM: "up",
  MOVE_FROM_BOTTOM: "up",
  SLIDE_OUT_TO_TOP: "up",
  MOVE_OUT_TO_TOP: "up",
  SLIDE_FROM_TOP: "down",
  PUSH_FROM_TOP: "down",
  MOVE_FROM_TOP: "down",
  SLIDE_OUT_TO_BOTTOM: "down",
  MOVE_OUT_TO_BOTTOM: "down",
  SMART_ANIMATE: "smart",
  MAGIC_MOVE: "smart",
};

/** The keys Figma names by their codes, as a page's key names them (`KeyboardEvent.key`). */
const KEY_CODES: Readonly<Record<number, string>> = {
  8: "Backspace",
  13: "Enter",
  32: "Space",
  33: "PageUp",
  34: "PageDown",
  35: "End",
  36: "Home",
  37: "ArrowLeft",
  38: "ArrowUp",
  39: "ArrowRight",
  40: "ArrowDown",
  46: "Delete",
};
/** Shift, Ctrl, Alt, ⌘ (both): a key held with the one pressed. */
const MODIFIER_CODES = new Set([16, 17, 18, 91, 93]);

/**
 * The key a key press of Figma's prototype starts by: its one key that is no modifier, a letter
 * small; null for none, a key held with ⌘, Ctrl or Alt (Shift is no matter), or a pad's button.
 */
function keyOfCodes(event: Record_): string | null {
  const trigger = (event.keyTrigger ?? {}) as Record_;
  if (trigger.triggerDevice !== undefined && trigger.triggerDevice !== "KEYBOARD") return null;
  const codes = ((trigger.keyCodes ?? []) as ReadonlyArray<unknown>).filter(
    (code): code is number => typeof code === "number",
  );
  if (codes.some((code) => MODIFIER_CODES.has(code) && code !== 16)) return null;
  const pressed = codes.filter((code) => !MODIFIER_CODES.has(code));
  if (pressed.length !== 1) return null;
  const code = pressed[0]!;
  if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90))
    return String.fromCharCode(code).toLowerCase();
  if (code >= 112 && code <= 123) return `F${String(code - 111)}`;
  return KEY_CODES[code] ?? null;
}

/**
 * What starts a press of Figma's prototype, in Play's starts (`starts.ts`): its click, its press
 * down or up, held or dragged a press; the pointer entering, on or leaving it hover; its delay
 * (written in seconds) and its key; null for what Play has none of (a sound, a film's moment, a
 * pad, a key held with ⌘).
 */
function startOfEvent(kind: string, event: Record_): PlayStart | null {
  switch (kind) {
    case "ON_CLICK":
    case "ON_PRESS":
    case "MOUSE_DOWN":
    case "MOUSE_UP":
    case "DRAG":
      return { kind: "press" };
    case "ON_HOVER":
    case "MOUSE_ENTER":
    case "MOUSE_IN":
    case "MOUSE_LEAVE":
    case "MOUSE_OUT":
      return { kind: "hover" };
    case "AFTER_TIMEOUT":
      return { kind: "delay", ms: Math.round(num(event.transitionTimeout, 0.8) * 1000) };
    case "ON_KEY_DOWN": {
      const key = keyOfCodes(event);
      return key === null ? null : { kind: "key", key };
    }
    default:
      return null;
  }
}

/** A film as a page plays it: by itself, looped and muted (as Figma plays a fill), its first picture first. */
const filmTag = (
  film: { readonly src: string; readonly poster: string | null },
  classes: string,
  named = "",
) =>
  `<video src="${film.src}"${film.poster ? ` poster="${film.poster}"` : ""} autoplay muted loop playsinline class="${classes}"${named}></video>`;

/** Solid lines laid on each other as the one colour they make, the top one over the rest. */
function laidColor(strokes: ReadonlyArray<Record_>): string {
  let [r, g, b, a] = [0, 0, 0, 0];
  for (const paint of strokes) {
    const color = (paint.color ?? {}) as Record_;
    const alpha = num(color.a, 1) * num(paint.opacity, 1);
    const out = alpha + a * (1 - alpha);
    if (out <= 0) continue;
    const mix = (top: number, under: number) => (top * alpha + under * a * (1 - alpha)) / out;
    [r, g, b, a] = [mix(num(color.r), r), mix(num(color.g), g), mix(num(color.b), b), out];
  }
  return cssColor({ r, g, b, a }, 1);
}

/** How much grain Figma's noise or grain lays on, as the design's grain takes it (0–1). */
function grainOf(source: Record_): number {
  const color = (source.color ?? {}) as Record_;
  const amount = num(source.opacity, num(color.a, 0.2));
  return Math.round(Math.min(0.6, Math.max(0.05, amount)) * 100) / 100;
}

/**
 * A picture's colour adjustments as CSS filters where CSS has one (exposure and brightness as
 * brightness, contrast, vibrance as saturation), and how many it has that CSS has none for
 * (warmth, tint, highlights, shadows, detail, a vignette). Figma's run from -1 to 1.
 */
function pictureFilter(paint: Record_): { readonly css: string | null; readonly rest: number } {
  const adjust = {
    ...((paint.filterColorAdjust ?? {}) as Record_),
    ...((paint.paintFilter ?? {}) as Record_),
  };
  const value = (name: string) => num(adjust[name]);
  const out: string[] = [];
  const light = (1 + value("exposure")) * (1 + value("brightness"));
  if (Math.abs(light - 1) > 0.005) out.push(`brightness(${round2(light)})`);
  if (Math.abs(value("contrast")) > 0.005) out.push(`contrast(${round2(1 + value("contrast"))})`);
  const vivid = value("vibrance") || value("saturation");
  if (Math.abs(vivid) > 0.005) out.push(`saturate(${round2(1 + vivid)})`);
  const rest = ["temperature", "tint", "highlights", "shadows", "detail", "vignette"].filter(
    (name) => Math.abs(value(name)) > 0.005,
  ).length;
  return { css: out.length > 0 ? out.join(" ") : null, rest };
}

/** Where a frame opened over another stands, by Figma's overlay position. */
const OVERLAY_PLACES: Readonly<Record<string, string>> = {
  TOP_LEFT: "top",
  TOP_CENTER: "top",
  TOP_RIGHT: "top",
  BOTTOM_LEFT: "bottom",
  BOTTOM_CENTER: "bottom",
  BOTTOM_RIGHT: "bottom",
  MANUAL: "by",
};

/**
 * A frame's shown layout grids as the design's (`columns 12 gutter 24 margin 80; grid 8`): Figma's
 * stripes along x columns, along y rows; stretched ones as they are, centred ones by the margin
 * that centres them, ones kept to a side by that side's margin.
 */
function gridsOf(node: Record_, width: number, height: number): string | null {
  const grids = ((node.layoutGrids ?? []) as ReadonlyArray<Record_>).flatMap(
    (grid): LayoutGrid[] => {
      if (grid.visible === false) return [];
      if (grid.pattern === "GRID") {
        const size = num(grid.sectionSize, 10);
        return size >= 1 ? [{ kind: "grid", size: round2(size) }] : [];
      }
      const kind = grid.axis === "Y" ? "rows" : "columns";
      const count = Math.round(num(grid.numSections));
      if (count < 1) return [];
      const gutter = num(grid.gutterSize);
      const length = kind === "columns" ? width : height;
      const covered = count * num(grid.sectionSize) + (count - 1) * gutter;
      const margin =
        grid.type === "CENTER"
          ? Math.max(0, (length - covered) / 2)
          : Math.max(0, num(grid.offset));
      return [{ kind, count, gutter: round2(gutter), margin: round2(margin) }];
    },
  );
  return writeGrids(grids);
}

/** Figma's boolean operations as the design's joins. */
const JOINS: Readonly<Record<string, string>> = {
  UNION: "unite",
  SUBTRACT: "subtract",
  INTERSECT: "intersect",
  XOR: "exclude",
};

/** A side kept at the middle of its frame: `calc(50% - 15px)`. */
const fromMiddle = (offset: number) =>
  `calc(50% ${offset < 0 ? "-" : "+"} ${Math.round(Math.abs(offset) * 100) / 100}px)`;

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * A picture's place on its layer as a background's size and position: filling it, fitting in it,
 * or the part a crop shows (the layer's square read into the picture's, so the picture is that
 * many times the layer's size and moved by where the crop starts).
 */
function pictureFit(
  paint: Record_,
  width: number,
  height: number,
): { readonly size: string; readonly position: string } {
  if (paint.imageScaleMode === "FIT") return { size: "contain", position: "center" };
  if (paint.imageScaleMode !== "STRETCH") return { size: "cover", position: "center" };
  const { a, c, e, f } = paintMatrix(paint);
  if (a <= 0 || e <= 0) return { size: "100% 100%", position: "0 0" };
  const wide = width / a;
  const tall = height / e;
  return {
    size: `${round2(wide)}px ${round2(tall)}px`,
    position: `${round2(-c * wide)}px ${round2(-f * tall)}px`,
  };
}

const WEIGHTS: ReadonlyArray<readonly [RegExp, number]> = [
  [/thin|hairline/iu, 100],
  [/extra\s*light|ultra\s*light/iu, 200],
  [/light/iu, 300],
  [/medium/iu, 500],
  [/semi\s*bold|demi\s*bold/iu, 600],
  [/extra\s*bold|ultra\s*bold/iu, 800],
  [/black|heavy/iu, 900],
  [/bold/iu, 700],
];

/**
 * A component set's variants (each named `Size=md, State=Hover`) as one part when they share one
 * structure: every element and word in the same place, only their looks differing. Each element
 * keeps the classes all variants share; a class only some have is written for their choices
 * (`data-[size=sm]:` on the root, `in-[[data-size=sm]]:` inside it), and the root carries each
 * choice as `data-<property>="{property}"`. Variants drawn differently stand whole side by side, each
 * shown only for its own choices. Null when their names say no properties.
 */
/** Each variant's choices by its name (`Size=md, State=Hover`); null when the names say none. */
function variantChoices(
  names: ReadonlyArray<string>,
): ReadonlyArray<ReadonlyArray<readonly [string, string]>> | null {
  if (names.length < 2) return null;
  const choicesOf = names.map((name) =>
    name.split(",").map((pair) => {
      const [key, value] = pair.split("=").map((part) => slug(part ?? ""));
      return key && value && pair.includes("=") ? ([key, value] as const) : null;
    }),
  );
  if (choicesOf.some((pairs) => pairs.some((pair) => pair === null))) return null;
  const pairsOf = choicesOf as ReadonlyArray<ReadonlyArray<readonly [string, string]>>;
  const keys = pairsOf[0]!.map(([key]) => key);
  if (pairsOf.some((pairs) => pairs.map(([key]) => key).join() !== keys.join())) return null;
  return pairsOf;
}

/**
 * A variant's look while the pointer is on it (`hover`) or presses it (`active`): the classes of
 * the variant its prototype changes it to there, written for the variant it is.
 */
interface VariantState {
  readonly from: number;
  readonly to: number;
  readonly on: "hover" | "active";
}

function mergeVariants(
  variants: ReadonlyArray<{ readonly name: string; readonly html: string }>,
  states: ReadonlyArray<VariantState> = [],
): {
  readonly html: string;
  readonly props: string;
  readonly attributes: ReadonlyArray<string>;
  /** States drawn as no look: the variants stand whole each, as they are drawn differently. */
  readonly statesLost: number;
} | null {
  const pairsOf = variantChoices(variants.map((variant) => variant.name));
  if (pairsOf === null) return null;
  const keys = pairsOf[0]!.map(([key]) => key);
  const trees = variants.map((variant) => parseFragment(variant.html));
  const choices = keys.map((key, index) => {
    const values: string[] = [];
    for (const pairs of pairsOf)
      if (!values.includes(pairs[index]![1])) values.push(pairs[index]![1]);
    return ` ${key}="${values.join(" | ")}"`;
  });
  const attributes = pairsOf.map((pairs) =>
    pairs.map(([key, value]) => ` ${key}="${value}"`).join(""),
  );
  type Node = DefaultTreeAdapterTypes.ChildNode;
  const elementsOf = (node: DefaultTreeAdapterTypes.ParentNode) =>
    node.childNodes.filter((child): child is DefaultTreeAdapterTypes.Element => "tagName" in child);
  const wordsOf = (node: DefaultTreeAdapterTypes.ParentNode) =>
    node.childNodes
      .filter((child: Node) => child.nodeName === "#text")
      .map((child) => (child as DefaultTreeAdapterTypes.TextNode).value.trim())
      .join(" ");
  /** Every attribute but the classes, as one text: a path's shape, a picture, a name. */
  const restOf = (node: DefaultTreeAdapterTypes.Element) =>
    node.attrs
      .filter((attribute) => attribute.name !== "class")
      .map((attribute) => `${attribute.name}=${attribute.value}`)
      .join(" ");
  const same = (nodes: ReadonlyArray<DefaultTreeAdapterTypes.ParentNode>): boolean => {
    const first = nodes[0]!;
    const kids = elementsOf(first);
    return (
      nodes.every((node) => {
        const own = elementsOf(node);
        return (
          own.length === kids.length &&
          wordsOf(node) === wordsOf(first) &&
          own.every(
            (kid, index) =>
              kid.tagName === kids[index]!.tagName && restOf(kid) === restOf(kids[index]!),
          )
        );
      }) && kids.every((_, index) => same(nodes.map((node) => elementsOf(node)[index]!)))
    );
  };
  const condition = (pairs: ReadonlyArray<readonly [string, string]>) =>
    pairs.map(([key, value]) => `[data-${key}=${value}]`).join("");
  // Tailwind's own words for "for these choices": on the root, each choice a data variant; inside
  // it, the root that holds them all (`in-[…]`). No `&`, so a file reads as it is written.
  const onRoot = (pairs: ReadonlyArray<readonly [string, string]>) =>
    pairs.map(([key, value]) => `data-[${key}=${value}]:`).join("");
  const inRoot = (pairs: ReadonlyArray<readonly [string, string]>) => `in-[${condition(pairs)}]:`;
  if (!same(trees)) {
    // Drawn differently (another icon, another layer): each variant stands whole in one root,
    // shown only for its choices, the root taking the instance's place.
    const DISPLAY = /^(flex|inline-flex|grid|inline-grid|block|inline-block|hidden)$/u;
    const shown = trees.map((tree, index) => {
      const root = elementsOf(tree)[0]!;
      const attribute = root.attrs.find((entry) => entry.name === "class");
      const list = (attribute?.value ?? "").split(/\s+/u).filter(Boolean);
      const display = list.find((name) => DISPLAY.test(name) && name !== "hidden") ?? "block";
      const next = [
        "hidden",
        `${inRoot(pairsOf[index]!)}${display}`,
        ...list.filter((name) => !DISPLAY.test(name)),
      ].join(" ");
      if (attribute) attribute.value = next;
      else root.attrs.push({ name: "class", value: next });
      return serialize(tree).replace(/^/gmu, "  ").trimEnd();
    });
    const data = keys.map((key) => ` data-${key}="{${key}}"`).join("");
    return {
      html: `  <div class="flex"${data}>\n${shown.join("\n")}\n  </div>`,
      props: choices.join(""),
      attributes,
      statesLost: states.length,
    };
  }
  const merge = (nodes: ReadonlyArray<DefaultTreeAdapterTypes.Element>, root: boolean) => {
    const classes = nodes.map((node) =>
      (node.attrs.find((attribute) => attribute.name === "class")?.value ?? "")
        .split(/\s+/u)
        .filter(Boolean),
    );
    const shared = classes[0]!.filter((name) => classes.every((list) => list.includes(name)));
    const own = classes.flatMap((list, index) =>
      list
        .filter((name) => !shared.includes(name))
        .map((name) =>
          root ? `${onRoot(pairsOf[index]!)}${name}` : `${inRoot(pairsOf[index]!)}${name}`,
        ),
    );
    // Hovered or pressed, a variant wears what the one it changes to has and it has not: on the
    // root as its own state, inside it under the root in that state (outranking its rest).
    const worn = states.flatMap(({ from, to, on }) =>
      classes[to]!.filter((name) => !classes[from]!.includes(name)).map((name) =>
        root
          ? `${onRoot(pairsOf[from]!)}${on}:${name}`
          : `[${condition(pairsOf[from]!)}:${on}_&]:${name}`,
      ),
    );
    const target = nodes[0]!;
    const all = [...shared, ...own, ...worn].join(" ");
    const attribute = target.attrs.find((entry) => entry.name === "class");
    if (attribute) attribute.value = all;
    else if (all) target.attrs.push({ name: "class", value: all });
    const kids = nodes.map((node) => elementsOf(node));
    kids[0]!.forEach((_, index) =>
      merge(
        kids.map((list) => list[index]!),
        false,
      ),
    );
  };
  const roots = trees.map((tree) => elementsOf(tree)[0]!);
  merge(roots, true);
  for (const key of keys) roots[0]!.attrs.push({ name: `data-${key}`, value: `{${key}}` });
  return { html: serialize(trees[0]!), props: choices.join(""), attributes, statesLost: 0 };
}

/**
 * A text's words with the styles some of them carry beside the text's own (Figma's per-character
 * style ids and their table of overrides): each run of one override a `span` with what it changes
 * (weight, slant, size, colour, a line through or under it, spacing), the rest the text's words.
 */
function styledRuns(
  node: Record_,
  text: string,
  family: string,
  colorOf: (paint: Record_) => string,
  from = 0,
  to = [...text].length,
): string {
  const data = (node.textData ?? {}) as Record_;
  const ids = Array.isArray(data.characterStyleIDs)
    ? (data.characterStyleIDs as ReadonlyArray<number>)
    : [];
  const words = (part: string) => escapeText(part).replace(/\n/gu, "<br />");
  // Each character's style id by its place in the text (code points, as Figma counts them).
  const characters = [...text];
  if (ids.length === 0) return words(characters.slice(from, to).join(""));
  const table = new Map<number, Record_>();
  for (const entry of (data.styleOverrideTable ?? []) as ReadonlyArray<Record_>) {
    table.set(num(entry.styleID), entry);
  }
  let out = "";
  let start = from;
  const run = (from: number, to: number) => {
    const part = characters.slice(from, to).join("");
    const override = table.get(ids[from] ?? 0);
    if (!override) return words(part);
    const css: Array<readonly [string, string]> = [];
    const font = (override.fontName ?? {}) as Record_;
    if (typeof font.family === "string" && font.family !== family) {
      css.push(["font-family", /\s/u.test(font.family) ? `"${font.family}"` : font.family]);
    }
    if (typeof font.style === "string") {
      const weight = WEIGHTS.find(([pattern]) => pattern.test(String(font.style)))?.[1] ?? 400;
      css.push(["font-weight", String(weight)]);
      if (/italic/iu.test(String(font.style))) css.push(["font-style", "italic"]);
    }
    if (typeof override.fontSize === "number") css.push(["font-size", px(override.fontSize)]);
    const paint = paintsOf(override.fillPaints).at(-1);
    if (paint?.type === "SOLID") css.push(["color", colorOf(paint)]);
    if (override.textDecoration === "UNDERLINE") css.push(["text-decoration-line", "underline"]);
    else if (override.textDecoration === "STRIKETHROUGH")
      css.push(["text-decoration-line", "line-through"]);
    const spacing = (override.letterSpacing ?? {}) as Record_;
    if (typeof spacing.value === "number") {
      css.push([
        "letter-spacing",
        spacing.units === "PERCENT" ? `${spacing.value / 100}em` : px(spacing.value),
      ]);
    }
    const classes = classesOf(css);
    const styled = classes ? `<span class="${classes}">${words(part)}</span>` : words(part);
    // Words that link out (Figma's hyperlink on a run) are a link.
    const url = ((override.hyperlink ?? {}) as Record_).url;
    return typeof url === "string" && url
      ? `<a href="${escapeAttribute(url)}" target="_blank">${styled}</a>`
      : styled;
  };
  for (let at = from + 1; at <= to; at++) {
    if (at === to || (ids[at] ?? 0) !== (ids[start] ?? 0)) {
      out += run(start, at);
      start = at;
    }
  }
  return out;
}

/** How far each level of a list stands in from the one around it, as Figma lays it. */
const LIST_INDENT = "1.5em";

/**
 * A text whose paragraphs are list items (Figma's `textData.lines`, one per paragraph) as real
 * lists: each run of items a `ul` or `ol`, a deeper item a list inside the item before it, a plain
 * paragraph a `p`. Null when no paragraph is a list item.
 */
function textWithLists(
  node: Record_,
  text: string,
  family: string,
  colorOf: (paint: Record_) => string,
): string | null {
  const lines = (((node.textData ?? {}) as Record_).lines ?? []) as ReadonlyArray<Record_>;
  const kindOf = (line: Record_ | undefined) =>
    line?.lineType === "ORDERED_LIST" ? "ol" : line?.lineType === "UNORDERED_LIST" ? "ul" : null;
  const characters = [...text];
  const spaced = num(node.paragraphSpacing) > 0 && characters.includes("\n");
  if (!spaced && !lines.some((line) => kindOf(line) !== null)) return null;
  const paragraphs: Array<readonly [number, number]> = [];
  for (let at = 0, start = 0; at <= characters.length; at++) {
    if (at === characters.length || characters[at] === "\n") {
      paragraphs.push([start, at]);
      start = at + 1;
    }
  }
  const open: Array<"ul" | "ol"> = [];
  let out = "";
  const close = () => {
    out += `</li></${open.pop()}>`;
  };
  paragraphs.forEach(([from, to], index) => {
    const line = lines[index];
    const kind = kindOf(line);
    const level = kind === null ? 0 : Math.max(1, Math.min(5, num(line?.indentationLevel, 1)));
    const words = from === to ? "<br />" : styledRuns(node, text, family, colorOf, from, to);
    while (open.length > level) close();
    if (
      kind !== null &&
      open.length === level &&
      (open.at(-1) !== kind || line?.isFirstLineOfList === true)
    )
      close();
    if (kind === null) {
      out += `<p>${words}</p>`;
      return;
    }
    if (open.length === level) {
      out += `</li><li>${words}`;
      return;
    }
    while (open.length < level) {
      out += `<${kind} class="${kind === "ol" ? "list-decimal" : "list-disc"} ps-[${LIST_INDENT}]"><li>`;
      open.push(kind);
    }
    out += words;
  });
  while (open.length > 0) close();
  return out;
}

/**
 * The document as design files. `taken` says which files the design already has, so new names
 * never overwrite them.
 */
export function figmaToDesign(
  document: FigmaDocument,
  taken: (file: string) => boolean,
  progress?: (stage: "components" | "screens", done: number, total: number) => void,
): FigmaImport {
  const tree = treeOf(document.nodes);
  const files: Array<{ file: string; text: string }> = [];
  const used = new Set<string>();
  const free = (stem: string, folder = "") => {
    for (let index = 1; ; index++) {
      const file = `${folder}${index === 1 ? stem : `${stem}-${index}`}.html`;
      if (!taken(file) && !used.has(file)) {
        used.add(file);
        return file;
      }
    }
  };
  let missing = 0;
  const pictures = new Map<string, Uint8Array>();
  let picturesMissing = 0;
  const families = new Map<string, Set<number>>();

  // Variables: one CSS variable per name; each collection's modes an axis of the theme, its first
  // mode the base. A file names a variable (and a collection) by its guid or, published, its key.
  const refOf = (reference: KiwiValue | undefined): string => {
    const record = reference as Record_ | undefined;
    if (!record) return "";
    if (record.guid) return idOf(record.guid);
    const key = (record.assetRef as Record_ | undefined)?.key;
    return typeof key === "string" ? `key:${key}` : "";
  };
  const keysOf = (node: Record_) => [
    idOf(node.guid),
    ...(typeof node.key === "string" ? [`key:${node.key}`] : []),
  ];
  /** Each collection: the axis it is, and each mode's value of it (the first: none, the base). */
  const collections = new Map<string, { axis: string; base: string; modes: Map<string, string> }>();
  const axes = new Set<string>();
  for (const node of tree.byId.values()) {
    if (node.type !== "VARIABLE_SET") continue;
    const list = (node.variableSetModes ?? []) as ReadonlyArray<Record_>;
    const names = list.map((mode) => slug(String(mode.name ?? "mode")));
    // Light and dark are the theme every design has; any other collection an axis of its own.
    let axis =
      names.includes("dark") && list.length <= 2 ? "theme" : slug(String(node.name ?? "set"));
    for (let index = 2; axes.has(axis); index++)
      axis = `${slug(String(node.name ?? "set"))}-${index}`;
    if (list.length > 1) axes.add(axis);
    const modes = new Map<string, string>();
    list.forEach((mode, index) => modes.set(idOf(mode.id), index === 0 ? "" : names[index]!));
    for (const key of keysOf(node)) collections.set(key, { axis, base: names[0] ?? "", modes });
  }
  const PREFIX: ReadonlyArray<readonly [RegExp, string]> = [
    [/CORNER_RADIUS/u, "--radius-"],
    [/FONT_SIZE/u, "--text-"],
    [/LINE_HEIGHT/u, "--leading-"],
    [/FONT_STYLE|FONT_WEIGHT/u, "--font-weight-"],
    [/GAP|WIDTH_HEIGHT/u, "--spacing-"],
  ];
  const prefixOf = (node: Record_) => {
    if (node.variableResolvedType === "COLOR") return "--color-";
    if (node.variableResolvedType !== "FLOAT") return "--";
    const scopes = ((node.variableScopes ?? []) as ReadonlyArray<string>).join(" ");
    return PREFIX.find(([pattern]) => pattern.test(scopes))?.[1] ?? "--";
  };
  type Value = { readonly alias: string } | { readonly css: string };
  const valueOf = (node: Record_, data: Record_ | undefined): Value | null => {
    const value = (data?.value ?? {}) as Record_;
    if (value.alias) return { alias: refOf(value.alias) };
    if (value.colorValue) return { css: cssColor(value.colorValue) };
    if (typeof value.floatValue === "number") {
      const unitless = /--(font-weight|leading)-/u.test(prefixOf(node)) && value.floatValue < 10;
      return {
        css:
          prefixOf(node) === "--font-weight-" || unitless
            ? String(value.floatValue)
            : px(value.floatValue),
      };
    }
    if (typeof value.textValue === "string") return { css: JSON.stringify(value.textValue) };
    if (typeof value.boolValue === "boolean") return { css: value.boolValue ? "1" : "0" };
    return null;
  };
  /** A variable's values by mode: the theme's line for each. */
  const variables = new Map<string, string>();
  const valuesOf = new Map<string, Array<{ mode: string; axis: string; value: Value }>>();
  const byName = new Map<string, string>();
  for (const node of tree.byId.values()) {
    if (node.type !== "VARIABLE") continue;
    const collection = collections.get(refOf(node.variableSetID));
    const values = (
      ((node.variableDataValues as Record_ | undefined)?.entries ?? []) as ReadonlyArray<Record_>
    ).flatMap((entry) => {
      const value = valueOf(node, entry.variableData as Record_ | undefined);
      return value
        ? [
            {
              mode: collection?.modes.get(idOf(entry.modeID)) ?? "",
              axis: collection?.axis ?? "",
              value,
            },
          ]
        : [];
    });
    // A group that only says the kind (`Colour/Dark/700`, `Spacing/xs`) is the prefix already.
    const path = String(node.name ?? "value").split("/");
    const kind = prefixOf(node).replace(/^--|-$/gu, "");
    if (
      path.length > 1 &&
      new RegExp(`^(${kind}s?|colou?rs?|sizes?|${kind.split("-")[0]})$`, "iu").test(path[0]!.trim())
    ) {
      path.shift();
    }
    const own = `${prefixOf(node)}${slug(path.join("-"))}`;
    // The same name in two collections with the same value is one variable, the other's modes
    // joining it; with another value, the second is named by its collection too.
    const base = (list: ReadonlyArray<{ mode: string; value: Value }>) =>
      JSON.stringify(list.find((entry) => entry.mode === "")?.value ?? null);
    const same = byName.get(own);
    const sameValue = same !== undefined && base(valuesOf.get(same) ?? []) === base(values);
    const name =
      same === undefined || sameValue
        ? own
        : `${prefixOf(node)}${collection?.axis ?? "set"}-${own.slice(prefixOf(node).length)}`;
    for (const key of keysOf(node)) variables.set(key, name);
    if (sameValue) {
      valuesOf.get(name)!.push(...values.filter((entry) => entry.mode !== ""));
    } else {
      byName.set(own, name);
      valuesOf.set(name, values);
    }
  }
  /** The theme's lines: `""` the base (`@theme`), else a block's selector. */
  const themeLines = new Map<string, string[]>();
  for (const [name, values] of valuesOf) {
    for (const { mode, axis, value } of values) {
      const css =
        "alias" in value
          ? variables.has(value.alias)
            ? `var(${variables.get(value.alias)})`
            : null
          : value.css;
      if (css === null) continue;
      const block = mode === "" ? "" : `[data-${axis}="${mode}"]`;
      const lines = themeLines.get(block) ?? [];
      if (lines.some((line) => line.startsWith(`  ${name}:`))) continue;
      themeLines.set(block, [...lines, `  ${name}: ${css};`]);
    }
  }
  const colorOf = (paint: Record_) => {
    const alias = ((paint.colorVar as Record_ | undefined)?.value as Record_ | undefined)?.alias;
    const variable = alias ? variables.get(refOf(alias)) : undefined;
    const opacity = num(paint.opacity, 1);
    return variable && opacity >= 1 ? `var(${variable})` : cssColor(paint.color, opacity);
  };
  /** A paint as an SVG fill: a colour, or a gradient defined beside the shape. */
  let gradients = 0;
  const svgPaint = (paint: Record_ | undefined): { fill: string; defs: string } | null => {
    if (!paint) return null;
    if (paint.type === "SOLID") return { fill: colorOf(paint), defs: "" };
    if (paint.type !== "GRADIENT_LINEAR" && paint.type !== "GRADIENT_RADIAL") return null;
    const id = `figma-gradient-${++gradients}`;
    const stops = ((paint.stops ?? []) as ReadonlyArray<Record_>)
      .map(
        (stop) =>
          `<stop offset="${Math.round(num(stop.position) * 1000) / 10}%" stop-color="${cssColor(stop.color, num(paint.opacity, 1))}" />`,
      )
      .join("");
    const m = (paint.transform ?? {}) as Record_;
    const angle = Math.round((Math.atan2(num(m.m01), num(m.m00, 1)) * 180) / Math.PI);
    return {
      fill: `url(#${id})`,
      defs:
        paint.type === "GRADIENT_LINEAR"
          ? `<defs><linearGradient id="${id}" x1="0" y1="0.5" x2="1" y2="0.5" gradientTransform="rotate(${angle} 0.5 0.5)">${stops}</linearGradient></defs>`
          : `<defs><radialGradient id="${id}">${stops}</radialGradient></defs>`,
    };
  };
  /**
   * A gradient fill as CSS where its handles stand: a linear one along the line between them (its
   * angle on the layer's own shape, its stops moved to where the handles are on CSS's line), a
   * radial one an ellipse around its centre, an angular one a cone from its first handle. A
   * diamond is drawn as the ellipse it sits in.
   */
  const gradientCss = (paint: Record_, width: number, height: number): string | null => {
    const kind = String(paint.type);
    if (!kind.startsWith("GRADIENT_")) return null;
    const opacity = num(paint.opacity, 1);
    const stopsAt = (place: (position: number) => number) =>
      ((paint.stops ?? []) as ReadonlyArray<Record_>)
        .map(
          (stop) => `${cssColor(stop.color, opacity)} ${round2(place(num(stop.position)) * 100)}%`,
        )
        .join(", ");
    const w = width || 1;
    const h = height || 1;
    if (kind === "GRADIENT_LINEAR") {
      const [sx, sy] = fromPaint(paint, 0, 0.5);
      const [ex, ey] = fromPaint(paint, 1, 0.5);
      const dx = (ex - sx) * w;
      const dy = (ey - sy) * h;
      const length = Math.hypot(dx, dy);
      if (length === 0) return `linear-gradient(${stopsAt((position) => position)})`;
      const angle = Math.atan2(dx, -dy);
      const along = Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle)) || 1;
      const onLine = (x: number, y: number) =>
        ((x * w - w / 2) * dx + (y * h - h / 2) * dy) / length / along + 0.5;
      const from = onLine(sx, sy);
      const to = onLine(ex, ey);
      return `linear-gradient(${round2((angle * 180) / Math.PI)}deg, ${stopsAt((position) => from + position * (to - from))})`;
    }
    const [cx, cy] = fromPaint(paint, 0.5, 0.5);
    const [rx, ry] = fromPaint(paint, 1, 0.5);
    const [qx, qy] = fromPaint(paint, 0.5, 1);
    const at = `at ${round2(cx * 100)}% ${round2(cy * 100)}%`;
    if (kind === "GRADIENT_ANGULAR") {
      const angle = (Math.atan2((rx - cx) * w, -(ry - cy) * h) * 180) / Math.PI;
      return `conic-gradient(from ${round2(angle)}deg ${at}, ${stopsAt((position) => position)})`;
    }
    const across = Math.hypot((rx - cx) * w, (ry - cy) * h);
    const down = Math.hypot((qx - cx) * w, (qy - cy) * h);
    return `radial-gradient(ellipse ${round2((across / w) * 100)}% ${round2((down / h) * 100)}% ${at}, ${stopsAt((position) => position)})`;
  };
  /**
   * A box's line. Figma draws it over the box without taking room, inside its edge, centred on it
   * or outside: an outline set in by its width (or half), so nothing inside moves. Where the file
   * says strokes take room in an auto layout, or gives each side its own width, it is a border.
   */
  const strokeOf = (
    node: Record_,
    strokes: ReadonlyArray<Record_>,
    laidOut: boolean,
  ): Array<readonly [string, string]> => {
    const stroke = strokes.at(-1);
    if (!stroke) return [];
    const style =
      ((node.dashPattern ?? []) as ReadonlyArray<number>).length > 0 ? "dashed" : "solid";
    // Lines laid on each other, all of a colour, are the one colour they make; a gradient line is
    // drawn in its first colour, and of several lines not all of a colour only the top one.
    const solid = strokes.every((each) => each.type === "SOLID");
    if (stroke.type !== "SOLID")
      near("gradient line drawn in its first colour", "gradient lines drawn in their first colour");
    else if (!solid)
      near(
        "line laid over a gradient line, drawn alone",
        "lines laid over gradient lines, drawn alone",
      );
    const color =
      solid && strokes.length > 1
        ? laidColor(strokes)
        : stroke.type === "SOLID"
          ? colorOf(stroke)
          : cssColor(
              ((stroke.stops ?? []) as ReadonlyArray<Record_>)[0]?.color,
              num(stroke.opacity, 1),
            );
    if (node.borderStrokeWeightsIndependent === true) {
      const sides = (["top", "right", "bottom", "left"] as const).map(
        (side) =>
          [
            side,
            node[`border${side[0]!.toUpperCase()}${side.slice(1)}Hidden`] === true
              ? 0
              : num(node[`border${side[0]!.toUpperCase()}${side.slice(1)}Weight`]),
          ] as const,
      );
      if (sides.every(([, weight]) => weight <= 0)) return [];
      return [
        ...sides.map(([side, weight]) => [`border-${side}-width`, px(weight)] as const),
        ["border-style", style],
        ["border-color", color],
      ];
    }
    const weight = num(node.strokeWeight);
    if (weight <= 0) return [];
    if (laidOut && node.bordersTakeSpace === true)
      return [["border", `${px(weight)} ${style} ${color}`]];
    const inset =
      node.strokeAlign === "OUTSIDE" ? 0 : node.strokeAlign === "CENTER" ? weight / 2 : weight;
    return [
      ["look", `outline-[${px(weight)}] outline-${style}`],
      ["outline-color", color],
      ...(inset > 0 ? [["look", `outline-offset-[${px(-inset)}]`] as const] : []),
    ];
  };
  /** Layers left out, by what they were, for the words that say so. */
  const left = new Map<string, { many: string; count: number }>();
  /** What the file says beyond its layers that the design does not hold, by what it was. */
  const skipped = new Map<string, { many: string; count: number }>();
  const skip = (one: string, many: string) =>
    skipped.set(one, { many, count: (skipped.get(one)?.count ?? 0) + 1 });
  /** What came as near as the design has it, by what it was, for the words that say so. */
  const nearly = new Map<string, { many: string; count: number }>();
  const near = (one: string, many: string) =>
    nearly.set(one, { many, count: (nearly.get(one)?.count ?? 0) + 1 });
  /** Named styles already said, each once however many layers wear it. */
  const stylesSaid = new Set<string>();
  const leave = (one: string, many: string) => {
    missing++;
    left.set(one, { many, count: (left.get(one)?.count ?? 0) + 1 });
  };

  /** A colour as it stands in the base theme: a drawing kept as a file cannot read the theme. */
  const baseColor = (color: string): string => {
    for (let depth = 0; depth < 8; depth++) {
      const name = /^var\((--[\w-]+)\)$/u.exec(color)?.[1];
      if (!name) return color;
      const line = (themeLines.get("") ?? []).find((each) => each.startsWith(`  ${name}:`));
      if (!line) return "currentColor";
      color = line.slice(name.length + 4, -1).trim();
    }
    return color;
  };
  /** Axes whose first mode a layer wears by name: their base values get a block of that name too. */
  const basesWorn = new Map<string, string>();
  /**
   * The modes a layer wears of its own (Figma's mode per frame) as the attributes that choose them:
   * `data-theme="light"`, a theme of that name. A screen wearing a collection's first mode wears
   * what it has anyway, so the design's own light or dark still turns it.
   */
  const modesWorn = (node: Record_, root: boolean) =>
    (((node.variableModeBySetMap as Record_ | undefined)?.entries ?? []) as ReadonlyArray<Record_>)
      .map((entry) => {
        const collection = collections.get(refOf(entry.variableSetID));
        const mode = collection?.modes.get(idOf(entry.variableModeID));
        if (!collection || mode === undefined || collection.modes.size < 2) return "";
        if (mode !== "") return ` data-${collection.axis}="${escapeAttribute(mode)}"`;
        if (root || !collection.base) return "";
        basesWorn.set(collection.axis, collection.base);
        return ` data-${collection.axis}="${escapeAttribute(collection.base)}"`;
      })
      .join("");
  /** The variable a layer's field takes its number from (`STACK_SPACING`), as CSS. */
  const boundOf = (node: Record_, field: string): string | undefined => {
    const entry = (
      ((node.variableConsumptionMap as Record_ | undefined)?.entries ??
        []) as ReadonlyArray<Record_>
    ).find((each) => each.variableField === field);
    const alias = ((entry?.variableData as Record_ | undefined)?.value as Record_ | undefined)
      ?.alias;
    const name = alias ? variables.get(refOf(alias)) : undefined;
    return name ? `var(${name})` : undefined;
  };
  /** A text's type as CSS: its face, size, weight, line height, letter spacing and case. */
  const typeOf = (node: Record_): Array<readonly [string, string]> => {
    const css: Array<readonly [string, string]> = [];
    const font = (node.fontName ?? {}) as Record_;
    const family = String(font.family ?? "");
    const meta = (
      (((node.derivedTextData ?? {}) as Record_).fontMetaData ?? []) as ReadonlyArray<Record_>
    )[0];
    const style = String(font.style ?? "");
    const weight = num(
      meta?.fontWeight,
      WEIGHTS.find(([pattern]) => pattern.test(style))?.[1] ?? 400,
    );
    if (family) css.push(["font-family", /\s/u.test(family) ? `"${family}"` : family]);
    css.push(["font-size", boundOf(node, "FONT_SIZE") ?? px(num(node.fontSize, 16))]);
    css.push(["font-weight", String(weight)]);
    if (/italic/iu.test(style)) css.push(["font-style", "italic"]);
    css.push(["line-height", lineHeightOf(node.lineHeight)]);
    const spacing = (node.letterSpacing ?? {}) as Record_;
    if (num(spacing.value) !== 0) {
      css.push([
        "letter-spacing",
        spacing.units === "PERCENT" ? `${num(spacing.value) / 100}em` : px(num(spacing.value)),
      ]);
    }
    if (node.textCase === "UPPER") css.push(["text-transform", "uppercase"]);
    else if (node.textCase === "LOWER") css.push(["text-transform", "lowercase"]);
    else if (node.textCase === "TITLE") css.push(["text-transform", "capitalize"]);
    return css;
  };
  /**
   * The file's text styles (a TEXT node whose `styleType` is TEXT, on a page of none), by each
   * key a text names one by: each a style of the design's theme, `Heading/Large` → heading-large.
   */
  const textStyles = new Map<
    string,
    { readonly name: string; readonly look: ReadonlyArray<readonly [string, string]> }
  >();
  const styleNames = new Set<string>();
  for (const node of tree.byId.values()) {
    if (node.styleType !== "TEXT") continue;
    let name = textStyleName(String(node.name ?? "")) ?? "style";
    for (let index = 2; styleNames.has(name) || !isTextStyleName(name); index++)
      name = `${textStyleName(String(node.name ?? "")) ?? "style"}-${index}`;
    styleNames.add(name);
    const entry = { name, look: typeOf(node) };
    for (const key of keysOf(node)) textStyles.set(key, entry);
  }

  // Components: one part each, named after the component.
  const partNames = new Map<string, string>();
  /** An instance of a variant names its set's part and these choices: ` size="sm" state="hover"`. */
  const variantAttributes = new Map<string, string>();
  const uniquePart = (name: string) => {
    let unique = name;
    for (
      let index = 2;
      [...partNames.values()].includes(unique) || taken(`parts/${unique}.html`);
      index++
    ) {
      unique = `${name}-${index}`;
    }
    return unique;
  };
  for (const node of tree.byId.values()) {
    if (node.type !== "SYMBOL") continue;
    const parent = tree.byId.get(idOf((node.parentIndex as Record_ | undefined)?.guid));
    const name = slug(
      isComponentSet(parent)
        ? `${String(parent!.name)} ${String(node.name)}`
        : String(node.name ?? "part"),
    );
    partNames.set(idOf(node.guid), uniquePart(name));
  }
  // A component's props (a set holds its variants' own): words, a layer shown or not, a nested
  // component swapped (a slot). Each by its name, made a prop's word (`Show icon` → show-icon).
  const propNames = new Map<string, string>();
  const propKinds = new Map<string, string>();
  for (const node of tree.byId.values()) {
    for (const definition of (node.componentPropDefs ?? []) as ReadonlyArray<Record_>) {
      if (
        definition.type === "TEXT" ||
        definition.type === "BOOL" ||
        definition.type === "INSTANCE_SWAP" ||
        definition.type === "SLOT"
      ) {
        propNames.set(
          idOf(definition.id),
          slug(String(definition.name ?? "prop").replace(/#[\d:]+$/u, "")),
        );
        propKinds.set(idOf(definition.id), String(definition.type));
      }
    }
  }
  // A variant's own entry names the set's prop it stands for.
  for (const node of tree.byId.values()) {
    for (const definition of (node.componentPropDefs ?? []) as ReadonlyArray<Record_>) {
      const parent = idOf(definition.parentPropDefId);
      if (!definition.type && parent && propNames.has(parent)) {
        propNames.set(idOf(definition.id), propNames.get(parent)!);
        propKinds.set(idOf(definition.id), propKinds.get(parent)!);
      }
    }
  }
  /**
   * The slot a frame of a component is (Figma's slot prop, bound to the frame's content): its
   * prop's name. What it holds in the component is what it shows when an instance gives nothing.
   */
  const slotOf = (node: Record_) => {
    const entry = (
      ((node.parameterConsumptionMap as Record_ | undefined)?.entries ??
        []) as ReadonlyArray<Record_>
    ).find((each) => each.variableField === "SLOT_CONTENT_ID");
    const value = (entry?.variableData as Record_ | undefined)?.value as Record_ | undefined;
    const reference = (value?.propRefValue as Record_ | undefined)?.defId;
    return reference ? propNames.get(idOf(reference)) : undefined;
  };
  /** A prop a layer follows (`VISIBLE`, `TEXT_DATA`, `OVERRIDDEN_SYMBOL_ID`): its name. */
  const propOf = (node: Record_, field: string) => {
    const reference = ((node.componentPropRefs ?? []) as ReadonlyArray<Record_>).find(
      (each) => each.componentPropNodeField === field,
    );
    return reference ? propNames.get(idOf(reference.defID)) : undefined;
  };

  // What instances change inside their component: every layer some change names gets a name of
  // its own in its part, the one its `x-set` names.
  const targets = new Set<string>();
  /** Layers hidden in their component that an instance shows; nested components it swaps. */
  const shown = new Set<string>();
  const swapped = new Set<string>();
  /** A swapped nested component's place in its part, for the one put in its stead. */
  const placeOf = new Map<string, string>();
  const byKey = new Map<string, Record_>();
  for (const node of tree.byId.values()) {
    byKey.set(idOf(node.guid), node);
    if (node.overrideKey) byKey.set(idOf(node.overrideKey), node);
    for (const change of ((node.symbolData as Record_ | undefined)?.symbolOverrides ??
      []) as ReadonlyArray<Record_>) {
      const path = ((change.guidPath as Record_ | undefined)?.guids ??
        []) as ReadonlyArray<KiwiValue>;
      for (const guid of path) targets.add(idOf(guid));
      const last = path.at(-1);
      if (last !== undefined && change.visible === true) shown.add(idOf(last));
      if (last !== undefined && change.overriddenSymbolID) swapped.add(idOf(last));
    }
  }
  /** Each target layer's name in its part, unique there. */
  const targetNames = new Map<string, string>();
  let namesInPart = new Set<string>();
  const targetName = (node: Record_) => {
    const keys = [idOf(node.guid), ...(node.overrideKey ? [idOf(node.overrideKey)] : [])];
    if (!keys.some((key) => targets.has(key))) return null;
    const known = keys.map((key) => targetNames.get(key)).find(Boolean);
    if (known) return known;
    const base = String(node.name ?? "Layer").trim() || "Layer";
    let name = base;
    for (let index = 2; namesInPart.has(name); index++) name = `${base} ${index}`;
    namesInPart.add(name);
    for (const key of keys) targetNames.set(key, name);
    return name;
  };

  /** Drawing a component's own file: its prop-bound words stand as `{prop}`, its instances drawn in. */
  let insidePart = false;
  /** The components being drawn now, so one inside itself is drawn and not named. */
  const drawing = new Set<string>();

  /**
   * What an instance changes inside its component, as `x-set`s: by the name each changed layer
   * has in its part; a change deeper down (inside a nested component) an `x-set` of that nested
   * instance holding its own. Words, a colour, a picture, hidden or shown, a nested instance's
   * props; a nested component swapped for another, or a change to a layer the part no longer
   * has, is counted among what could not come.
   */
  const setsOf = (instance: Record_, indent: string): string[] => {
    type Change = { fields: Record_[]; deeper: Map<string, Change> };
    const root = new Map<string, Change>();
    for (const change of ((instance.symbolData as Record_ | undefined)?.symbolOverrides ??
      []) as ReadonlyArray<Record_>) {
      const path = (
        ((change.guidPath as Record_ | undefined)?.guids ?? []) as ReadonlyArray<KiwiValue>
      ).map(idOf);
      let level = root;
      path.forEach((key, index) => {
        const entry: Change = level.get(key) ?? { fields: [], deeper: new Map<string, Change>() };
        level.set(key, entry);
        if (index === path.length - 1) entry.fields.push(change);
        level = entry.deeper;
      });
    }
    const write = (level: Map<string, Change>, space: string): string[] =>
      [...level].flatMap(([key, change]) => {
        const node = byKey.get(key);
        const name = targetNames.get(key);
        if (!node || !name) {
          if (change.fields.some(changesLook))
            leave(
              "change to a layer its component no longer has",
              "changes to layers their component no longer has",
            );
          return [];
        }
        const attributes: string[] = [];
        const classes: Array<readonly [string, string]> = [];
        const swaps: string[] = [];
        let words: string | null = null;
        for (const field of change.fields) {
          const text = (field.textData as Record_ | undefined)?.characters;
          if (typeof text === "string") words = escapeText(text).replace(/\n/gu, "<br />");
          if (field.visible === false) attributes.push(" hidden");
          if (field.visible === true && node.visible === false)
            classes.push([
              "display",
              node.stackMode === "HORIZONTAL" || node.stackMode === "VERTICAL" ? "flex" : "block",
            ]);
          if (typeof field.opacity === "number")
            classes.push(["opacity", String(Math.round(field.opacity * 100) / 100)]);
          const paint = paintsOf(field.fillPaints).at(-1);
          if (paint?.type === "SOLID") {
            if (node.type === "TEXT") classes.push(["color", colorOf(paint)]);
            else if (!VECTORS.has(String(node.type)))
              classes.push(["background-color", colorOf(paint)]);
            else classes.push(["color", colorOf(paint)]);
          } else if (paint?.type === "IMAGE") {
            const hash = hashOf((paint.image ?? {}) as Record_);
            const bytes = document.pictures.get(hash);
            if (bytes) {
              pictures.set(hash, bytes);
              // The part draws its layer as a picture only where its own top fill is one it has.
              if (drawnAsPicture(node)) attributes.push(` src="${FIGMA_PICTURE}${hash}"`);
              else
                classes.push(
                  ["background-image", `url(${FIGMA_PICTURE}${hash})`],
                  ["background-size", paint.imageScaleMode === "FIT" ? "contain" : "cover"],
                  ["background-position", "center"],
                );
            } else picturesMissing++;
          }
          const stroke = paintsOf(field.strokePaints).at(-1);
          if (stroke?.type === "SOLID" && !VECTORS.has(String(node.type)))
            classes.push(["border-color", colorOf(stroke)]);
          const swap = field.overriddenSymbolID
            ? partNames.get(idOf(field.overriddenSymbolID))
            : undefined;
          if (field.overriddenSymbolID && !swap)
            leave(
              "nested component swapped for one the file does not hold",
              "nested components swapped for ones the file does not hold",
            );
          if (swap) {
            const place = placeOf.get(key);
            swaps.push(
              `${space}<x-${swap} slot="${escapeAttribute(name)}"${place ? ` class="${place}"` : ""}${variantAttributes.get(idOf(field.overriddenSymbolID)) ?? ""}></x-${swap}>`,
            );
          }
          for (const assignment of (field.componentPropAssignments ??
            []) as ReadonlyArray<Record_>) {
            const prop = propNames.get(idOf(assignment.defID));
            const value = (assignment.value ?? {}) as Record_;
            const given = (value.textValue as Record_ | undefined)?.characters;
            if (prop && typeof given === "string")
              attributes.push(` ${prop}="${escapeAttribute(given)}"`);
            else if (prop && typeof value.boolValue === "boolean")
              attributes.push(` ${prop}="${value.boolValue}"`);
          }
        }
        const nested = write(change.deeper, `${space}  `);
        const look = classesOf(classes);
        if (swaps.length > 0) return swaps;
        if (words === null && nested.length === 0 && attributes.length === 0 && !look) return [];
        const open = `${space}<x-set name="${escapeAttribute(name)}"${look ? ` class="${look}"` : ""}${attributes.join("")}>`;
        return [
          nested.length > 0
            ? `${open}\n${nested.join("\n")}\n${space}</x-set>`
            : `${open}${words ?? ""}</x-set>`,
        ];
      });
    return write(root, indent);
  };
  /** Whether a layer is drawn as an `<img>`: a rectangle whose top fill is a picture the file holds. */
  const drawnAsPicture = (node: Record_) => {
    const top = paintsOf(node.fillPaints).at(-1);
    return (
      RECTANGLES.has(String(node.type)) &&
      top?.type === "IMAGE" &&
      standsAsPicture(top) &&
      document.pictures.has(hashOf((top.image ?? {}) as Record_))
    );
  };
  /** Whether a change is one a person sees (not a size the layout gives anyway). */
  const changesLook = (field: Record_) =>
    field.textData !== undefined ||
    field.fillPaints !== undefined ||
    field.visible !== undefined ||
    field.overriddenSymbolID !== undefined;

  /**
   * What a press on a layer does in Figma's prototype, in Play's words: go to a screen, back,
   * open one over this, close it; the motion it comes with. A link out of the design is its
   * address. A screen stands as `figma-node:<id>` until every screen has its file. What starts
   * it comes as Play's start (`starts.ts`): a click, a press down or up, a press held and a drag
   * as a press (a drag counted), the pointer on it (entering it; leaving it counted) as hover, a
   * delay, a key. A component's change to another of its states is its look (`hoverStates`);
   * presses that set variables, and the rest, are counted.
   */
  const presses = new Map<string, { readonly attributes: string; readonly url: string | null }>();
  const pressOf = (node: Record_): { readonly attributes: string; readonly url: string | null } => {
    const known = presses.get(idOf(node.guid));
    if (known) return known;
    const read = readPress(node);
    presses.set(idOf(node.guid), read);
    return read;
  };
  const readPress = (
    node: Record_,
  ): { readonly attributes: string; readonly url: string | null } => {
    const interactions = ((node.prototypeInteractions ?? []) as ReadonlyArray<Record_>).filter(
      (each) => each.isDeleted !== true,
    );
    const legacy = node.transitionNodeID
      ? [
          {
            event: { interactionType: "ON_CLICK" },
            actions: [
              {
                connectionType: "INTERNAL_NODE",
                navigationType: node.destinationIsOverlay === true ? "OVERLAY" : "NAVIGATE",
                transitionNodeID: node.transitionNodeID,
                transitionType: node.transitionType,
              },
            ],
          },
        ]
      : [];
    const hyperlink = ((node.hyperlink ?? {}) as Record_).url;
    let url = typeof hyperlink === "string" && hyperlink ? hyperlink : null;
    let attributes = "";
    for (const interaction of interactions.length > 0 ? interactions : legacy) {
      const event = (interaction.event ?? {}) as Record_;
      const kind = String(event.interactionType ?? "ON_CLICK");
      const action = ((interaction.actions ?? []) as ReadonlyArray<Record_>)[0];
      if (!action) continue;
      // A component's change to another of its states is drawn as its look (`variantStates`),
      // never played; one asked by a layer inside it is not drawn.
      if (action.navigationType === "SWAP_STATE") {
        skip(
          "change of a component's state from a layer in it",
          "changes of a component's state from a layer in it",
        );
        continue;
      }
      const start = startOfEvent(kind, event);
      if (attributes || url) {
        skip(
          "second press of a prototype on one layer",
          "second presses of a prototype on one layer",
        );
        continue;
      }
      if (start === null) {
        skip(
          "press of a prototype started by a sound, a film, a pad or a key with ⌘, Ctrl or Alt",
          "presses of a prototype started by a sound, a film, a pad or a key with ⌘, Ctrl or Alt",
        );
        continue;
      }
      if (kind === "DRAG") near("drag played as a press", "drags played as presses");
      if (kind === "MOUSE_LEAVE" || kind === "MOUSE_OUT")
        near("press on leaving played on hover", "presses on leaving played on hover");
      const written = writtenStart(start);
      const starting = written === null ? "" : ` data-on="${escapeAttribute(written)}"`;
      const motion =
        action.transitionShouldSmartAnimate === true
          ? "smart"
          : MOTIONS[String(action.transitionType ?? "")];
      const moving = motion ? ` data-motion="${motion}"` : "";
      const target = idOf(action.transitionNodeID);
      // Opened while the pointer is on it, it closes as the pointer leaves, whatever a press beside
      // it does; entering it opens what stays open after: it is kept.
      const kept = kind === "MOUSE_ENTER" || kind === "MOUSE_IN";
      if (action.connectionType === "BACK") attributes = `${starting} data-go="back"${moving}`;
      else if (action.connectionType === "CLOSE") attributes = `${starting} data-close${moving}`;
      else if (action.connectionType === "URL" && typeof action.connectionURL === "string")
        url = action.connectionURL;
      else if (
        action.connectionType === "INTERNAL_NODE" &&
        target &&
        (action.navigationType === "NAVIGATE" || action.navigationType === undefined)
      )
        attributes = `${starting} data-go="figma-node:${target}"${moving}`;
      else if (
        action.connectionType === "INTERNAL_NODE" &&
        target &&
        (action.navigationType === "OVERLAY" || action.navigationType === "SWAP")
      ) {
        const over = tree.byId.get(target);
        const place = OVERLAY_PLACES[String(over?.overlayPositionType ?? "")];
        attributes = `${starting} data-open="figma-node:${target}"${moving}${place ? ` data-place="${place}"` : ""}${(start.kind === "hover" ? kept : over?.overlayBackgroundInteraction === "NONE") ? " data-keep" : ""}`;
      } else
        skip(
          "press of a prototype that does more than go, open or close",
          "presses of a prototype that do more than go, open or close",
        );
    }
    return { attributes, url };
  };

  /**
   * The frame a layer is placed in: its size, so the layer keeps to the sides it is pinned to, and
   * whether its height is its own (a screen's body grows with what flows in it).
   */
  type Holder = { readonly width: number; readonly height: number; readonly tall: boolean };

  /**
   * A frame's children drawn in order. A mask (a layer the file marks as one) is not drawn: the
   * layers above it, up to the next mask, stand in a box of its place and shape that cuts them
   * (round for an ellipse, its corners for a box, its outline for a drawing), placed from its
   * corner. Under an auto layout a mask is drawn as a layer.
   */
  const masked = (
    children: ReadonlyArray<Record_>,
    layout: "HORIZONTAL" | "VERTICAL" | null,
    indent: string,
    holder: Holder | null,
  ): string[] => {
    const out: string[] = [];
    for (let at = 0; at < children.length; at++) {
      const child = children[at]!;
      if (child.mask !== true || child.visible === false || layout !== null) {
        const html = layer(child, layout, indent, false, "body", holder);
        if (html) out.push(html);
        continue;
      }
      // A soft mask (by its light, or by a fill that is not one solid colour) cuts as its shape.
      const mask = paintsOf(child.fillPaints).at(-1);
      if (
        child.maskType === "LUMINANCE" ||
        (child.maskType !== "OUTLINE" &&
          mask !== undefined &&
          (mask.type !== "SOLID" ||
            num(mask.opacity, 1) * num(((mask.color ?? {}) as Record_).a, 1) < 1))
      )
        near("soft mask cut by its shape", "soft masks cut by their shapes");
      const until = children.findIndex((each, index) => index > at && each.mask === true);
      const cut = children.slice(at + 1, until === -1 ? children.length : until);
      at = until === -1 ? children.length : until - 1;
      const transform = (child.transform ?? {}) as Record_;
      const size = (child.size ?? {}) as Record_;
      const x = num(transform.m02);
      const y = num(transform.m12);
      const shape: Array<readonly [string, string]> = [
        ["position", "absolute"],
        ["left", px(x)],
        ["top", px(y)],
        ["width", px(num(size.x))],
        ["height", px(num(size.y))],
        ["overflow", "hidden"],
      ];
      const outline = pathOf(
        document.blobs[
          num(((child.fillGeometry ?? []) as ReadonlyArray<Record_>)[0]?.commandsBlob, -1)
        ],
      );
      if (child.type === "ELLIPSE") shape.push(["border-radius", "50%"]);
      else if (RECTANGLES.has(String(child.type)) || child.type === "FRAME") {
        if (num(child.cornerRadius) > 0) shape.push(["border-radius", px(num(child.cornerRadius))]);
      } else if (outline) shape.push(["clip-path", `path('${outline}')`]);
      const kids = cut
        .map((each) => {
          const own = (each.transform ?? {}) as Record_;
          return layer(
            { ...each, transform: { ...own, m02: num(own.m02) - x, m12: num(own.m12) - y } },
            null,
            `${indent}  `,
            false,
          );
        })
        .filter(Boolean);
      const name = String(child.name ?? "Mask");
      out.push(
        `${indent}<div class="${classesOf(shape)}" data-name="${escapeAttribute(name)}">${kids.length > 0 ? `\n${kids.join("\n")}\n${indent}` : ""}</div>`,
      );
    }
    return out;
  };

  /** One layer as HTML; a link out of the design holds it, laying nothing out itself. */
  const layer = (
    node: Record_,
    parentLayout: "HORIZONTAL" | "VERTICAL" | null,
    indent: string,
    root: boolean,
    rootTag = "body",
    parent: Holder | null = null,
    pageTall = false,
  ): string => {
    const html = drawLayer(node, parentLayout, indent, root, rootTag, parent, pageTall);
    const url = root || html === "" ? null : pressOf(node).url;
    return url
      ? `${indent}<a href="${escapeAttribute(url)}" target="_blank" class="contents">\n${html.replace(/^/gmu, "  ")}\n${indent}</a>`
      : html;
  };

  /** One layer as HTML, `parentLayout` its parent's auto layout (or null for free placement). */
  const drawLayer = (
    node: Record_,
    parentLayout: "HORIZONTAL" | "VERTICAL" | null,
    indent: string,
    root: boolean,
    rootTag: string,
    parent: Holder | null,
    /** A screen of its own height: its body stands as tall as its page, as Figma's frame does. */
    pageTall: boolean,
  ): string => {
    // A hidden layer draws nothing, unless an instance shows it: then it stands hidden, its
    // instance's `x-set` showing it.
    const keysOfNode = [idOf(node.guid), ...(node.overrideKey ? [idOf(node.overrideKey)] : [])];
    if (node.visible === false && !(insidePart && keysOfNode.some((key) => shown.has(key))))
      return "";
    const type = String(node.type);
    const size = (node.size ?? {}) as Record_;
    const width = num(size.x);
    const height = num(size.y);
    const transform = (node.transform ?? {}) as Record_;
    const css: Array<readonly [string, string]> = [];
    if (node.visible === false) css.push(["class", "hidden"]);
    const name = String(node.name ?? "");

    // Its place: free under a plain frame, in the flow of an auto layout. Figma's place is its
    // turned top left corner; CSS turns about the middle, so the box stands where its middle is.
    // A frame's children keep to the sides they are pinned to (constraints) when it is resized.
    let spanned: string | null = null;
    let spannedHeight: string | null = null;
    if (!root) {
      const a = num(transform.m00, 1);
      const b = num(transform.m01);
      const d = num(transform.m10);
      const e = num(transform.m11, 1);
      const turned = Math.abs(b) > 0.001 || Math.abs(d) > 0.001 || a < 0 || e < 0;
      const flipped = a * e - b * d < 0;
      const x = turned
        ? num(transform.m02) + (a * width + b * height) / 2 - width / 2
        : num(transform.m02);
      const y = turned
        ? num(transform.m12) + (d * width + e * height) / 2 - height / 2
        : num(transform.m12);
      if (parentLayout === null || node.stackPositioning === "ABSOLUTE") {
        css.push(["position", "absolute"]);
        const pinned = parent !== null && parent.width > 0;
        const across = pinned ? String(node.horizontalConstraint ?? "MIN") : "MIN";
        const W = parent?.width ?? 0;
        if (across === "MAX") css.push(["right", px(W - x - width)]);
        else if (across === "CENTER") css.push(["left", fromMiddle(x - W / 2)]);
        else if (across === "SCALE") {
          css.push(["left", `${round2((x / W) * 100)}%`]);
          spanned = `${round2((width / W) * 100)}%`;
        } else if (across === "STRETCH") {
          css.push(["left", px(x)], ["right", px(W - x - width)]);
          spanned = "auto";
        } else css.push(["left", px(x)]);
        const down = parent?.tall === true ? String(node.verticalConstraint ?? "MIN") : "MIN";
        const H = parent?.height ?? 0;
        if (down === "MAX") css.push(["bottom", px(H - y - height)]);
        else if (down === "CENTER") css.push(["top", fromMiddle(y - H / 2)]);
        else if (down === "SCALE") {
          css.push(["top", `${round2((y / H) * 100)}%`]);
          spannedHeight = `${round2((height / H) * 100)}%`;
        } else if (down === "STRETCH") {
          css.push(["top", px(y)], ["bottom", px(H - y - height)]);
          spannedHeight = "auto";
        } else css.push(["top", px(y)]);
      }
      if (turned) {
        const degrees = Math.round(
          (Math.atan2(flipped ? -d : d, flipped ? -a : a) * 180) / Math.PI,
        );
        if (degrees !== 0) css.push(["rotate", `${degrees}deg`]);
        if (flipped) css.push(["scale", "-1 1"]);
      }
      // The least and most a layer may be, where the file says.
      const least = ((node.minSize as Record_ | undefined)?.value ?? {}) as Record_;
      const most = ((node.maxSize as Record_ | undefined)?.value ?? {}) as Record_;
      if (num(least.x) > 0) css.push(["min-width", px(num(least.x))]);
      if (num(least.y) > 0) css.push(["min-height", px(num(least.y))]);
      if (num(most.x) > 0 && num(most.x) < 1e6) css.push(["max-width", px(num(most.x))]);
      if (num(most.y) > 0 && num(most.y) < 1e6) css.push(["max-height", px(num(most.y))]);
    }
    const grows = num(node.stackChildPrimaryGrow) > 0;
    const stretches = node.stackChildAlignSelf === "STRETCH";
    const hugsWidth =
      type === "TEXT"
        ? node.textAutoResize === "WIDTH_AND_HEIGHT"
        : node.stackMode === "HORIZONTAL"
          ? node.stackPrimarySizing === "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE" ||
            node.stackPrimarySizing === "RESIZE_TO_FIT"
          : node.stackMode === "VERTICAL" &&
            node.stackCounterSizing === "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE";
    const hugsHeight =
      type === "TEXT"
        ? (node.textAutoResize !== "NONE" && node.textAutoResize !== "TRUNCATE") ||
          // Cut after its lines, it stands as tall as they are: a taller box shows the next one.
          (node.textTruncation === "ENDING" && num(node.maxLines) > 0)
        : node.stackMode === "VERTICAL"
          ? node.stackPrimarySizing === "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE" ||
            node.stackPrimarySizing === "RESIZE_TO_FIT"
          : node.stackMode === "HORIZONTAL" &&
            node.stackCounterSizing === "RESIZE_TO_FIT_WITH_IMPLICIT_SIZE";
    const fillsWidth =
      (parentLayout === "HORIZONTAL" && grows) || (parentLayout === "VERTICAL" && stretches);
    const fillsHeight =
      (parentLayout === "VERTICAL" && grows) || (parentLayout === "HORIZONTAL" && stretches);
    if (!root) {
      if (fillsWidth)
        css.push(parentLayout === "HORIZONTAL" ? ["flex", "1 1 0%"] : ["align-self", "stretch"]);
      else if (spanned !== null && !hugsWidth) {
        if (spanned !== "auto") css.push(["width", spanned]);
      } else if (!hugsWidth) css.push(["width", px(width)]);
      if (fillsHeight) {
        if (parentLayout === "VERTICAL") css.push(["flex", "1 1 0%"]);
        else if (!fillsWidth) css.push(["align-self", "stretch"]);
      } else if (spannedHeight !== null && !hugsHeight) {
        if (spannedHeight !== "auto") css.push(["height", spannedHeight]);
      } else if (!hugsHeight) css.push(["height", px(height)]);
      if (parentLayout !== null && !fillsWidth && !fillsHeight) css.push(["flex-shrink", "0"]);
    }
    // A screen of its own height stands as tall as its page: what it centres and its picture
    // ground reach its foot.
    else if (pageTall) css.push(["min-height", "100vh"]);

    // Its look. Figma's own corner smoothing and its named styles are drawn as their values.
    if (num(node.cornerSmoothing) > 0)
      near("smoothed corner drawn round", "smoothed corners drawn round");
    for (const [field, one, many] of [
      ["styleIdForFill", "colour style kept as its colours", "colour styles kept as their colours"],
      [
        "styleIdForStrokeFill",
        "colour style kept as its colours",
        "colour styles kept as their colours",
      ],
      [
        "styleIdForEffect",
        "effect style kept as its effects",
        "effect styles kept as their effects",
      ],
    ] as const) {
      const id = idOf(((node[field] ?? {}) as Record_).guid);
      if (id && !stylesSaid.has(id)) {
        stylesSaid.add(id);
        near(one, many);
      }
    }
    const fills = paintsOf(node.fillPaints);
    const strokes = paintsOf(node.strokePaints);
    const top = fills.at(-1);
    let picture: string | null = null;
    /** A film the layer is filled with, as it plays: its file, and its first picture. */
    let film: { readonly src: string; readonly poster: string | null } | null = null;
    /** Grain over it (Figma's noise and grain), as much as the design's grain takes. */
    let grain: number | null = null;
    /** The picture's colour adjustments as CSS filters, where they map. */
    let adjusted: string | null = null;
    if (type !== "TEXT" && !VECTORS.has(type)) {
      // Fills stack bottom to top as backgrounds do top to bottom: the lowest colour the ground,
      // every other fill a layer of the background.
      const layers: Array<{ image: string; size: string; position: string; repeat: string }> = [];
      fills.forEach((paint, index) => {
        if (paint.type === "SOLID") {
          if (index === 0) css.push(["background-color", colorOf(paint)]);
          else {
            const color = colorOf(paint);
            layers.unshift({
              image: `linear-gradient(${color}, ${color})`,
              size: "auto",
              position: "0 0",
              repeat: "repeat",
            });
          }
          return;
        }
        const gradient = gradientCss(paint, width, height);
        if (gradient) {
          layers.unshift({ image: gradient, size: "auto", position: "0 0", repeat: "repeat" });
          return;
        }
        if (paint.type === "VIDEO") {
          // A film plays looped and muted, as Figma plays a fill; one the file does not hold, or
          // larger than a design takes, stands as its first picture.
          const source = hashOf((paint.video ?? {}) as Record_);
          const bytes = document.pictures.get(source);
          const posterHash = hashOf((paint.image ?? paint.imageThumbnail ?? {}) as Record_);
          const poster = document.pictures.get(posterHash);
          if (poster) pictures.set(posterHash, poster);
          const still = poster ? `${FIGMA_PICTURE}${posterHash}` : null;
          if (bytes && bytes.length <= DESIGN_ASSET_MAX_BYTES && paint === top) {
            pictures.set(source, bytes);
            film = { src: `${FIGMA_PICTURE}${source}`, poster: still };
            return;
          }
          near(
            bytes
              ? "film over 10 MB shown as its first picture"
              : "film the file lacks shown as its first picture",
            bytes
              ? "films over 10 MB shown as their first pictures"
              : "films the file lacks shown as their first pictures",
          );
          if (still)
            layers.unshift({
              image: `url(${still})`,
              ...pictureFit(paint, width, height),
              repeat: "no-repeat",
            });
          return;
        }
        if (paint.type === "EMOJI") {
          // An emoji fill is the emoji repeated, a tile of its own size.
          const emoji = String.fromCodePoint(
            ...((paint.emojiCodePoints ?? []) as ReadonlyArray<number>),
          );
          const size = Math.max(8, Math.round(32 * num(paint.scale, 1)));
          const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><text x="50%" y="54%" font-size="${Math.round(size * 0.72)}" text-anchor="middle" dominant-baseline="middle">${escapeText(emoji)}</text></svg>`;
          const hash = contentHash(tile);
          pictures.set(hash, new TextEncoder().encode(tile));
          layers.unshift({
            image: `url(${FIGMA_PICTURE}${hash})`,
            size: `${size}px`,
            position: "0 0",
            repeat: "repeat",
          });
          return;
        }
        if (paint.type === "PATTERN") {
          // A pattern of a picture is that picture tiled at its layer's size, spaced as it says.
          const source = tree.byId.get(idOf(paint.sourceNodeId));
          const fill = paintsOf(source?.fillPaints).at(-1);
          const hash = fill?.type === "IMAGE" ? hashOf((fill.image ?? {}) as Record_) : "";
          const bytes = document.pictures.get(hash);
          const size = (source?.size ?? {}) as Record_;
          if (!bytes) {
            skip("pattern of a drawing", "patterns of drawings");
            return;
          }
          pictures.set(hash, bytes);
          const scale = num(paint.scale, 1);
          const gap = (paint.patternSpacing ?? {}) as Record_;
          layers.unshift({
            image: `url(${FIGMA_PICTURE}${hash})`,
            size: `${px((num(size.x, 64) + num(gap.x)) * scale)} ${px((num(size.y, 64) + num(gap.y)) * scale)}`,
            position: "0 0",
            repeat: num(gap.x) > 0 || num(gap.y) > 0 ? "space" : "repeat",
          });
          return;
        }
        if (paint.type === "NOISE") {
          grain = Math.max(grain ?? 0, grainOf(paint));
          near("noise drawn as grain", "noises drawn as grain");
          return;
        }
        if (paint.type !== "IMAGE") {
          const kind = String(paint.type ?? "")
            .toLowerCase()
            .replaceAll("_", " ");
          skip(`${kind} fill`, `${kind} fills`);
          return;
        }
        if (paint.paintFilter !== undefined || paint.filterColorAdjust !== undefined) {
          const { css: filter, rest } = pictureFilter(paint);
          // CSS filters a layer with all it holds: only a picture drawn alone takes them.
          if (filter !== null && paint === top && RECTANGLES.has(type)) adjusted = filter;
          else if (filter !== null)
            skip(
              "picture's colour adjustment on a frame",
              "pictures' colour adjustments on frames",
            );
          if (rest > 0)
            skip(
              "picture's warmth, tint, highlights or shadows",
              "pictures' warmth, tint, highlights or shadows",
            );
        }
        const hash = hashOf((paint.image ?? {}) as Record_);
        const bytes = document.pictures.get(hash);
        if (bytes) {
          pictures.set(hash, bytes);
          picture = `${FIGMA_PICTURE}${hash}`;
        } else picturesMissing++;
        if (RECTANGLES.has(type) && paint === top && picture && standsAsPicture(paint)) return;
        if (!bytes) return;
        const tile = paint.imageScaleMode === "TILE";
        layers.unshift({
          image: `url(${FIGMA_PICTURE}${hash})`,
          ...(tile
            ? {
                size: `${Math.round(num(paint.originalImageWidth, 0) * num(paint.scale, 1)) || "auto"}${num(paint.originalImageWidth, 0) > 0 ? "px" : ""}`,
                position: "0 0",
                repeat: "repeat",
              }
            : {
                ...pictureFit(paint, width, height),
                repeat: "no-repeat",
              }),
        });
      });
      // One layer laid as a gradient is (from its corner, repeated, its own size) is the image alone.
      const plain = (layer: (typeof layers)[number]) =>
        layer.size === "auto" && layer.position === "0 0" && layer.repeat === "repeat";
      if (layers.length === 1 && plain(layers[0]!)) {
        css.push(["background-image", layers[0]!.image]);
      } else if (layers.length > 0) {
        css.push(["background-image", layers.map((layer) => layer.image).join(", ")]);
        css.push(["background-size", layers.map((layer) => layer.size).join(", ")]);
        css.push(["background-position", layers.map((layer) => layer.position).join(", ")]);
        css.push(["background-repeat", layers.map((layer) => layer.repeat).join(", ")]);
      }
      css.push(
        ...strokeOf(
          node,
          strokes,
          node.stackMode === "HORIZONTAL" || node.stackMode === "VERTICAL",
        ),
      );
      if (node.rectangleCornerRadiiIndependent === true) {
        css.push(
          ["border-top-left-radius", px(num(node.rectangleTopLeftCornerRadius))],
          ["border-top-right-radius", px(num(node.rectangleTopRightCornerRadius))],
          ["border-bottom-right-radius", px(num(node.rectangleBottomRightCornerRadius))],
          ["border-bottom-left-radius", px(num(node.rectangleBottomLeftCornerRadius))],
        );
      } else if (num(node.cornerRadius) > 0)
        css.push([
          "border-radius",
          boundOf(node, "CORNER_RADIUS") ??
            boundOf(node, "RECTANGLE_TOP_LEFT_CORNER_RADIUS") ??
            px(num(node.cornerRadius)),
        ]);
      if (
        CONTAINERS.has(type) &&
        type !== "GROUP" &&
        type !== "SECTION" &&
        node.frameMaskDisabled !== true
      ) {
        // A frame that scrolls in the prototype scrolls; any other clips what it holds.
        const scrolls = String(node.scrollDirection ?? "NONE");
        css.push(
          scrolls === "VERTICAL"
            ? ["class", "overflow-x-hidden overflow-y-auto"]
            : scrolls === "HORIZONTAL"
              ? ["class", "overflow-x-auto overflow-y-hidden"]
              : scrolls === "BOTH"
                ? ["overflow", "auto"]
                : ["overflow", "hidden"],
        );
      }
    }
    // Shadows: a box's around its box; words' around their letters; a drawing's, or a frame that
    // paints nothing of its own, around what it draws (as Figma shades what it sees).
    const shadows: string[] = [];
    const filters: string[] = [];
    const drawsNothing =
      VECTORS.has(type) || (CONTAINERS.has(type) && fills.length === 0 && strokes.length === 0);
    for (const effect of (node.effects ?? []) as ReadonlyArray<Record_>) {
      if (effect.visible === false) continue;
      const offset = (effect.offset ?? {}) as Record_;
      const at = `${px(num(offset.x))} ${px(num(offset.y))} ${px(num(effect.radius))}`;
      if (effect.type === "DROP_SHADOW" && type === "TEXT") {
        css.push(["text-shadow", `${at} ${cssColor(effect.color)}`]);
      } else if (effect.type === "DROP_SHADOW" && drawsNothing) {
        filters.push(`drop-shadow(${at} ${cssColor(effect.color)})`);
      } else if (effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW") {
        shadows.push(
          `${effect.type === "INNER_SHADOW" ? "inset " : ""}${at} ${px(num(effect.spread))} ${cssColor(effect.color)}`,
        );
      } else if (effect.type === "FOREGROUND_BLUR" || effect.type === "LAYER_BLUR") {
        filters.push(`blur(${px(num(effect.radius) / 2)})`);
      } else if (effect.type === "BACKGROUND_BLUR") {
        css.push(["backdrop-filter", `blur(${px(num(effect.radius) / 2)})`]);
      } else if (effect.type === "GLASS") {
        // The design's own glass, as frosted as Figma's: its bend and its light are not drawn.
        const look = glassStyle(Math.max(4, num(effect.radius, 16) / 2), {
          filled: fills.length > 0,
          shadows: null,
          hasInsetShadow: true,
          stroked: strokes.length > 0,
        });
        for (const [property, value] of Object.entries(look)) css.push([property, value]);
        shadows.unshift("inset 0 1px 0 0 rgb(255 255 255 / 0.35)");
        near("glass drawn as frost", "glasses drawn as frost");
      } else if (effect.type === "NOISE" || effect.type === "GRAIN") {
        grain = Math.max(grain ?? 0, grainOf(effect));
        near("noise drawn as grain", "noises drawn as grain");
      } else {
        const kind = String(effect.type ?? "")
          .toLowerCase()
          .replaceAll("_", " ");
        skip(`${kind} effect`, `${kind} effects`);
      }
    }
    if (shadows.length > 0) css.push(["box-shadow", shadows.join(", ")]);
    if (adjusted !== null) filters.unshift(adjusted);
    if (filters.length > 0) css.push(["filter", filters.join(" ")]);
    const blend = BLENDS[String(node.blendMode ?? "")];
    if (blend) css.push(["mix-blend-mode", blend]);
    const opacity = num(node.opacity, 1);
    if (opacity < 1) css.push(["opacity", String(Math.round(opacity * 100) / 100)]);

    const target = insidePart ? targetName(node) : null;
    // What a press on it does in the prototype rides with its name on whatever it is drawn as.
    const named =
      (target
        ? ` data-name="${escapeAttribute(target)}"`
        : name && !/^(frame|group|rectangle|vector|text|ellipse) \d+$/iu.test(name)
          ? ` data-name="${escapeAttribute(name)}"`
          : "") +
      (root ? "" : pressOf(node).attributes) +
      (grain === null ? "" : ` ${GRAIN_ATTRIBUTE}="${String(grain)}"`);
    // A layer a prop shows or hides: hidden when the instance turns it off.
    const shownBy = insidePart ? propOf(node, "VISIBLE") : undefined;
    if (shownBy) css.push(["class", `in-[[data-${shownBy}=false]]:hidden`]);

    // What it is.
    if (type === "TEXT") {
      const text = String(((node.textData ?? {}) as Record_).characters ?? "");
      if (strokes.length > 0 && num(node.strokeWeight) > 0)
        skip("line around words", "lines around words");
      if (top !== undefined && top.type !== "SOLID")
        skip("words painted with more than a colour", "words painted with more than a colour");
      const font = (node.fontName ?? {}) as Record_;
      const family = String(font.family ?? "");
      const meta = (
        (((node.derivedTextData ?? {}) as Record_).fontMetaData ?? []) as ReadonlyArray<Record_>
      )[0];
      if (family) {
        const weight = num(
          meta?.fontWeight,
          WEIGHTS.find(([pattern]) => pattern.test(String(font.style ?? "")))?.[1] ?? 400,
        );
        families.set(family, (families.get(family) ?? new Set()).add(weight));
      }
      // A text in one of the file's text styles carries its class, and of its type only what
      // differs from the style.
      const look = typeOf(node);
      const styled = textStyles.get(refOf(node.styleIdForText));
      if (styled !== undefined) css.push(["class", `text-${styled.name}`]);
      for (const [property, value] of look) {
        if (styled?.look.some(([each, own]) => each === property && own === value) !== true)
          css.push([property, value]);
      }
      // A box of its own height holds its words at its top, middle or bottom; words cut short end
      // in an ellipsis after the lines the file allows.
      if (node.textAutoResize === "NONE" || node.textAutoResize === "TRUNCATE") {
        if (node.textAlignVertical === "CENTER") css.push(["align-content", "center"]);
        else if (node.textAlignVertical === "BOTTOM") css.push(["align-content", "end"]);
      }
      if (node.textTruncation === "ENDING" && num(node.maxLines) > 0)
        css.push(["look", `line-clamp-${Math.round(num(node.maxLines))}`]);
      const align = String(node.textAlignHorizontal ?? "LEFT");
      if (align !== "LEFT")
        css.push(["text-align", align === "JUSTIFIED" ? "justify" : align.toLowerCase()]);
      if (node.textDecoration === "UNDERLINE") css.push(["text-decoration-line", "underline"]);
      else if (node.textDecoration === "STRIKETHROUGH")
        css.push(["text-decoration-line", "line-through"]);
      if (top?.type === "SOLID") css.push(["color", colorOf(top)]);
      const prop = ((node.componentPropRefs ?? []) as ReadonlyArray<Record_>).find(
        (ref) => ref.componentPropNodeField === "TEXT_DATA",
      );
      const propName = prop ? propNames.get(idOf(prop.defID)) : undefined;
      if (propName && insidePart)
        return `${indent}<p class="${classesOf(css)}"${named}>{${propName}}</p>`;
      // Lists, and paragraphs with room between them, stand in a block of their own: a
      // paragraph cannot hold one.
      const listed = textWithLists(node, text, family, colorOf);
      if (listed !== null && num(node.paragraphSpacing) > 0)
        css.push(["look", `space-y-[${px(num(node.paragraphSpacing))}]`]);
      if (listed !== null) return `${indent}<div class="${classesOf(css)}"${named}>${listed}</div>`;
      return `${indent}<p class="${classesOf(css)}"${named}>${styledRuns(node, text, family, colorOf)}</p>`;
    }
    if (VECTORS.has(type)) {
      const fill = fills.at(-1);
      const stroke = strokes.at(-1);
      const fillPaths = ((node.fillGeometry ?? []) as ReadonlyArray<Record_>).map((geometry) => ({
        d: pathOf(document.blobs[num(geometry.commandsBlob, -1)]),
        rule: geometry.windingRule === "EVENODD" ? "evenodd" : "nonzero",
      }));
      const strokePaths = ((node.strokeGeometry ?? []) as ReadonlyArray<Record_>).map((geometry) =>
        pathOf(document.blobs[num(geometry.commandsBlob, -1)]),
      );
      // A vector Figma has not outlined keeps its network: its regions filled, its line stroked.
      const data = (node.vectorData ?? {}) as Record_;
      const drawn = (data.normalizedSize ?? {}) as Record_;
      const network =
        fillPaths.length === 0 || strokePaths.length === 0
          ? networkOf(
              document.blobs[num(data.vectorNetworkBlob, -1)],
              num(drawn.x) > 0 ? width / num(drawn.x) : 1,
              num(drawn.y) > 0 ? height / num(drawn.y) : 1,
            )
          : null;
      // A fill on an open line fills it as if closed, as Figma does.
      const filled =
        fillPaths.length > 0
          ? fillPaths
          : network && network.fills.length > 0
            ? network.fills
            : network?.stroke
              ? [
                  {
                    d: network.stroke.replace(/(?=M)/gu, "Z").replace(/^Z/u, "") + "Z",
                    rule: "nonzero",
                  },
                ]
              : [];
      const cap =
        node.strokeCap === "ROUND" ? "round" : node.strokeCap === "SQUARE" ? "square" : "butt";
      const join =
        node.strokeJoin === "ROUND" ? "round" : node.strokeJoin === "BEVEL" ? "bevel" : "miter";
      const paint = svgPaint(fill);
      // The drawing's one colour is its own (`text-…` on it, `currentColor` in its shapes), so an
      // instance recolours it as it recolours words; a drawing kept as a file writes its colours.
      const ink =
        fill?.type === "SOLID"
          ? colorOf(fill)
          : stroke?.type === "SOLID" && !paint
            ? colorOf(stroke)
            : null;
      const shapesWith = (own: boolean) => {
        const color = (attribute: "fill" | "stroke", value: string) =>
          own && value === ink
            ? ` ${attribute}="currentColor"`
            : own
              ? svgColor(attribute, value)
              : ` ${attribute}="${baseColor(value)}"`;
        return [
          ...(paint
            ? [
                paint.defs,
                ...filled
                  .filter((p) => p.d)
                  .map((p) =>
                    fill?.type === "SOLID"
                      ? `<path d="${p.d}" fill-rule="${p.rule}"${color("fill", colorOf(fill))} />`
                      : `<path d="${p.d}" fill-rule="${p.rule}" fill="${paint.fill}" />`,
                  ),
              ].filter(Boolean)
            : []),
          ...(stroke && stroke.type === "SOLID"
            ? strokePaths.length > 0
              ? strokePaths
                  .filter(Boolean)
                  .map((d) => `<path d="${d}"${color("fill", colorOf(stroke))} />`)
              : network?.stroke && num(node.strokeWeight) > 0
                ? [
                    `<path d="${network.stroke}" fill="none"${color("stroke", colorOf(stroke))} stroke-width="${Math.round(num(node.strokeWeight) * 100) / 100}" stroke-linecap="${cap}" stroke-linejoin="${join}" />`,
                  ]
                : []
            : []),
        ];
      };
      // A boolean of shapes is a joined shape: Figma's outline first, its parts kept unseen.
      const parts =
        type === "BOOLEAN_OPERATION" && fill?.type === "SOLID" && filled.length === 1
          ? (tree.children.get(idOf(node.guid)) ?? []).map((child) => {
              const d = pathOf(
                document.blobs[
                  num(((child.fillGeometry ?? []) as ReadonlyArray<Record_>)[0]?.commandsBlob, -1)
                ],
              );
              const t = (child.transform ?? {}) as Record_;
              const matrix = [
                t.m00 ?? 1,
                t.m10 ?? 0,
                t.m01 ?? 0,
                t.m11 ?? 1,
                t.m02 ?? 0,
                t.m12 ?? 0,
              ]
                .map((value) => round2(num(value)))
                .join(" ");
              return d
                ? `<path data-name="${escapeAttribute(String(child.name ?? "Shape"))}" visibility="hidden" d="${d}"${matrix === "1 0 0 1 0 0" ? "" : ` transform="matrix(${matrix})"`} />`
                : "";
            })
          : [];
      const joined =
        parts.length > 1 && parts.every(Boolean) ? JOINS[String(node.booleanOperation)] : undefined;
      const shapes = shapesWith(true).map((shape, index) =>
        joined && index === 0 ? shape.replace("<path ", '<path data-joined="" ') : shape,
      );
      if (joined) shapes.push(...parts);
      if (ink && shapes.length > 0) css.push(["color", ink]);
      if (shapes.length === 0 && type === "ELLIPSE") {
        // Half of each side: an ellipse on any box, where a full radius makes a wide one a pill.
        css.push(["border-radius", "50%"]);
        if (fill?.type === "SOLID") css.push(["background-color", colorOf(fill)]);
        return `${indent}<div class="${classesOf(css)}"${named}></div>`;
      }
      // A vector with no paint draws nothing, as in Figma.
      if (shapes.length === 0 && !fill && !stroke) return "";
      if (shapes.length === 0) {
        const painted = String(fill?.type ?? stroke?.type ?? "")
          .toLowerCase()
          .replaceAll("_", " ");
        if (fill?.type === "IMAGE")
          leave("shape filled with a picture", "shapes filled with a picture");
        else if (filled.length === 0 && !network)
          leave(
            "shape whose outline the file does not hold",
            "shapes whose outline the file does not hold",
          );
        else leave(`shape painted ${painted}`, `shapes painted ${painted}`);
        return `${indent}<div class="${classesOf(css)}"${named} data-missing="figma"></div>`;
      }
      const box = `0 0 ${Math.round(width * 100) / 100} ${Math.round(height * 100) / 100}`;
      // A large drawing (a map, an illustration, outlined words) is a picture of the design, once
      // however often it stands: the file stays a file a person and an agent can read.
      if (shapes.reduce((total, shape) => total + shape.length, 0) > LARGE_DRAWING) {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${Math.round(width * 100) / 100}" height="${Math.round(height * 100) / 100}" overflow="visible">${shapesWith(false).join("")}</svg>`;
        const hash = contentHash(svg);
        pictures.set(hash, new TextEncoder().encode(svg));
        return `${indent}<img src="${FIGMA_PICTURE}${hash}" alt="" class="${classesOf(css)}"${named} />`;
      }
      return `${indent}<svg class="${classesOf(css)}" viewBox="${box}" overflow="visible"${named}${joined ? ` data-join="${joined}"` : ""}>\n${shapes.map((shape) => `${indent}  ${shape}`).join("\n")}\n${indent}</svg>`;
    }
    if (type === "INSTANCE") {
      const symbol = idOf((node.symbolData as Record_ | undefined)?.symbolID);
      const part = partNames.get(symbol);
      // A part that names itself (a file can hold one) is drawn, not named: no endless part.
      if (part && !drawing.has(symbol)) {
        const assigned = ((node.componentPropAssignments ?? []) as ReadonlyArray<Record_>).map(
          (assignment) => ({
            name: propNames.get(idOf(assignment.defID)),
            kind: propKinds.get(idOf(assignment.defID)),
            value: (assignment.value ?? {}) as Record_,
          }),
        );
        const props = assigned
          .map(({ name: prop, kind, value }) => {
            if (!prop) return "";
            if (kind === "TEXT") {
              const words = (value.textValue as Record_ | undefined)?.characters;
              return typeof words === "string" ? ` ${prop}="${escapeAttribute(words)}"` : "";
            }
            if (kind === "BOOL" && typeof value.boolValue === "boolean")
              return ` ${prop}="${value.boolValue}"`;
            return "";
          })
          .join("");
        const chosen = variantAttributes.get(symbol) ?? "";
        const place = classesOf(
          css.filter(([property]) =>
            [
              "position",
              "left",
              "top",
              "width",
              "height",
              "flex",
              "align-self",
              "flex-shrink",
              "rotate",
              "class",
            ].includes(property),
          ),
        );
        // A nested component another is swapped for (an instance-swap prop): the slot of that
        // name, this one what it holds when the instance gives none.
        const swaps = assigned
          .filter((each) => each.kind === "INSTANCE_SWAP" && each.name)
          .map((each) => {
            const swapped = partNames.get(idOf(each.value.guidValue));
            return swapped ? `${indent}  <x-${swapped} slot="${each.name}"></x-${swapped}>` : "";
          })
          .filter(Boolean);
        // What an instance puts in a slot (a frame the file keeps aside for it): its layers,
        // each with the slot's name, laid as that frame lays them.
        const slotted = ((node.componentPropAssignments ?? []) as ReadonlyArray<Record_>).flatMap(
          (assignment) => {
            const prop = propNames.get(idOf(assignment.defID));
            const value = (assignment.value ?? {}) as Record_;
            const content = (value.slotContentIdValue ??
              ((assignment.varValue as Record_ | undefined)?.value as Record_ | undefined)
                ?.slotContentIdValue) as Record_ | undefined;
            const holder = content ? tree.byId.get(idOf(content.guid)) : undefined;
            if (!prop || propKinds.get(idOf(assignment.defID)) !== "SLOT" || !holder) return [];
            const laid =
              holder.stackMode === "HORIZONTAL" || holder.stackMode === "VERTICAL"
                ? (holder.stackMode as "HORIZONTAL" | "VERTICAL")
                : null;
            return (tree.children.get(idOf(holder.guid)) ?? [])
              .map((child) => layer(child, laid, `${indent}  `, false))
              .filter(Boolean)
              .map((html) => html.replace(/^(\s*<[\w-]+)/u, `$1 slot="${escapeAttribute(prop)}"`));
          },
        );
        const sets = setsOf(node, `${indent}  `);
        const inner = [...swaps, ...slotted, ...sets];
        const element = `${indent}<x-${part}${place ? ` class="${place}"` : ""}${target ? named : pressOf(node).attributes}${chosen}${props}>${inner.length > 0 ? `\n${inner.join("\n")}\n${indent}` : ""}</x-${part}>`;
        // Swapped by a prop, its slot is the prop's; swapped by an instance's change, its own name.
        const swappedBy = insidePart
          ? (propOf(node, "OVERRIDDEN_SYMBOL_ID") ??
            (keysOfNode.some((key) => swapped.has(key)) ? target : undefined))
          : undefined;
        if (swappedBy) for (const key of keysOfNode) placeOf.set(key, place);
        // A mode of its own: an element around it that lays nothing out chooses it.
        const worn = modesWorn(node, false);
        const standing = worn
          ? `${indent}<div class="contents"${worn}>\n${element.replace(/^/gmu, "  ")}\n${indent}</div>`
          : element;
        return swappedBy
          ? `${indent}<slot name="${escapeAttribute(swappedBy)}">\n${standing.replace(/^/gmu, "  ")}\n${indent}</slot>`
          : standing;
      }
    }
    if (RECTANGLES.has(type) && film !== null) {
      css.push(["object-fit", "cover"]);
      return `${indent}${filmTag(film, classesOf(css), named)}`;
    }
    if (
      RECTANGLES.has(type) &&
      picture &&
      fills.at(-1)?.type === "IMAGE" &&
      standsAsPicture(fills.at(-1)!)
    ) {
      const mode = fills.at(-1)!.imageScaleMode;
      css.push(["object-fit", mode === "FIT" ? "contain" : mode === "STRETCH" ? "fill" : "cover"]);
      return `${indent}<img src="${picture}" alt="" class="${classesOf(css)}"${named} />`;
    }
    if (!CONTAINERS.has(type) && !RECTANGLES.has(type)) {
      const kind = type.toLowerCase().replaceAll("_", " ");
      leave(`${kind} layer`, `${kind} layers`);
      return `${indent}<div class="${classesOf(css)}"${named} data-missing="figma"></div>`;
    }
    // A frame: auto layout as flex, else its children placed where they stand.
    const layout =
      node.stackMode === "HORIZONTAL" || node.stackMode === "VERTICAL"
        ? (node.stackMode as "HORIZONTAL" | "VERTICAL")
        : null;
    if (layout) {
      css.push(["display", "flex"], ["flex-direction", layout === "HORIZONTAL" ? "row" : "column"]);
      const spacing = boundOf(node, "STACK_SPACING") ?? px(num(node.stackSpacing));
      if (node.stackWrap === "WRAP") {
        // Wrapped, the rows keep their own spacing between them.
        css.push(["flex-wrap", "wrap"]);
        if (num(node.stackSpacing) > 0)
          css.push([layout === "HORIZONTAL" ? "column-gap" : "row-gap", spacing]);
        const between = num(node.stackCounterSpacing, num(node.stackSpacing));
        if (between > 0)
          css.push([layout === "HORIZONTAL" ? "row-gap" : "column-gap", px(between)]);
      } else if (num(node.stackSpacing) > 0) css.push(["gap", spacing]);
      const left = num(node.stackHorizontalPadding);
      const topPadding = num(node.stackVerticalPadding);
      const right = num(node.stackPaddingRight, left);
      const bottom = num(node.stackPaddingBottom, topPadding);
      if (left || topPadding || right || bottom)
        css.push(["padding", `${px(topPadding)} ${px(right)} ${px(bottom)} ${px(left)}`]);
      const justify: Record<string, string> = {
        CENTER: "center",
        MAX: "flex-end",
        SPACE_BETWEEN: "space-between",
        SPACE_EVENLY: "space-evenly",
      };
      const items: Record<string, string> = {
        CENTER: "center",
        MAX: "flex-end",
        BASELINE: "baseline",
        MIN: "flex-start",
      };
      const primary = justify[String(node.stackPrimaryAlignItems)];
      if (primary) css.push(["justify-content", primary]);
      css.push(["align-items", items[String(node.stackCounterAlignItems)] ?? "flex-start"]);
      // A child placed freely in an auto layout stands in this frame, not one further out.
      if (
        (tree.children.get(idOf(node.guid)) ?? []).some(
          (child) => child.stackPositioning === "ABSOLUTE",
        ) &&
        !css.some(([property]) => property === "position")
      )
        css.push(["position", "relative"]);
    } else if (
      (tree.children.get(idOf(node.guid)) ?? []).length > 0 &&
      !css.some(([p]) => p === "position")
    ) {
      css.push(["position", "relative"]);
    }
    // A film fills it under what it holds.
    if (film !== null && !css.some(([property]) => property === "position"))
      css.push(["position", "relative"]);
    const slot = insidePart ? slotOf(node) : undefined;
    // A group's or a section's children are placed on what holds it: they keep no sides of it.
    const holder: Holder | null =
      type === "GROUP" || type === "SECTION"
        ? null
        : { width, height, tall: !root || rootTag === "div" };
    const inner = `${indent}${slot ? "    " : "  "}`;
    const drawnKids = [
      ...(film === null
        ? []
        : [
            `${inner}${filmTag(film, "absolute inset-0 size-full object-cover pointer-events-none")}`,
          ]),
      ...masked(tree.children.get(idOf(node.guid)) ?? [], layout, inner, holder),
    ];
    const kids = slot
      ? [
          `${indent}  <slot name="${escapeAttribute(slot)}">${drawnKids.length > 0 ? `\n${drawnKids.join("\n")}\n${indent}  ` : ""}</slot>`,
        ]
      : drawnKids;
    const classes = classesOf(css);
    const tag = root ? rootTag : "div";
    // A screen's body and a part's root keep their own look in any design.
    const grids = gridsOf(node, width, height);
    // A screen's own way on (after a delay, by a key) is its body's.
    const own =
      (root && rootTag === "body" ? pressOf(node).attributes : "") +
      (root && grain !== null ? ` ${GRAIN_ATTRIBUTE}="${String(grain)}"` : "");
    const open = `${indent}<${tag}${classes ? ` class="${classes}"` : ""}${root ? ` ${BROUGHT_ATTRIBUTE}${own}` : named}${modesWorn(node, root)}${grids ? ` ${GRID_ATTRIBUTE}="${grids}"` : ""}>`;
    return kids.length === 0
      ? `${open}</${tag}>`
      : `${open}\n${kids.join("\n")}\n${indent}</${tag}>`;
  };

  // Parts first: instances on the screens name them. A set of variants is one part whose
  // choices its variants' names say, decided before any part is drawn, so an instance anywhere
  // names the set and its choices.
  const setOf = new Map<string, Record_>();
  for (const set of tree.byId.values()) {
    if (!isComponentSet(set)) continue;
    const variants = (tree.children.get(idOf(set.guid)) ?? []).filter(
      (child) => child.type === "SYMBOL",
    );
    const choices = variantChoices(variants.map((variant) => String(variant.name ?? "")));
    if (choices === null) continue;
    const name = uniquePart(slug(String(set.name ?? "part")));
    variants.forEach((variant, index) => {
      partNames.set(idOf(variant.guid), name);
      variantAttributes.set(
        idOf(variant.guid),
        choices[index]!.map(([key, value]) => ` ${key}="${value}"`).join(""),
      );
      setOf.set(idOf(variant.guid), set);
    });
  }
  // A variant's own name is no part any longer: a later part may take it.
  const definitionsOf = (node: Record_) => [
    ...((setOf.get(idOf(node.guid))?.componentPropDefs ?? []) as ReadonlyArray<Record_>),
    ...((node.componentPropDefs ?? []) as ReadonlyArray<Record_>),
  ];
  /** A part's props as its template's attributes: words with their default, a switch `true | false`. */
  const propsOf = (node: Record_) =>
    definitionsOf(node)
      .map((definition) => {
        const prop = propNames.get(idOf(definition.id));
        const initial = (definition.initialValue ?? {}) as Record_;
        if (!prop) return "";
        if (definition.type === "TEXT") {
          const words = (initial.textValue as Record_ | undefined)?.characters;
          return ` ${prop}="${escapeAttribute(typeof words === "string" ? words : "")}"`;
        }
        if (definition.type === "BOOL")
          return ` ${prop}="${initial.boolValue === false ? "false | true" : "true | false"}"`;
        return "";
      })
      .join("");
  /** The switches a part's root says, so a layer inside can follow them. */
  const switchesOf = (node: Record_) =>
    definitionsOf(node)
      .filter((definition) => definition.type === "BOOL" && propNames.has(idOf(definition.id)))
      .map(
        (definition) =>
          ` data-${propNames.get(idOf(definition.id))}="{${propNames.get(idOf(definition.id))}}"`,
      )
      .join("");
  /** One component's own file: its root takes the instance's place, sized as the component. */
  const drawPart = (node: Record_) => {
    insidePart = true;
    namesInPart = new Set();
    drawing.add(idOf(node.guid));
    const size = (node.size ?? {}) as Record_;
    const body = layer(node, null, "  ", true, "div").replace(
      /^(\s*)<div(?: class="([^"]*)")?/u,
      (_whole, space: string, classes: string | undefined) =>
        `${space}<div class="${[
          classesOf([
            ["width", px(num(size.x))],
            ["height", px(num(size.y))],
          ]),
          classes ?? "",
        ]
          .join(" ")
          .trim()}"${switchesOf(node)}`,
    );
    insidePart = false;
    drawing.delete(idOf(node.guid));
    return body;
  };
  // Every changed layer's name in its part, before any part is drawn: an instance in one part
  // may change a layer of another drawn after it. In the order each part draws its layers.
  const nameTargets = (node: Record_) => {
    const keys = [idOf(node.guid), ...(node.overrideKey ? [idOf(node.overrideKey)] : [])];
    if (node.visible === false && !keys.some((key) => shown.has(key))) return;
    targetName(node);
    if (
      node.type === "INSTANCE" &&
      partNames.has(idOf((node.symbolData as Record_ | undefined)?.symbolID))
    )
      return;
    for (const child of tree.children.get(idOf(node.guid)) ?? []) nameTargets(child);
  };
  for (const id of partNames.keys()) {
    namesInPart = new Set();
    nameTargets(tree.byId.get(id)!);
  }
  /**
   * What a set's variants change to as the pointer comes on one or presses it (Figma's change to
   * another state, on hover, on entering, while pressed, on a press down): each its look then.
   * Changing back as the pointer leaves is what a look on hover does by itself; a change on a
   * click, or to another set's variant, is counted.
   */
  const variantStates = (variants: ReadonlyArray<Record_>): ReadonlyArray<VariantState> =>
    variants.flatMap((variant, from) =>
      ((variant.prototypeInteractions ?? []) as ReadonlyArray<Record_>).flatMap(
        (interaction): ReadonlyArray<VariantState> => {
          if (interaction.isDeleted === true) return [];
          const kind = String(((interaction.event ?? {}) as Record_).interactionType ?? "");
          const action = ((interaction.actions ?? []) as ReadonlyArray<Record_>)[0];
          if (action?.navigationType !== "SWAP_STATE") return [];
          if (kind === "MOUSE_LEAVE" || kind === "MOUSE_OUT") return [];
          const to = variants.findIndex(
            (each) => idOf(each.guid) === idOf(action.transitionNodeID),
          );
          const on =
            kind === "ON_HOVER" || kind === "MOUSE_ENTER" || kind === "MOUSE_IN"
              ? "hover"
              : kind === "ON_PRESS" || kind === "MOUSE_DOWN"
                ? "active"
                : null;
          if (to === -1 || to === from || on === null) {
            skip(
              "change of a component's state on a click",
              "changes of a component's state on a click",
            );
            return [];
          }
          return [{ from, to, on }];
        },
      ),
    );
  const written = new Set<string>();
  const partCount = new Set(partNames.values()).size;
  for (const set of tree.byId.values()) {
    if (!isComponentSet(set)) continue;
    const variants = (tree.children.get(idOf(set.guid)) ?? []).filter(
      (child) => child.type === "SYMBOL",
    );
    const first = variants[0];
    if (!first || !setOf.has(idOf(first.guid))) continue;
    // One set's variants share their layers' names: those an instance changes are named alike.
    // Its prototype's change of one to another on hover or press is that one's look then.
    const states = variantStates(variants);
    const merged = mergeVariants(
      variants.map((variant) => ({ name: String(variant.name ?? ""), html: drawPart(variant) })),
      states,
    );
    for (let lost = merged?.statesLost ?? states.length; lost > 0; lost--)
      skip(
        "look on hover of a component whose states are drawn differently",
        "looks on hover of components whose states are drawn differently",
      );
    if (merged === null) continue;
    const name = partNames.get(idOf(first.guid))!;
    for (const variant of variants) written.add(idOf(variant.guid));
    files.push({
      file: `parts/${name}.html`,
      text: `<template${merged.props}${propsOf(first)}>\n${merged.html}\n</template>\n`,
    });
    progress?.("components", files.length, partCount);
  }
  for (const [id, name] of partNames) {
    if (written.has(id)) continue;
    written.add(id);
    const node = tree.byId.get(id)!;
    files.push({
      file: `parts/${name}.html`,
      text: `<template${propsOf(node)}>\n${drawPart(node)}\n</template>\n`,
    });
    progress?.("components", files.length, partCount);
  }

  // Screens: every frame standing on a page, or in a section on one, each page's in its order.
  // What else stands on a page of a file (a title beside the frames, a loose shape) is one more
  // screen of that page, called by its name; copied from Figma, it goes where the paste goes.
  // A section is one board, so one screen (`sectionIsBoard`), or a group of screens.
  type Placed = { node: Record_; x: number; y: number; section: string | null };
  const pageScreens: Array<{ page: string; screens: Placed[]; loose: Record_[] }> = [];
  /** A screen's ground when it paints none: the section it stands in shows through, as in Figma. */
  const grounds = new Map<Record_, Record_>();
  const sizeOfNode = (node: Record_) => {
    const size = (node.size ?? {}) as Record_;
    return { width: num(size.x), height: num(size.y) };
  };
  const offsetOf = (node: Record_) => {
    const transform = (node.transform ?? {}) as Record_;
    return { x: num(transform.m02), y: num(transform.m12) };
  };
  for (const page of tree.byId.values()) {
    if (page.type !== "CANVAS" || page.internalOnly === true) continue;
    const entry = {
      page: String(page.name ?? "Page"),
      screens: [] as Placed[],
      loose: [] as Record_[],
    };
    const walk = (
      parent: Record_,
      section: Record_ | null,
      at: { x: number; y: number },
      called: string | null,
    ) => {
      for (const child of tree.children.get(idOf(parent.guid)) ?? []) {
        if (child.visible === false) continue;
        const own = offsetOf(child);
        const place = { x: at.x + own.x, y: at.y + own.y };
        if (child.type === "SECTION") {
          const inside = (tree.children.get(idOf(child.guid)) ?? []).filter(
            (each) => each.visible !== false && each.size !== undefined,
          );
          const board = sectionIsBoard(
            inside.map((each) => ({
              type: isComponentSet(each) ? "COMPONENT_SET" : String(each.type),
              ...sizeOfNode(each),
            })),
          );
          if (board) entry.screens.push({ node: child, ...place, section: called });
          else
            walk(
              child,
              paintsOf(child.fillPaints).at(-1) ?? section,
              place,
              String(child.name ?? "Section"),
            );
        } else if (child.type === "FRAME" && !isComponentSet(child)) {
          entry.screens.push({ node: child, ...place, section: called });
          if (section && paintsOf(child.fillPaints).length === 0) grounds.set(child, section);
        }
        // A layer has a size; variables, styles and the like stand on a page with none.
        else if (child.type !== "SYMBOL" && !isComponentSet(child) && child.size !== undefined) {
          entry.loose.push(child);
        }
      }
    };
    walk(page, null, { x: 0, y: 0 }, null);
    pageScreens.push(entry);
  }
  const total = pageScreens.reduce(
    (count, entry) => count + entry.screens.length + (entry.loose.length > 0 ? 1 : 0),
    0,
  );
  const pages: Array<{ name: string; screens: string[] }> = [];
  let loose: string | null = null;
  let done = 0;
  const writeScreen = (title: string, width: number, height: number | null, body: string) => {
    const file = free(slug(title));
    files.push({
      file,
      text: `<!doctype html>\n<title>${escapeText(title)}</title>\n<meta name="viewport" content="width=${Math.round(width)}${height === null ? "" : `, height=${Math.round(height)}`}" />\n${body}\n`,
    });
    progress?.("screens", ++done, total);
    return file;
  };
  const places: Record<string, { x: number; y: number }> = {};
  /** Each screen's file by its frame (or loose layer): where a press of the prototype leads. */
  const screenFiles = new Map<string, string>();
  for (const entry of pageScreens) {
    const written: string[] = [];
    const titles = screenTitles(
      entry.screens.map(({ node, section }) => ({
        name: String(node.name ?? "Screen"),
        section,
      })),
    );
    for (const [index, { node: screen, x, y }] of entry.screens.entries()) {
      const size = (screen.size ?? {}) as Record_;
      // A frame that hugs what it holds grows with it, unless it is shorter than a page of its
      // width stands anyway: then it names its height, so no page stands below it.
      const fixedHeight =
        screen.type === "SECTION" ||
        screen.stackMode !== "VERTICAL" ||
        screen.stackPrimarySizing === "FIXED" ||
        num(size.y, 900) < deviceHeight(num(size.x, 1440));
      const ground = grounds.get(screen);
      const body = layer(
        ground ? { ...screen, fillPaints: [ground] } : screen,
        null,
        "",
        true,
        "body",
        null,
        fixedHeight,
      );
      const file = writeScreen(
        titles[index]!,
        num(size.x, 1440),
        fixedHeight ? num(size.y, 900) : null,
        body,
      );
      places[file] = { x: Math.round(x), y: Math.round(y) };
      screenFiles.set(idOf(screen.guid), file);
      written.push(file);
    }
    if (entry.loose.length > 0 && document.clipboard === true) {
      loose = [loose, ...entry.loose.map((node) => layer(node, "VERTICAL", "", false))]
        .filter(Boolean)
        .join("\n");
    } else if (entry.loose.length > 0) {
      // Placed as they stand, from the top left of what they cover.
      const boxes = entry.loose.map((node) => {
        const transform = (node.transform ?? {}) as Record_;
        const size = (node.size ?? {}) as Record_;
        return { x: num(transform.m02), y: num(transform.m12), w: num(size.x), h: num(size.y) };
      });
      const left = Math.min(...boxes.map((box) => box.x));
      const top = Math.min(...boxes.map((box) => box.y));
      const width = Math.max(...boxes.map((box) => box.x + box.w)) - left;
      const height = Math.max(...boxes.map((box) => box.y + box.h)) - top;
      const kids = entry.loose
        .map((node) => {
          const transform = (node.transform ?? {}) as Record_;
          return layer(
            {
              ...node,
              transform: {
                ...transform,
                m02: num(transform.m02) - left,
                m12: num(transform.m12) - top,
              },
            },
            null,
            "  ",
            false,
          );
        })
        .filter(Boolean);
      const file = writeScreen(
        entry.page,
        width,
        height,
        `<body class="relative" ${BROUGHT_ATTRIBUTE}>\n${kids.join("\n")}\n</body>`,
      );
      places[file] = { x: Math.round(left), y: Math.round(top) };
      for (const node of entry.loose) screenFiles.set(idOf(node.guid), file);
      written.push(file);
    }
    if (written.length > 0) pages.push({ name: entry.page, screens: written });
  }

  // A press leads to the screen its frame is, or stands in; one leading to no screen goes, counted.
  const screenOfNode = (id: string): string | undefined => {
    for (let at = tree.byId.get(id), depth = 0; at && depth < 64; depth++) {
      const file = screenFiles.get(idOf(at.guid));
      if (file) return file;
      at = tree.byId.get(idOf((at.parentIndex as Record_ | undefined)?.guid));
    }
    return undefined;
  };
  for (const [index, entry] of files.entries()) {
    if (!entry.text.includes("figma-node:")) continue;
    const text = entry.text.replace(
      /((?: data-on="[^"]*")?) data-(go|open)="figma-node:([^"]+)"((?: data-(?:motion|place)="[^"]*"| data-keep)*)/gu,
      (_whole, start: string, kind: string, id: string, rest: string) => {
        const file = screenOfNode(id);
        if (file) return `${start} data-${kind}="${file}"${rest}`;
        skip(
          "press of a prototype leading to no screen",
          "presses of a prototype leading to no screen",
        );
        return "";
      },
    );
    files[index] = { ...entry, text };
  }

  // The same drawing again in one file is drawn from the first (`<use>`): an icon in a list, or
  // in each variant of a set, is there once. Its colour stays its own: `currentColor` follows.
  for (const [index, entry] of files.entries()) {
    const seen = new Map<string, string>();
    const text = entry.text.replace(
      /<svg([^>]*)>([\s\S]*?)<\/svg>/gu,
      (whole, attributes: string, inner: string) => {
        const key = `${/viewBox="[^"]*"/u.exec(attributes)?.[0] ?? ""}|${inner.trim()}`;
        // A joined shape keeps its outline and parts as its own children.
        if (inner.length < 600 || inner.includes(" id=") || attributes.includes("data-join"))
          return whole;
        const id = seen.get(key);
        if (id) return `<svg${attributes}><use href="#${id}" /></svg>`;
        const own = `figma-drawing-${contentHash(key).slice(0, 10)}`;
        seen.set(key, own);
        return `<svg${attributes}><g id="${own}">${inner}</g></svg>`;
      },
    );
    if (text !== entry.text) files[index] = { ...entry, text };
  }

  // The same component twice (a file often holds copies of a set) is one part: the copy's
  // instances name the first. Again until no two are alike, as a merge can make two others alike.
  for (;;) {
    const first = new Map<string, string>();
    const renamed = new Map<string, string>();
    for (const entry of files) {
      const part = /^parts\/(.+)\.html$/u.exec(entry.file)?.[1];
      if (!part) continue;
      const kept = first.get(entry.text);
      if (kept) renamed.set(part, kept);
      else first.set(entry.text, part);
    }
    if (renamed.size === 0) break;
    const tag = new RegExp(`(</?x-)(${[...renamed.keys()].join("|")})(?=[\\s>])`, "gu");
    for (let index = files.length - 1; index >= 0; index--) {
      const part = /^parts\/(.+)\.html$/u.exec(files[index]!.file)?.[1];
      if (part && renamed.has(part)) files.splice(index, 1);
      else
        files[index] = {
          ...files[index]!,
          text: files[index]!.text.replace(
            tag,
            (_whole, open: string, name: string) => `${open}${renamed.get(name)}`,
          ),
        };
    }
  }

  // The theme: its variables, and the fonts its words use.
  const imports = [...families]
    .filter(
      ([family]) => !/^(SF Pro|SF Mono|New York|Helvetica|Arial|Times|Georgia)/iu.test(family),
    )
    .map(
      ([family, weights]) =>
        `@import url("https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replaceAll("%20", "+")}:wght@${[...weights].sort((a, b) => a - b).join(";")}&display=swap");`,
    );
  if (themeLines.size > 0 || imports.length > 0 || textStyles.size > 0) {
    const base = themeLines.get("") ?? [];
    // A collection's first mode worn by name inside another: its values under that name.
    for (const [axis, mode] of basesWorn) {
      const names = new Set(
        [...valuesOf]
          .filter(([, values]) => values.some((value) => value.axis === axis))
          .map(([name]) => name),
      );
      const lines = base.filter((line) => names.has(/^\s*(--[\w-]+):/u.exec(line)?.[1] ?? ""));
      if (lines.length > 0) themeLines.set(`[data-${axis}="${mode}"]`, lines);
    }
    const blocks = [...themeLines].filter(([block]) => block !== "");
    let text =
      [
        ...imports,
        ...(base.length > 0 || textStyles.size > 0 ? [`@theme {\n${base.join("\n")}\n}`] : []),
        ...blocks.map(([block, lines]) => `${block} {\n${lines.join("\n")}\n}`),
      ].join("\n\n") + "\n";
    for (const style of new Set(textStyles.values())) {
      const value = (property: TextStyleProperty) =>
        style.look.find(([each]) => each === property)?.[1] ?? null;
      text = writeTextStyle(text, {
        name: style.name,
        values: Object.fromEntries(
          TEXT_STYLE_PROPERTIES.map((property) => [property, value(property)]),
        ) as Record<TextStyleProperty, string | null>,
      });
    }
    files.push({ file: "theme.css", text });
  }
  return {
    files,
    pictures,
    missing,
    picturesMissing,
    loose,
    left,
    skipped,
    near: nearly,
    pages: pages.length > 1 ? pages : [],
    places,
  };
}
