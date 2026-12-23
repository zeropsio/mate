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

import { utilitiesFor } from "../utilities.ts";
import { readKiwiMessage, readKiwiSchema, type KiwiValue } from "./kiwi.ts";

type Record_ = { readonly [field: string]: KiwiValue };

/** A Figma document as read: its nodes, the blobs they name, and the pictures by hash. */
export interface FigmaDocument {
  readonly nodes: ReadonlyArray<Record_>;
  readonly blobs: ReadonlyArray<Uint8Array>;
  /** Hash (hex) → bytes; a clipboard carries none. */
  readonly pictures: ReadonlyMap<string, Uint8Array>;
}

const ascii = (bytes: Uint8Array, length: number) =>
  String.fromCharCode(...bytes.subarray(0, length));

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
  if (chunks.length < 2) throw new Error("That Figma file is cut short.");
  const schema = readKiwiSchema(inflateSync(chunks[0]!));
  const data = chunks[1]!;
  const zstd = data[0] === 0x28 && data[1] === 0xb5 && data[2] === 0x2f && data[3] === 0xfd;
  const message = readKiwiMessage(schema, "Message", zstd ? decompress(data) : inflateSync(data));
  const nodes = (message.nodeChanges ?? []) as ReadonlyArray<Record_>;
  const blobs = ((message.blobs ?? []) as ReadonlyArray<Record_>).map(
    (blob) => (blob.bytes as Uint8Array | undefined) ?? new Uint8Array(),
  );
  return { nodes, blobs };
}

/** A dropped `.fig`: a zip with `canvas.fig` and `images/<hash>`, or the canvas alone. */
export function readFigFile(bytes: Uint8Array): FigmaDocument {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(bytes);
    const canvas = files["canvas.fig"];
    if (!canvas) throw new Error("That Figma file holds no canvas.");
    const pictures = new Map<string, Uint8Array>();
    for (const [name, content] of Object.entries(files)) {
      const hash = /^images\/([0-9a-f]{40})$/u.exec(name)?.[1];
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
  return { ...document, pictures };
}

// ── The design it becomes ──────────────────────────────────────────────────────────────────────

export interface FigmaImport {
  /** New files: screens (`home.html`), parts (`parts/card.html`), and `theme.css` when it has variables. */
  readonly files: ReadonlyArray<{ readonly file: string; readonly text: string }>;
  /** Pictures to put into the design: each file's `figma-picture:<hash>` stands for its address. */
  readonly pictures: ReadonlyMap<string, Uint8Array>;
  /** Layers it could not carry, standing as empty boxes. */
  readonly missing: number;
  /** Pictures named but not in the file or the clipboard. */
  readonly picturesMissing: number;
  /** Layers that stand on a page outside any frame (a copied button, a group): HTML to put in a screen. */
  readonly loose: string | null;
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

/** CSS declarations as the file's Tailwind classes. */
const classesOf = (css: ReadonlyArray<readonly [string, string]>) =>
  css.flatMap(([property, value]) => utilitiesFor(property, value)).join(" ");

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
function mergeVariants(variants: ReadonlyArray<{ readonly name: string; readonly html: string }>): {
  readonly html: string;
  readonly props: string;
  readonly attributes: ReadonlyArray<string>;
} | null {
  if (variants.length < 2) return null;
  const choicesOf = variants.map((variant) =>
    variant.name.split(",").map((pair) => {
      const [key, value] = pair.split("=").map((part) => slug(part ?? ""));
      return key && value && pair.includes("=") ? ([key, value] as const) : null;
    }),
  );
  if (choicesOf.some((pairs) => pairs.some((pair) => pair === null))) return null;
  const pairsOf = choicesOf as ReadonlyArray<ReadonlyArray<readonly [string, string]>>;
  const keys = pairsOf[0]!.map(([key]) => key);
  if (pairsOf.some((pairs) => pairs.map(([key]) => key).join() !== keys.join())) return null;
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
    const target = nodes[0]!;
    const all = [...shared, ...own].join(" ");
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
  return { html: serialize(trees[0]!), props: choices.join(""), attributes };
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
): string {
  const data = (node.textData ?? {}) as Record_;
  const ids = Array.isArray(data.characterStyleIDs)
    ? (data.characterStyleIDs as ReadonlyArray<number>)
    : [];
  const words = (part: string) => escapeText(part).replace(/\n/gu, "<br />");
  if (ids.length === 0) return words(text);
  const table = new Map<number, Record_>();
  for (const entry of (data.styleOverrideTable ?? []) as ReadonlyArray<Record_>) {
    table.set(num(entry.styleID), entry);
  }
  // Each character's style id by its place in the text (code points, as Figma counts them).
  const characters = [...text];
  let out = "";
  let start = 0;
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
    return classes ? `<span class="${classes}">${words(part)}</span>` : words(part);
  };
  for (let at = 1; at <= characters.length; at++) {
    if (at === characters.length || (ids[at] ?? 0) !== (ids[start] ?? 0)) {
      out += run(start, at);
      start = at;
    }
  }
  return out;
}

/**
 * The document as design files. `taken` says which files the design already has, so new names
 * never overwrite them.
 */
export function figmaToDesign(
  document: FigmaDocument,
  taken: (file: string) => boolean,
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

  // Variables: colours, one theme per mode beyond the first.
  const variables = new Map<string, string>();
  const modes = new Map<string, string>();
  for (const node of tree.byId.values()) {
    if (node.type === "VARIABLE_SET") {
      for (const [index, mode] of (
        (node.variableSetModes ?? []) as ReadonlyArray<Record_>
      ).entries()) {
        modes.set(idOf(mode.id), index === 0 ? "" : slug(String(mode.name ?? `mode-${index}`)));
      }
    }
  }
  const themeLines = new Map<string, string[]>();
  const setNames = new Map<string, string>();
  for (const node of tree.byId.values()) {
    if (node.type === "VARIABLE_SET")
      setNames.set(idOf(node.guid), slug(String(node.name ?? "set")));
  }
  const taken_ = new Set<string>();
  for (const node of tree.byId.values()) {
    if (node.type !== "VARIABLE" || node.variableResolvedType !== "COLOR") continue;
    const own = slug(String(node.name ?? "colour").replaceAll("/", "-"));
    // Two collections may each have a Text: the second is named by its collection too.
    const set = setNames.get(idOf((node.variableSetID as Record_ | undefined)?.guid)) ?? "set";
    const name = taken_.has(own) ? `--color-${set}-${own}` : `--color-${own}`;
    taken_.add(own);
    variables.set(idOf(node.guid), name);
    for (const entry of ((node.variableDataValues as Record_ | undefined)?.entries ??
      []) as ReadonlyArray<Record_>) {
      const value = ((entry.variableData as Record_ | undefined)?.value as Record_ | undefined)
        ?.colorValue;
      if (!value) continue;
      const mode = modes.get(idOf(entry.modeID)) ?? "";
      themeLines.set(mode, [...(themeLines.get(mode) ?? []), `  ${name}: ${cssColor(value)};`]);
    }
  }
  const colorOf = (paint: Record_) => {
    const alias = ((paint.colorVar as Record_ | undefined)?.value as Record_ | undefined)?.alias as
      | Record_
      | undefined;
    const variable = alias ? variables.get(idOf(alias.guid)) : undefined;
    const opacity = num(paint.opacity, 1);
    return variable && opacity >= 1 ? `var(${variable})` : cssColor(paint.color, opacity);
  };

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
  const propNames = new Map<string, string>();
  for (const node of tree.byId.values()) {
    for (const definition of (node.componentPropDefs ?? []) as ReadonlyArray<Record_>) {
      if (definition.type === "TEXT")
        propNames.set(idOf(definition.id), slug(String(definition.name ?? "text")));
    }
  }

  /** Drawing a component's own file: its prop-bound words stand as `{prop}`, its instances drawn in. */
  let insidePart = false;

  /** One layer as HTML, `parentLayout` its parent's auto layout (or null for free placement). */
  const layer = (
    node: Record_,
    parentLayout: "HORIZONTAL" | "VERTICAL" | null,
    indent: string,
    root: boolean,
    rootTag = "body",
  ): string => {
    if (node.visible === false) return "";
    const type = String(node.type);
    const size = (node.size ?? {}) as Record_;
    const width = num(size.x);
    const height = num(size.y);
    const transform = (node.transform ?? {}) as Record_;
    const css: Array<readonly [string, string]> = [];
    const name = String(node.name ?? "");

    // Its place: free under a plain frame, in the flow of an auto layout.
    if (!root) {
      if (parentLayout === null || node.stackPositioning === "ABSOLUTE") {
        css.push(
          ["position", "absolute"],
          ["left", px(num(transform.m02))],
          ["top", px(num(transform.m12))],
        );
      }
      if (Math.abs(num(transform.m01)) > 0.001) {
        const degrees = Math.round(
          (Math.atan2(num(transform.m10), num(transform.m00)) * 180) / Math.PI,
        );
        if (degrees !== 0) css.push(["rotate", `${degrees}deg`]);
      }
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
        ? node.textAutoResize !== "NONE" && node.textAutoResize !== "TRUNCATE"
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
      else if (!hugsWidth) css.push(["width", px(width)]);
      if (fillsHeight) {
        if (parentLayout === "VERTICAL") css.push(["flex", "1 1 0%"]);
        else if (!fillsWidth) css.push(["align-self", "stretch"]);
      } else if (!hugsHeight) css.push(["height", px(height)]);
      if (parentLayout !== null && !fillsWidth && !fillsHeight) css.push(["flex-shrink", "0"]);
    }

    // Its look.
    const fills = paintsOf(node.fillPaints);
    const strokes = paintsOf(node.strokePaints);
    const top = fills.at(-1);
    let picture: string | null = null;
    if (type !== "TEXT" && !VECTORS.has(type)) {
      for (const paint of fills) {
        if (paint.type === "SOLID") css.push(["background-color", colorOf(paint)]);
        else if (paint.type === "GRADIENT_LINEAR" || paint.type === "GRADIENT_RADIAL") {
          const stops = ((paint.stops ?? []) as ReadonlyArray<Record_>)
            .map((stop) => `${cssColor(stop.color)} ${Math.round(num(stop.position) * 100)}%`)
            .join(", ");
          const m = (paint.transform ?? {}) as Record_;
          const angle = Math.round((Math.atan2(num(m.m01), num(m.m00, 1)) * 180) / Math.PI + 90);
          css.push([
            "background-image",
            paint.type === "GRADIENT_LINEAR"
              ? `linear-gradient(${angle}deg, ${stops})`
              : `radial-gradient(${stops})`,
          ]);
        } else if (paint.type === "IMAGE") {
          const hash = hashOf((paint.image ?? {}) as Record_);
          const bytes = document.pictures.get(hash);
          if (bytes) {
            pictures.set(hash, bytes);
            picture = `${FIGMA_PICTURE}${hash}`;
          } else picturesMissing++;
          if (!(type === "RECTANGLE" && paint === top && picture)) {
            if (picture) css.push(["background-image", `url(${picture})`]);
            css.push(["background-size", paint.imageScaleMode === "FIT" ? "contain" : "cover"]);
            css.push(["background-position", "center"]);
          }
        }
      }
      const stroke = strokes.at(-1);
      if (stroke && stroke.type === "SOLID" && num(node.strokeWeight) > 0) {
        css.push(["border", `${px(num(node.strokeWeight))} solid ${colorOf(stroke)}`]);
      }
      if (node.rectangleCornerRadiiIndependent === true) {
        css.push(
          ["border-top-left-radius", px(num(node.rectangleTopLeftCornerRadius))],
          ["border-top-right-radius", px(num(node.rectangleTopRightCornerRadius))],
          ["border-bottom-right-radius", px(num(node.rectangleBottomRightCornerRadius))],
          ["border-bottom-left-radius", px(num(node.rectangleBottomLeftCornerRadius))],
        );
      } else if (num(node.cornerRadius) > 0)
        css.push(["border-radius", px(num(node.cornerRadius))]);
      if (
        CONTAINERS.has(type) &&
        type !== "GROUP" &&
        type !== "SECTION" &&
        node.frameMaskDisabled !== true
      ) {
        css.push(["overflow", "hidden"]);
      }
    }
    const shadows: string[] = [];
    for (const effect of (node.effects ?? []) as ReadonlyArray<Record_>) {
      if (effect.visible === false) continue;
      const offset = (effect.offset ?? {}) as Record_;
      if (effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW") {
        shadows.push(
          `${effect.type === "INNER_SHADOW" ? "inset " : ""}${px(num(offset.x))} ${px(num(offset.y))} ${px(num(effect.radius))} ${px(num(effect.spread))} ${cssColor(effect.color)}`,
        );
      } else if (effect.type === "FOREGROUND_BLUR" || effect.type === "LAYER_BLUR") {
        css.push(["filter", `blur(${px(num(effect.radius) / 2)})`]);
      } else if (effect.type === "BACKGROUND_BLUR") {
        css.push(["backdrop-filter", `blur(${px(num(effect.radius) / 2)})`]);
      }
    }
    if (shadows.length > 0) css.push(["box-shadow", shadows.join(", ")]);
    const opacity = num(node.opacity, 1);
    if (opacity < 1) css.push(["opacity", String(Math.round(opacity * 100) / 100)]);

    const named =
      name && !/^(frame|group|rectangle|vector|text|ellipse) \d+$/iu.test(name)
        ? ` data-name="${escapeAttribute(name)}"`
        : "";

    // What it is.
    if (type === "TEXT") {
      const text = String(((node.textData ?? {}) as Record_).characters ?? "");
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
      if (family) {
        css.push(["font-family", /\s/u.test(family) ? `"${family}"` : family]);
        families.set(family, (families.get(family) ?? new Set()).add(weight));
      }
      css.push(["font-size", px(num(node.fontSize, 16))]);
      if (weight !== 400) css.push(["font-weight", String(weight)]);
      if (/italic/iu.test(style)) css.push(["font-style", "italic"]);
      const lineHeight = (node.lineHeight ?? {}) as Record_;
      if (lineHeight.units === "PIXELS") css.push(["line-height", px(num(lineHeight.value))]);
      else if (lineHeight.units === "PERCENT" && num(lineHeight.value) > 0) {
        css.push(["line-height", String(Math.round(num(lineHeight.value)) / 100)]);
      }
      const spacing = (node.letterSpacing ?? {}) as Record_;
      if (num(spacing.value) !== 0) {
        css.push([
          "letter-spacing",
          spacing.units === "PERCENT" ? `${num(spacing.value) / 100}em` : px(num(spacing.value)),
        ]);
      }
      const align = String(node.textAlignHorizontal ?? "LEFT");
      if (align !== "LEFT")
        css.push(["text-align", align === "JUSTIFIED" ? "justify" : align.toLowerCase()]);
      if (node.textCase === "UPPER") css.push(["text-transform", "uppercase"]);
      else if (node.textCase === "LOWER") css.push(["text-transform", "lowercase"]);
      if (node.textDecoration === "UNDERLINE") css.push(["text-decoration-line", "underline"]);
      else if (node.textDecoration === "STRIKETHROUGH")
        css.push(["text-decoration-line", "line-through"]);
      if (top?.type === "SOLID") css.push(["color", colorOf(top)]);
      const prop = ((node.componentPropRefs ?? []) as ReadonlyArray<Record_>).find(
        (ref) => ref.componentPropNodeField === "TEXT_DATA",
      );
      const propName = prop ? propNames.get(idOf(prop.defID)) : undefined;
      const words =
        propName && insidePart ? `{${propName}}` : styledRuns(node, text, family, colorOf);
      return `${indent}<p class="${classesOf(css)}"${named}>${words}</p>`;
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
      const shapes = [
        ...(fill && fill.type === "SOLID"
          ? fillPaths
              .filter((p) => p.d)
              .map((p) => `<path d="${p.d}" fill-rule="${p.rule}" fill="${colorOf(fill)}" />`)
          : []),
        ...(stroke && stroke.type === "SOLID"
          ? strokePaths.filter(Boolean).map((d) => `<path d="${d}" fill="${colorOf(stroke)}" />`)
          : []),
      ];
      if (shapes.length === 0 && type === "ELLIPSE") {
        css.push(["border-radius", "9999px"]);
        if (fill?.type === "SOLID") css.push(["background-color", colorOf(fill)]);
        return `${indent}<div class="${classesOf(css)}"${named}></div>`;
      }
      if (shapes.length === 0) {
        missing++;
        return `${indent}<div class="${classesOf(css)}"${named} data-missing="figma"></div>`;
      }
      return `${indent}<svg class="${classesOf(css)}" viewBox="0 0 ${Math.round(width * 100) / 100} ${Math.round(height * 100) / 100}" overflow="visible"${named}>\n${shapes.map((shape) => `${indent}  ${shape}`).join("\n")}\n${indent}</svg>`;
    }
    if (type === "INSTANCE" && !insidePart) {
      const part = partNames.get(idOf((node.symbolData as Record_ | undefined)?.symbolID));
      if (part) {
        const props = ((node.componentPropAssignments ?? []) as ReadonlyArray<Record_>)
          .map((assignment) => {
            const propName = propNames.get(idOf(assignment.defID));
            const value = (
              (assignment.value as Record_ | undefined)?.textValue as Record_ | undefined
            )?.characters;
            return propName && typeof value === "string"
              ? ` ${propName}="${escapeAttribute(value)}"`
              : "";
          })
          .join("");
        const chosen =
          variantAttributes.get(idOf((node.symbolData as Record_ | undefined)?.symbolID)) ?? "";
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
            ].includes(property),
          ),
        );
        return `${indent}<x-${part}${place ? ` class="${place}"` : ""}${chosen}${props}></x-${part}>`;
      }
    }
    if (type === "RECTANGLE" && picture && fills.at(-1)?.type === "IMAGE") {
      css.push(["object-fit", fills.at(-1)!.imageScaleMode === "FIT" ? "contain" : "cover"]);
      return `${indent}<img src="${picture}" alt="" class="${classesOf(css)}"${named} />`;
    }
    if (!CONTAINERS.has(type) && type !== "RECTANGLE") {
      missing++;
      return `${indent}<div class="${classesOf(css)}"${named} data-missing="figma"></div>`;
    }
    // A frame: auto layout as flex, else its children placed where they stand.
    const layout =
      node.stackMode === "HORIZONTAL" || node.stackMode === "VERTICAL"
        ? (node.stackMode as "HORIZONTAL" | "VERTICAL")
        : null;
    if (layout) {
      css.push(["display", "flex"], ["flex-direction", layout === "HORIZONTAL" ? "row" : "column"]);
      if (node.stackWrap === "WRAP") css.push(["flex-wrap", "wrap"]);
      if (num(node.stackSpacing) > 0) css.push(["gap", px(num(node.stackSpacing))]);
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
    } else if (
      (tree.children.get(idOf(node.guid)) ?? []).length > 0 &&
      !css.some(([p]) => p === "position")
    ) {
      css.push(["position", "relative"]);
    }
    const kids = (tree.children.get(idOf(node.guid)) ?? [])
      .map((child) => layer(child, layout, `${indent}  `, false))
      .filter((html) => html !== "");
    const classes = classesOf(css);
    const tag = root ? rootTag : "div";
    const open = `${indent}<${tag}${classes ? ` class="${classes}"` : ""}${root ? "" : named}>`;
    return kids.length === 0
      ? `${open}</${tag}>`
      : `${open}\n${kids.join("\n")}\n${indent}</${tag}>`;
  };

  // Parts first: instances on the screens name them.
  /** One component's own file: its root takes the instance's place, sized as the component. */
  const drawPart = (node: Record_) => {
    insidePart = true;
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
          .trim()}"`,
    );
    insidePart = false;
    return body;
  };
  const textProps = (node: Record_) =>
    ((node.componentPropDefs ?? []) as ReadonlyArray<Record_>)
      .filter((definition) => definition.type === "TEXT")
      .map((definition) => {
        const initial = (
          (definition.initialValue as Record_ | undefined)?.textValue as Record_ | undefined
        )?.characters;
        return ` ${propNames.get(idOf(definition.id))}="${escapeAttribute(typeof initial === "string" ? initial : "")}"`;
      })
      .join("");
  const written = new Set<string>();
  // A set of variants that differ only in their looks is one component with a choice per property.
  for (const set of tree.byId.values()) {
    if (!isComponentSet(set)) continue;
    const variants = (tree.children.get(idOf(set.guid)) ?? []).filter(
      (child) => child.type === "SYMBOL",
    );
    const merged = mergeVariants(
      variants.map((variant) => ({ name: String(variant.name ?? ""), html: drawPart(variant) })),
    );
    if (merged === null) continue;
    const name = uniquePart(slug(String(set.name ?? "part")));
    for (const [index, variant] of variants.entries()) {
      partNames.set(idOf(variant.guid), name);
      variantAttributes.set(idOf(variant.guid), merged.attributes[index]!);
      written.add(idOf(variant.guid));
    }
    files.push({
      file: `parts/${name}.html`,
      text: `<template${merged.props}${textProps(variants[0]!)}>\n${merged.html}\n</template>\n`,
    });
  }
  for (const [id, name] of partNames) {
    if (written.has(id)) continue;
    const node = tree.byId.get(id)!;
    files.push({
      file: `parts/${name}.html`,
      text: `<template${textProps(node)}>\n${drawPart(node)}\n</template>\n`,
    });
  }

  // Screens: every frame standing on a page, or in a section on one.
  const screens: Record_[] = [];
  /** A screen's ground when it paints none: the section it stands in shows through, as in Figma. */
  const grounds = new Map<Record_, Record_>();
  const looseLayers: Record_[] = [];
  for (const page of tree.byId.values()) {
    if (page.type !== "CANVAS" || page.internalOnly === true) continue;
    const walk = (parent: Record_, section: Record_ | null) => {
      for (const child of tree.children.get(idOf(parent.guid)) ?? []) {
        if (child.visible === false) continue;
        if (child.type === "SECTION") walk(child, paintsOf(child.fillPaints).at(-1) ?? section);
        else if (child.type === "FRAME" && !isComponentSet(child)) {
          screens.push(child);
          if (section && paintsOf(child.fillPaints).length === 0) grounds.set(child, section);
        }
        // A layer has a size; variables, styles and the like stand on a page with none.
        else if (
          child.type !== "SYMBOL" &&
          child.type !== "COMPONENT_SET" &&
          child.size !== undefined
        ) {
          looseLayers.push(child);
        }
      }
    };
    walk(page, null);
  }
  const loose =
    looseLayers.length === 0
      ? null
      : looseLayers
          .map((node) => layer(node, "VERTICAL", "", false))
          .filter(Boolean)
          .join("\n");
  for (const screen of screens) {
    const title = String(screen.name ?? "Screen");
    const size = (screen.size ?? {}) as Record_;
    const fixedHeight = screen.stackMode !== "VERTICAL" || screen.stackPrimarySizing === "FIXED";
    const ground = grounds.get(screen);
    const body = layer(ground ? { ...screen, fillPaints: [ground] } : screen, null, "", true);
    files.push({
      file: free(slug(title)),
      text: `<!doctype html>\n<title>${escapeText(title)}</title>\n<meta name="viewport" content="width=${Math.round(num(size.x, 1440))}${fixedHeight ? `, height=${Math.round(num(size.y, 900))}` : ""}" />\n${body}\n`,
    });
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
  if (themeLines.size > 0 || imports.length > 0) {
    const base = themeLines.get("") ?? [];
    const themes = [...themeLines].filter(([mode]) => mode !== "");
    files.push({
      file: "theme.css",
      text:
        [
          ...imports,
          ...(base.length > 0 ? [`@theme {\n${base.join("\n")}\n}`] : []),
          ...themes.map(([mode, lines]) => `[data-theme="${mode}"] {\n${lines.join("\n")}\n}`),
        ].join("\n\n") + "\n",
    });
  }
  return { files, pictures, missing, picturesMissing, loose };
}
