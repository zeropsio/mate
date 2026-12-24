/**
 * A page of the web (or HTML pasted from one) as a screen's own HTML: the snapshot a browser took
 * of it (`snapshotScript.ts`: each element with the properties its page sets, at the values the
 * browser computed) written in the file's Tailwind words, real words and real flex, the wrappers
 * that draw nothing left out, no script, no handler, no class of the page's own. Pictures become
 * `page-picture:<n>` until the design holds them.
 */
import { BROUGHT_ATTRIBUTE } from "../compose.ts";
import { broughtClassesFor } from "./brought.ts";
import { KEPT } from "./snapshotScript.ts";

/** One element of the snapshot, or a run of words. */
export type SnapshotNode =
  | { readonly text: string }
  | {
      readonly tag: string;
      /** Longhand CSS properties the page sets on it, at their computed values. */
      readonly styles: Readonly<Record<string, string>>;
      /** The few attributes that carry meaning: an address, a picture's, its words for a reader. */
      readonly attributes: Readonly<Record<string, string>>;
      readonly children: ReadonlyArray<SnapshotNode>;
      /** An inline drawing's own markup, kept whole. */
      readonly svg?: string;
    };

type ElementNode = Exclude<SnapshotNode, { readonly text: string }>;

/** What a picture's address is in the file until the design holds it. */
export const PAGE_PICTURE = "page-picture:";

export interface SnapshotHtml {
  readonly html: string;
  /** Each picture's address on the page, in the order `page-picture:<n>` names them. */
  readonly pictures: ReadonlyArray<string>;
}

const INLINE = new Set([
  "a",
  "sup",
  "sub",
  "span",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "small",
  "code",
  "br",
  "label",
]);
const VOID = new Set(["img", "br", "hr", "input"]);
/** Elements that hold only words and the like: a block written in one ends it in a browser's reading. */
const PHRASING = new Set([
  ...INLINE,
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "button",
  "figcaption",
]);
/** Tags a browser draws inline by themselves; any other known one is a block, an unknown one inline. */
const INLINE_BY_ITSELF =
  /^(span|a|abbr|b|bdi|bdo|cite|code|data|del|dfn|em|font|i|ins|kbd|mark|picture|q|s|samp|small|strong|sub|sup|time|u|var)$/u;

/** Properties that never make a design: motion, the pointer's own, the browser's plumbing. */
const DROPPED =
  /^(transition|animation|will-change|pointer-events|user-select|cursor|caret|scroll|overscroll|touch-action|-webkit-(?!font-smoothing)|text-rendering|font-feature-settings|font-variation-settings|font-kerning|font-optical-sizing|tab-size|box-sizing|content-visibility|contain|text-size-adjust|appearance|accent-color|text-decoration-color|text-decoration-thickness|text-underline-offset|text-decoration-style|list-style-image|inset-block|inset-inline|margin-block|margin-inline|padding-block|padding-inline|border-block|border-inline|block-size|inline-size|min-block|min-inline|max-block|max-inline)/u;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

/** Four sides that agree, or a box's four values, as one shorthand. */
function compact(styles: Readonly<Record<string, string>>, root = false): Array<[string, string]> {
  const out = new Map(Object.entries(styles));
  if (out.get("vertical-align") === "baseline") out.delete("vertical-align");
  // A side that draws no edge says no style or colour, so the sides that draw keep theirs (a
  // hairline under a bar in its own colour) and the rest do not stand between them.
  for (const side of ["top", "right", "bottom", "left"]) {
    const width = out.get(`border-${side}-width`);
    if (width !== undefined && width !== "0px") continue;
    out.delete(`border-${side}-style`);
    out.delete(`border-${side}-color`);
  }
  // A side the page leaves at nothing is nothing: two set sides still read as one shorthand.
  for (const box of ["padding", "margin"]) {
    const names = ["top", "right", "bottom", "left"].map((side) => `${box}-${side}`);
    if (names.some((name) => out.has(name)))
      for (const name of names) if (!out.has(name)) out.set(name, "0px");
  }
  const four = (shorthand: string, names: ReadonlyArray<string>) => {
    const values = names.map((name) => out.get(name));
    if (values.some((value) => value === undefined)) return;
    for (const name of names) out.delete(name);
    const [top, right, bottom, left] = values as [string, string, string, string];
    out.set(
      shorthand,
      top === right && right === bottom && bottom === left
        ? top
        : top === bottom && left === right
          ? `${top} ${right}`
          : `${top} ${right} ${bottom} ${left}`,
    );
  };
  four("padding", ["padding-top", "padding-right", "padding-bottom", "padding-left"]);
  four("margin", ["margin-top", "margin-right", "margin-bottom", "margin-left"]);
  four("border-width", [
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
  ]);
  four("border-style", [
    "border-top-style",
    "border-right-style",
    "border-bottom-style",
    "border-left-style",
  ]);
  four("border-color", [
    "border-top-color",
    "border-right-color",
    "border-bottom-color",
    "border-left-color",
  ]);
  four("border-radius", [
    "border-top-left-radius",
    "border-top-right-radius",
    "border-bottom-right-radius",
    "border-bottom-left-radius",
  ]);
  // A border's style or colour alone is no border: only one with a width draws.
  if (out.get("border-width") === undefined || out.get("border-width") === "0px") {
    out.delete("border-width");
    out.delete("border-style");
    out.delete("border-color");
  }
  // An edge drawn by a picture (a gradient's fade) is its own; its settings without one say nothing.
  if (!out.has("border-image-source") || out.get("border-image-source") === "none") {
    for (const name of [
      "border-image-source",
      "border-image-slice",
      "border-image-width",
      "border-image-outset",
      "border-image-repeat",
    ])
      out.delete(name);
  }
  // An outline the page draws at rest is part of its look; one it does not draw says nothing.
  if (!out.has("outline-style") || out.get("outline-style") === "none") {
    for (const name of ["outline-width", "outline-style", "outline-color", "outline-offset"])
      out.delete(name);
  }
  if (out.get("overflow-x") !== undefined && out.get("overflow-x") === out.get("overflow-y")) {
    out.set("overflow", out.get("overflow-x")!);
    out.delete("overflow-x");
    out.delete("overflow-y");
  }
  // A ground's picture settings without a picture, or a transform that moves nothing, say nothing.
  if (!out.has("background-image") || out.get("background-image") === "none") {
    for (const name of ["background-size", "background-position", "background-repeat"])
      out.delete(name);
  }
  // A mask's settings say something only where a layer is not at its start, or with no mask.
  const maskStarts: Record<string, string> = {
    "mask-size": "auto",
    "mask-repeat": "repeat",
    "mask-position": "0% 0%",
    "mask-composite": "add",
    "mask-clip": "border-box",
    "mask-origin": "border-box",
    "mask-mode": "match-source",
  };
  const masked = out.has("mask-image") && out.get("mask-image") !== "none";
  for (const [name, start] of Object.entries(maskStarts)) {
    const value = out.get(name);
    if (value !== undefined && (!masked || layersOf(value).every((layer) => layer === start)))
      out.delete(name);
  }
  if (out.get("transform") === "matrix(1, 0, 0, 1, 0, 0)") out.delete("transform");
  // A shadow's layers that draw nothing (no colour, or no offset, blur nor spread): a kit's
  // rings at rest are four such layers around the one that shows.
  const shadow = out.get("box-shadow");
  if (shadow !== undefined && shadow !== "none") {
    const drawn = layersOf(shadow).filter(
      (layer) =>
        !/^(rgba\([^)]*,\s*0\)|transparent|\w+\([^)]*\/\s*0\))/u.test(layer) &&
        !/(^|\s)0px 0px 0px 0px( inset)?$/u.test(layer),
    );
    if (drawn.length === 0) out.delete("box-shadow");
    else out.set("box-shadow", drawn.join(", "));
  }
  // A grid's unnamed lines (`subgrid [] []`, as a browser reads it back) name nothing.
  for (const name of ["grid-template-rows", "grid-template-columns"]) {
    const value = out.get(name);
    if (value?.includes("[]")) out.set(name, value.replace(/\s*\[\]/gu, "").trim());
  }
  if (out.get("row-gap") !== undefined && out.get("row-gap") === out.get("column-gap")) {
    out.set("gap", out.get("row-gap")!);
    out.delete("row-gap");
    out.delete("column-gap");
  }
  // At the root, a value that is CSS's own start says nothing: nothing above it is the page's.
  if (root) {
    const initial: Readonly<Record<string, string>> = {
      "text-align": "start",
      direction: "ltr",
      hyphens: "manual",
      "caption-side": "top",
      "list-style-type": "disc",
      "list-style-position": "outside",
      "text-indent": "0px",
      "text-transform": "none",
      "white-space": "normal",
      "word-spacing": "0px",
      "font-style": "normal",
      "text-shadow": "none",
      "text-wrap-style": "auto",
      "border-collapse": "separate",
      "border-spacing": "0px",
      "-webkit-font-smoothing": "auto",
      visibility: "visible",
    };
    for (const [name, value] of Object.entries(initial))
      if (out.get(name) === value) out.delete(name);
  }
  // On a placed element a side at nothing is its place: `top: 0` holds a bar to the top.
  const placed = /^(absolute|fixed|sticky)$/u.test(out.get("position") ?? "");
  return [...out].filter(([name, value]) =>
    !DROPPED.test(name) && value !== "" && !/^(normal|auto|none|0px)$/u.test(value)
      ? true
      : keepsPlain(name, value) ||
        (placed && value === "0px" && /^(top|right|bottom|left)$/u.test(name)) ||
        // The screen's root says its words' plain spacing, which the screen's base would not.
        (root && value === "normal" && /^(line-height|letter-spacing)$/u.test(name)),
  );
}

/** A value's comma-separated layers, commas inside a colour's brackets kept. */
function layersOf(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < value.length; at++) {
    const char = value[at];
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (char === "," && depth === 0) {
      layers.push(value.slice(start, at).trim());
      start = at + 1;
    }
  }
  layers.push(value.slice(start).trim());
  return layers.filter(Boolean);
}

/** A plain value that still says something: `display: none` is no element, `0px` a margin set back. */
const keepsPlain = (name: string, value: string) =>
  (name === "display" && value === "none") ||
  (name === "flex-shrink" && value === "0") ||
  // A table's cells set together, against the browser's own two pixels apart.
  (name === "border-spacing" && value === "0px") ||
  (/^margin-(left|right)$/u.test(name) && value === "auto");

const isText = (node: SnapshotNode): node is { readonly text: string } => "text" in node;

/** Whether an element draws anything of its own: a ground, an edge, a shadow, a room around it. */
const draws = (styles: ReadonlyArray<[string, string]>) =>
  styles.some(([name]) =>
    /^(background|border|box-shadow|padding|margin|width|height|min-|max-|position|display|flex|grid|gap|opacity|transform|overflow|color|font|text|line-height|letter-spacing|align|justify)/u.test(
      name,
    ),
  );

/** Whether an element with nothing inside still shows: a ground, an edge, a shadow, a size. */
const drawsEmpty = (styles: ReadonlyArray<[string, string]>) =>
  styles.some(
    ([name, value]) =>
      /^(background|border-width|box-shadow|width|height|min-|padding|margin|flex-grow|flex-basis|aspect-ratio)/u.test(
        name,
      ) && !/^(rgba\(0, 0, 0, 0\)|transparent)$/u.test(value),
  );

/**
 * An inline drawing whose ids are its own: two drawings of a page that both name `clip0` would
 * otherwise clip each other. The same drawing again keeps the same ids, and draws the same.
 */
function ownIds(markup: string, index: number): string {
  let out = markup;
  for (const [, id] of markup.matchAll(/\sid="([^"]+)"/gu)) {
    const escaped = id!.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const named = new RegExp(`url\\((["']?)#${escaped}\\1\\)|href="#${escaped}"`, "u");
    // An id nothing in the drawing names is the page's business: it goes.
    if (!named.test(markup)) {
      out = out.replace(` id="${id}"`, "");
      continue;
    }
    const to = `${id}-${index}`;
    out = out
      .replaceAll(`id="${id}"`, `id="${to}"`)
      .replace(new RegExp(`url\\((["']?)#${escaped}\\1\\)`, "gu"), `url(#${to})`)
      .replace(new RegExp(`href="#${escaped}"`, "gu"), `href="#${to}"`);
  }
  return out;
}

/**
 * A property as the screen's classes. A size of words is said as its length: Tailwind's named
 * sizes (`text-base`) bring a line height of their own, which the page did not give.
 */
const classesFor = (name: string, value: string) =>
  name === "font-size" && /^[\d.]+px$/u.test(value)
    ? [`text-[${value}]`]
    : broughtClassesFor(name, value);

/** Whether an element stands among words: as its page drew it, else as its tag does by itself. */
const standsInline = (node: ElementNode) => {
  const display = node.styles.display;
  if (display !== undefined) return display.startsWith("inline");
  return INLINE.has(node.tag) || INLINE_BY_ITSELF.test(node.tag) || node.tag.includes("-");
};

/** One step in, to twelve steps at most: a deep page stays readable without its weight in spaces. */
const deeper = (indent: string) => (indent.length >= 24 ? indent : `${indent}  `);

/** A colour or a face as the page computed it, said as the design's variable it came from. */
const SAID_BY_VARIABLE = /(?:^|-)color$|^fill$|^stroke$|^font-family$/u;

/**
 * The snapshot as the screen's HTML. `variables`: each value a variable of the page gave, as the
 * page computed it (`rgb(20, 33, 61)`), by the design's variable now holding it (`--color-ink`):
 * what used the variable uses it (`text-ink`).
 */
export function snapshotToHtml(
  root: SnapshotNode,
  variables: ReadonlyMap<string, string> = new Map(),
): SnapshotHtml {
  const pictures: string[] = [];
  const drawings = new Map<string, { readonly id: string; readonly markup: string }>();
  const picture = (url: string) => {
    let index = pictures.indexOf(url);
    if (index === -1) index = pictures.push(url) - 1;
    return `${PAGE_PICTURE}${index}`;
  };

  /** Takes a wrapper that draws nothing and holds one element down to that element. */
  const unwrap = (node: ElementNode): ElementNode => {
    let current = node;
    for (;;) {
      const kids = current.children.filter((child) => !(isText(child) && child.text.trim() === ""));
      const only = kids.length === 1 ? kids[0]! : null;
      if (
        current.tag !== "div" ||
        only === null ||
        isText(only) ||
        draws(compact(current.styles)) ||
        Object.keys(current.attributes).length > 0
      ) {
        return current;
      }
      current = only;
    }
  };

  const write = (node: SnapshotNode, indent: string, inWords: boolean, spaced = false): string => {
    if (isText(node)) return escapeText(spaced ? node.text : node.text.replace(/\s+/gu, " "));
    const element = unwrap(node);
    const styles = compact(element.styles, node === root).map(([name, value]): [string, string] => {
      const variable = SAID_BY_VARIABLE.test(name) ? variables.get(value) : undefined;
      return [name, variable === undefined ? value : `var(${variable})`];
    });
    if (element.svg) {
      // Its place among the page's boxes; its size is its own attributes'.
      const placed = styles
        .filter(
          ([name]) => !/^(width|height|color|font|line-height|letter-spacing|text)/u.test(name),
        )
        .flatMap(([name, value]) => classesFor(name, value))
        .join(" ");
      const classed = (markup: string) =>
        placed ? markup.replace(/^<svg/u, `<svg class="${escapeAttribute(placed)}"`) : markup;
      // The same drawing again is drawn from the first: a page's icon in a list is there once.
      const first = drawings.get(element.svg);
      if (first !== undefined) {
        const size = ["width", "height"]
          .map((name) => new RegExp(`^<svg[^>]*?\\s${name}="([^"]*)"`, "u").exec(first.markup))
          .map((found, index) =>
            found ? ` ${index === 0 ? "width" : "height"}="${found[1]}"` : "",
          )
          .join("");
        return `${indent}${classed(`<svg xmlns="http://www.w3.org/2000/svg"${size}><use href="#${first.id}"/></svg>`)}`;
      }
      let markup = ownIds(element.svg, drawings.size + 1);
      const own = /^<svg[^>]*?\sid="([^"]+)"/u.exec(markup)?.[1];
      const id = own ?? `drawing-${drawings.size + 1}`;
      if (own === undefined) markup = markup.replace(/^<svg/u, `<svg id="${id}"`);
      drawings.set(element.svg, { id, markup });
      return `${indent}${classed(markup)}`;
    }
    if (styles.some(([name, value]) => name === "display" && value === "none")) return "";
    const tag = KEPT.has(element.tag) ? element.tag : inWords ? "span" : "div";
    // Written as another tag, it keeps the way it stood: a page's own element is inline.
    if (tag !== element.tag && !styles.some(([name]) => name === "display")) {
      const inline = element.tag.includes("-") || INLINE_BY_ITSELF.test(element.tag);
      if (tag === "span" && !inline) styles.push(["display", "block"]);
      if (tag === "div" && inline) styles.push(["display", "inline"]);
    }
    const css: Array<[string, string]> = [];
    for (const [name, value] of styles) {
      const urls = /url\(\s*(['"]?)([^'")]+)\1\s*\)/u.exec(value);
      if ((name === "background-image" || name === "mask-image") && urls)
        css.push([name, `url(${picture(urls[2]!)})`]);
      else css.push([name, value]);
    }
    // A side at nothing is what a screen gives every element already.
    const classes = css
      .flatMap(([name, value]) => classesFor(name, value))
      .filter((utility) => !/^[mp][xytrbl]?-0$/u.test(utility))
      .join(" ");
    const attributes: string[] = [];
    if (classes) attributes.push(`class="${escapeAttribute(classes)}"`);
    const { src, alt, href, placeholder, type } = element.attributes;
    if (tag === "img" && src)
      attributes.push(`src="${picture(src)}"`, `alt="${escapeAttribute(alt ?? "")}"`);
    if (tag === "a" && href) attributes.push(`href="${escapeAttribute(href)}"`);
    if ((tag === "input" || tag === "textarea") && placeholder) {
      attributes.push(`placeholder="${escapeAttribute(placeholder)}"`);
    }
    if (tag === "input" && type) attributes.push(`type="${escapeAttribute(type)}"`);
    // A field's group, its answer, and whether it is chosen: a choice of two stays one.
    const { name, value, checked, selected } = element.attributes;
    if (["input", "select", "textarea"].includes(tag) && name)
      attributes.push(`name="${escapeAttribute(name)}"`);
    if ((tag === "input" || tag === "option") && value !== undefined)
      attributes.push(`value="${escapeAttribute(value)}"`);
    if (tag === "input" && checked !== undefined) attributes.push("checked");
    if (tag === "option" && selected !== undefined) attributes.push("selected");
    for (const name of ["colspan", "rowspan"] as const) {
      const span = element.attributes[name];
      if ((tag === "td" || tag === "th") && span && /^\d{1,3}$/u.test(span))
        attributes.push(`${name}="${span}"`);
    }
    // The root keeps its own look in any design: the design's element rules stay out of it.
    if (node === root) attributes.push(BROUGHT_ATTRIBUTE);
    const open = `<${tag}${attributes.length > 0 ? ` ${attributes.join(" ")}` : ""}`;
    if (VOID.has(tag)) return `${indent}${open} />`;
    // Code keeps its spaces and lines: written as it stands, nothing put between its parts.
    const ownSpace = element.styles["white-space"];
    const keepsSpace =
      ownSpace !== undefined
        ? /^(pre|break-spaces)/u.test(ownSpace)
        : spaced || tag === "pre" || tag === "textarea";
    if (keepsSpace) {
      const inner = element.children
        .map((child) =>
          isText(child) ? escapeText(child.text) : write(child, "", true, true).trimStart(),
        )
        .join("");
      return `${indent}${open}>${inner}</${tag}>`;
    }
    const kids = element.children.filter((child) => !(isText(child) && child.text.trim() === ""));
    if (kids.length === 0) {
      return drawsEmpty(styles) || !["div", "span"].includes(tag)
        ? `${indent}${open}></${tag}>`
        : "";
    }
    // Words and inline elements stay on one line; blocks stand one a line.
    const wordy = kids.every((child) => isText(child) || standsInline(child));
    if (wordy) {
      const words = element.children
        .map((child) =>
          isText(child) ? escapeText(child.text.replace(/\s+/gu, " ")) : write(child, "", true),
        )
        .join("");
      // An inline element's own edge space parts it from the words beside it (" (site)").
      const inner = standsInline(element) ? words : words.trim();
      return `${indent}${open}>${inner}</${tag}>`;
    }
    const inner = kids
      .map((child) =>
        isText(child)
          ? `${deeper(indent)}${escapeText(child.text.trim())}`
          : write(child, deeper(indent), PHRASING.has(tag)),
      )
      .filter(Boolean);
    if (inner.length === 0) {
      return drawsEmpty(styles) || !["div", "span"].includes(tag)
        ? `${indent}${open}></${tag}>`
        : "";
    }
    return `${indent}${open}>\n${inner.join("\n")}\n${indent}</${tag}>`;
  };

  return { html: write(root, "", false), pictures };
}

/** The page's own fonts, as its snapshot found them. */
export interface SnapshotFonts {
  /** Each face it loaded: its rule, its files' addresses in the order the rule names them. */
  readonly faces: ReadonlyArray<{
    readonly family: string;
    readonly css: string;
    readonly urls: ReadonlyArray<string>;
  }>;
  /** The Google Fonts sheets it names. */
  readonly imports: ReadonlyArray<string>;
  /** Families it showed whose faces could not be read. */
  readonly missing: ReadonlyArray<string>;
  /** Another site's stylesheets the page could not read, which may name those faces. */
  readonly sheets: ReadonlyArray<string>;
}

/**
 * The faces a stylesheet's text names for the families asked (`sheet` its address, which its
 * files are relative to): each with its first file only, the one a browser takes.
 */
export function facesInSheet(
  css: string,
  sheet: string,
  families: ReadonlySet<string>,
): SnapshotFonts["faces"] {
  const faces: Array<SnapshotFonts["faces"][number]> = [];
  for (const [block] of css.matchAll(/@font-face\s*\{[^{}<]*\}/gu)) {
    const family = /font-family\s*:\s*(["']?)([^;"'}]+)\1/u.exec(block)?.[2]?.trim();
    if (!family || !families.has(family)) continue;
    const first = /url\(\s*(["']?)([^"')]+)\1\s*\)(\s*format\(\s*["']?[\w-]+["']?\s*\))?/u.exec(
      block,
    );
    if (!first) continue;
    let address: string;
    try {
      address = new URL(first[2]!, sheet).href;
    } catch {
      continue;
    }
    if (!/^https?:\/\/[^"'()\s]+$/iu.test(address)) continue;
    const css = block.replace(
      /src\s*:[^;}]*/u,
      `src: url("${address}")${first[3] ? ` ${first[3].trim()}` : ""}`,
    );
    if (faces.filter((face) => face.family === family).length < 8)
      faces.push({ family, css, urls: [address] });
  }
  return faces;
}

/** A family as a person reads it: a site build's `__Geologica_6a1b2c` is Geologica. */
export const familyWords = (family: string): string =>
  family
    .replace(/^_+/u, "")
    .replace(/_(?:Fallback_)?[0-9a-f]{4,}$/iu, "")
    .replaceAll("_", " ")
    .trim();

/**
 * The screen's style for the page's fonts: the sheets that name them, and each face with its
 * files where the design now holds them (`fileOf`). A face whose file could not come is left out,
 * and its family is among those `left`: its words show in the next face the page names.
 */
export function fontsStyle(
  fonts: SnapshotFonts,
  fileOf: (url: string) => string | null,
): { readonly css: string; readonly left: ReadonlyArray<string> } {
  const lines = fonts.imports.map((url) => `@import url("${url}");`);
  const written = new Set<string>();
  const failed = new Set(fonts.missing);
  for (const face of fonts.faces) {
    const files = face.urls.map(fileOf);
    if (files.some((file) => file === null)) {
      failed.add(face.family);
      continue;
    }
    let index = 0;
    lines.push(face.css.replace(/url\("[^"]*"\)/gu, () => `url("${files[index++]}")`));
    written.add(face.family);
  }
  const left = new Set(
    [...failed]
      .filter((family) => !written.has(family) && !/fallback/iu.test(family))
      .map(familyWords)
      .filter(Boolean),
  );
  return { css: lines.join("\n"), left: [...left] };
}
