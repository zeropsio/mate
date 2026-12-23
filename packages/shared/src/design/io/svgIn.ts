/**
 * A drawing brought in as SVG (pasted from Figma, Illustrator or a file, or dropped as one) becomes
 * an `<svg>` element in a screen's own HTML: its paths, groups and words stay elements a person
 * selects and edits. What could act or reach out (scripts, handlers, outside links, embedded HTML)
 * is left out; ids are made unique to the screen, and a `<style>`'s plain rules move onto the
 * elements they name, since a style inside an inline drawing would reach the whole page.
 */
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

type Element = DefaultTreeAdapterTypes.Element;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

export interface SvgIn {
  /** The `<svg>` element as it goes into a screen. */
  readonly markup: string;
  readonly width: number;
  readonly height: number;
  /** Its layer's name, the option's or its own title; null when it has neither. */
  readonly name: string | null;
}

export interface SvgInOptions {
  /** Put before every id the drawing has, so two drawings on one screen never share one. */
  readonly idPrefix: string;
  /** The layer's name: the dropped file's, when the drawing names none of its own. */
  readonly name?: string | null;
  /** The widest it may stand: a larger drawing is scaled down to it, its proportions kept. */
  readonly maxWidth?: number;
}

/** Elements that act, reach out or only describe: never brought in. */
const DROPPED_ELEMENTS = new Set([
  "script",
  "foreignobject",
  "metadata",
  "desc",
  "iframe",
  "audio",
  "video",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
  "handler",
  "listener",
]);

/** Attributes of an `<svg>` an inline drawing needs no more. */
const ROOT_DROPPED = new Set(["xmlns", "version", "xml:space", "enable-background", "x", "y"]);

/** Whether a text is an SVG drawing: its root, after a prolog, doctype or comments, is `<svg>`. */
export const isSvgText = (text: string): boolean =>
  /^\uFEFF?(?:\s|<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg[^>[]*(?:\[[\s\S]*?\])?\s*>)*<svg[\s>]/iu.test(
    text,
  );

/** The drawing as a screen's element; null when the text holds no `<svg>`. */
export const svgIn = (text: string, options: SvgInOptions): SvgIn | null => {
  const body = text
    .replace(/^\uFEFF/u, "")
    .replace(/<\?xml[^>]*>/giu, "")
    .replace(/<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>/giu, "");
  const fragment = parseFragment(body);
  const root = findSvg(fragment);
  if (!root) return null;

  const rules = readRules(root);
  const ruleClasses = new Set(rules.flatMap((rule) => rule.classes));
  const title = clean(root, rules, ruleClasses);
  const ids = new Map<string, string>();
  collectIds(root, options.idPrefix, ids);
  renameIds(root, ids);

  const size = sizeOf(root);
  const scale =
    options.maxWidth !== undefined && size.width > options.maxWidth
      ? options.maxWidth / size.width
      : 1;
  const width = round(size.width * scale);
  const height = round(size.height * scale);
  for (const name of ROOT_DROPPED) removeAttribute(root, name);
  if (!getAttribute(root, "viewBox") && size.fromAttributes) {
    setAttribute(root, "viewBox", `0 0 ${round(size.width)} ${round(size.height)}`);
  }
  setAttribute(root, "width", String(width));
  setAttribute(root, "height", String(height));
  const name = options.name?.trim() || title;
  if (name) setAttribute(root, "data-name", name);

  return { markup: write(root, ""), width, height, name: name || null };
};

// ── Reading ────────────────────────────────────────────────────────────────────────────────────

const isElement = (node: ChildNode | ParentNode): node is Element => "tagName" in node;

function findSvg(parent: ParentNode): Element | null {
  for (const child of parent.childNodes) {
    if (!isElement(child)) continue;
    if (child.tagName === "svg") return child;
    const inner = findSvg(child);
    if (inner) return inner;
  }
  return null;
}

const getAttribute = (element: Element, name: string): string | undefined =>
  element.attrs.find((attribute) => qualified(attribute) === name)?.value;

const qualified = (attribute: { name: string; prefix?: string }) =>
  attribute.prefix ? `${attribute.prefix}:${attribute.name}` : attribute.name;

function setAttribute(element: Element, name: string, value: string) {
  const known = element.attrs.find((attribute) => qualified(attribute) === name);
  if (known) known.value = value;
  else element.attrs.push({ name, value });
}

function removeAttribute(element: Element, name: string) {
  element.attrs = element.attrs.filter((attribute) => qualified(attribute) !== name);
}

/** A length as pixels: `24`, `24px`, `18pt`, `10mm`; null for a share (`100%`) or nothing. */
function lengthOf(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = /^\s*([\d.]+)\s*(px|pt|pc|mm|cm|in)?\s*$/iu.exec(value);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number) || number <= 0) return null;
  const unit = (match[2] ?? "px").toLowerCase();
  const perUnit: Record<string, number> = {
    px: 1,
    pt: 4 / 3,
    pc: 16,
    mm: 96 / 25.4,
    cm: 96 / 2.54,
    in: 96,
  };
  return number * (perUnit[unit] ?? 1);
}

/** Its size: as its attributes say, else as its viewBox, else a plain icon's. */
function sizeOf(root: Element): { width: number; height: number; fromAttributes: boolean } {
  const box = (getAttribute(root, "viewBox") ?? "")
    .trim()
    .split(/[\s,]+/u)
    .map(Number);
  const viewBox =
    box.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0
      ? { width: box[2]!, height: box[3]! }
      : null;
  const width = lengthOf(getAttribute(root, "width"));
  const height = lengthOf(getAttribute(root, "height"));
  if (width !== null && height !== null) return { width, height, fromAttributes: true };
  if (viewBox && width !== null) {
    return { width, height: (width * viewBox.height) / viewBox.width, fromAttributes: false };
  }
  if (viewBox && height !== null) {
    return { width: (height * viewBox.width) / viewBox.height, height, fromAttributes: false };
  }
  if (viewBox) return { ...viewBox, fromAttributes: false };
  return { width: 24, height: 24, fromAttributes: false };
}

const round = (value: number) => Math.round(value * 100) / 100;

// ── A style's rules ────────────────────────────────────────────────────────────────────────────

interface Rule {
  /** Every element the rule's selector names, matched by `matches`. */
  readonly selectors: ReadonlyArray<SimpleSelector>;
  readonly declarations: ReadonlyArray<readonly [string, string]>;
  /** Class names the rule's selectors use: once moved, the elements keep none of them. */
  readonly classes: ReadonlyArray<string>;
}

interface SimpleSelector {
  readonly tag: string | null;
  readonly id: string | null;
  readonly classes: ReadonlyArray<string>;
}

/**
 * The plain rules of the drawing's `<style>`s: selectors of a tag, an id and classes (`.cls-1`,
 * `path.a`, `#logo`), as Illustrator and Figma write them. Anything else is not carried.
 */
function readRules(root: Element): Rule[] {
  const css: string[] = [];
  const walk = (parent: ParentNode) => {
    for (const child of parent.childNodes) {
      if (!isElement(child)) continue;
      if (child.tagName === "style") {
        css.push(
          child.childNodes
            .map((node) => ("value" in node && typeof node.value === "string" ? node.value : ""))
            .join(""),
        );
      } else walk(child);
    }
  };
  walk(root);
  const rules: Rule[] = [];
  const text = css
    .join("\n")
    .replace(/<!\[CDATA\[|\]\]>/gu, "")
    .replace(/\/\*[\s\S]*?\*\//gu, "");
  for (const match of text.matchAll(/([^{}@]+)\{([^{}]*)\}/gu)) {
    const selectors = match[1]!.split(",").map((part) => readSelector(part.trim()));
    if (selectors.some((selector) => selector === null)) continue;
    const declarations = declarationsOf(match[2]!);
    const plain = selectors as SimpleSelector[];
    rules.push({
      selectors: plain,
      declarations,
      classes: plain.flatMap((selector) => selector.classes),
    });
  }
  return rules;
}

function readSelector(text: string): SimpleSelector | null {
  const match = /^([a-zA-Z][\w-]*)?((?:[.#][\w-]+)*)$/u.exec(text);
  if (!match || text === "") return null;
  const parts = match[2]!.match(/[.#][\w-]+/gu) ?? [];
  const ids = parts.filter((part) => part.startsWith("#")).map((part) => part.slice(1));
  if (ids.length > 1) return null;
  return {
    tag: match[1]?.toLowerCase() ?? null,
    id: ids[0] ?? null,
    classes: parts.filter((part) => part.startsWith(".")).map((part) => part.slice(1)),
  };
}

function declarationsOf(text: string): Array<readonly [string, string]> {
  const out: Array<readonly [string, string]> = [];
  for (const piece of text.split(";")) {
    const colon = piece.indexOf(":");
    if (colon <= 0) continue;
    const name = piece.slice(0, colon).trim().toLowerCase();
    const value = piece.slice(colon + 1).trim();
    if (name && value && !name.startsWith("-inkscape") && !/url\(\s*['"]?(?!#)/iu.test(value)) {
      out.push([name, value]);
    }
  }
  return out;
}

const matches = (element: Element, selector: SimpleSelector): boolean => {
  if (selector.tag !== null && element.tagName.toLowerCase() !== selector.tag) return false;
  if (selector.id !== null && getAttribute(element, "id") !== selector.id) return false;
  const own = new Set((getAttribute(element, "class") ?? "").split(/\s+/u));
  return selector.classes.every((name) => own.has(name));
};

// ── Cleaning ───────────────────────────────────────────────────────────────────────────────────

/** A reference that stays inside the drawing, or a picture it carries itself. */
const isOwnReference = (value: string) =>
  value.trim().startsWith("#") || /^\s*data:image\/(?:png|jpe?g|gif|webp)[;,]/iu.test(value);

/**
 * Leaves out what may not come in and moves the style's rules onto the elements; answers the
 * drawing's own title, for its layer's name.
 */
function clean(root: Element, rules: ReadonlyArray<Rule>, ruleClasses: ReadonlySet<string>) {
  let title: string | null = null;
  const walk = (element: Element) => {
    const kept: ChildNode[] = [];
    for (const child of element.childNodes) {
      if (!isElement(child)) {
        if (child.nodeName === "#text") kept.push(child);
        continue;
      }
      const tag = child.tagName.toLowerCase();
      if (tag === "title") {
        title ??= textOf(child).trim() || null;
        continue;
      }
      if (
        DROPPED_ELEMENTS.has(tag) ||
        tag === "style" ||
        tag.includes(":") ||
        child.namespaceURI !== SVG_NAMESPACE
      ) {
        continue;
      }
      if (
        (tag === "use" || tag === "image") &&
        !child.attrs.some((a) => a.name === "href" && isOwnReference(a.value))
      ) {
        continue;
      }
      if (tag === "a") {
        // A link's drawing stays; the link goes.
        walk(child);
        kept.push(...child.childNodes);
        continue;
      }
      walk(child);
      kept.push(child);
    }
    element.childNodes = kept;
    for (const child of kept) child.parentNode = element;
    cleanAttributes(element, rules, ruleClasses);
  };
  walk(root);
  // Words only matter inside a text element; elsewhere they are the file's line breaks.
  const trimText = (element: Element) => {
    const wordy = ["text", "tspan", "textpath"].includes(element.tagName.toLowerCase());
    element.childNodes = element.childNodes.filter(
      (child) => isElement(child) || (wordy && textOf(child).trim() !== ""),
    );
    for (const child of element.childNodes) if (isElement(child)) trimText(child);
  };
  trimText(root);
  return title;
}

function cleanAttributes(
  element: Element,
  rules: ReadonlyArray<Rule>,
  ruleClasses: ReadonlySet<string>,
) {
  const fromRules = new Map<string, string>();
  for (const rule of rules) {
    if (!rule.selectors.some((selector) => matches(element, selector))) continue;
    for (const [name, value] of rule.declarations) fromRules.set(name, value);
  }
  const attributes: typeof element.attrs = [];
  for (const attribute of element.attrs) {
    const name = qualified(attribute).toLowerCase();
    if (name.startsWith("on")) continue;
    if (name.startsWith("xmlns:") || name.startsWith("sodipodi:") || name.startsWith("inkscape:")) {
      continue;
    }
    if ((name === "href" || name === "xlink:href") && !isOwnReference(attribute.value)) continue;
    if (/url\(\s*['"]?(?!#)/iu.test(attribute.value)) continue;
    if (name === "class") {
      const left = attribute.value
        .split(/\s+/u)
        .filter((token) => token !== "" && !ruleClasses.has(token));
      if (left.length > 0) attributes.push({ ...attribute, value: left.join(" ") });
      continue;
    }
    if (name === "style") {
      for (const [property, value] of declarationsOf(attribute.value))
        fromRules.set(property, value);
      continue;
    }
    attributes.push(
      name === "xlink:href" ? { name: "href", value: attribute.value } : { ...attribute },
    );
  }
  if (fromRules.size > 0) {
    attributes.push({
      name: "style",
      value: [...fromRules].map(([property, value]) => `${property}: ${value}`).join("; "),
    });
  }
  element.attrs = attributes;
}

const textOf = (node: ChildNode): string =>
  isElement(node)
    ? node.childNodes.map(textOf).join("")
    : "value" in node && typeof node.value === "string"
      ? node.value
      : "";

// ── Ids ────────────────────────────────────────────────────────────────────────────────────────

/** What only defines paint or a shape for others: its id is a reference, never a layer's name. */
const DEFINES = new Set([
  "lineargradient",
  "radialgradient",
  "clippath",
  "mask",
  "filter",
  "pattern",
  "symbol",
  "marker",
  "defs",
  "stop",
]);

/**
 * Every id, to be prefixed; and the drawing's own names (an element's id as its author wrote it,
 * `Hills`, `Mark`) kept as its layer's name, which the prefix would otherwise hide.
 */
function collectIds(element: Element, prefix: string, ids: Map<string, string>) {
  const id = getAttribute(element, "id");
  if (id) {
    ids.set(id, `${prefix}${id}`);
    const named = id.replace(/[-_]+/gu, " ").trim();
    if (
      !DEFINES.has(element.tagName.toLowerCase()) &&
      /^\p{L}[\p{L}\p{N} ]*$/u.test(named) &&
      named.length > 1 &&
      getAttribute(element, "data-name") === undefined
    )
      setAttribute(element, "data-name", named);
  }
  for (const child of element.childNodes) if (isElement(child)) collectIds(child, prefix, ids);
}

/** Every id and every reference to one (`url(#a)`, `href="#a"`) under its new name. */
function renameIds(element: Element, ids: ReadonlyMap<string, string>) {
  if (ids.size > 0) {
    for (const attribute of element.attrs) {
      const name = qualified(attribute);
      if (name === "id") {
        attribute.value = ids.get(attribute.value) ?? attribute.value;
      } else if (name === "href" && attribute.value.startsWith("#")) {
        const target = ids.get(attribute.value.slice(1));
        if (target) attribute.value = `#${target}`;
      } else {
        attribute.value = attribute.value.replace(
          /url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/gu,
          (whole, _quote: string, id: string) => {
            const target = ids.get(id);
            return target ? `url(#${target})` : whole;
          },
        );
      }
    }
  }
  for (const child of element.childNodes) if (isElement(child)) renameIds(child, ids);
}

// ── Writing ────────────────────────────────────────────────────────────────────────────────────

const escapeAttribute = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
const escapeText = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** One element a line, two spaces a level; a shape with nothing inside closes itself. */
function write(element: Element, indent: string): string {
  const attributes = element.attrs
    .map((attribute) => ` ${qualified(attribute)}="${escapeAttribute(attribute.value)}"`)
    .join("");
  const open = `${indent}<${element.tagName}${attributes}`;
  if (element.childNodes.length === 0) return `${open} />`;
  const inline = element.childNodes.some((child) => !isElement(child));
  if (inline) {
    const inner = element.childNodes
      .map((child) => (isElement(child) ? write(child, "") : escapeText(textOf(child))))
      .join("");
    return `${open}>${inner}</${element.tagName}>`;
  }
  const inner = element.childNodes
    .filter(isElement)
    .map((child) => write(child, `${indent}  `))
    .join("\n");
  return `${open}>\n${inner}\n${indent}</${element.tagName}>`;
}
