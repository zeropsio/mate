/**
 * A page of the web (or HTML pasted from one) as a screen's own HTML: the snapshot a browser took
 * of it (`snapshotScript.ts`: each element with the properties its page sets, at the values the
 * browser computed) written in the file's Tailwind words, real words and real flex, the wrappers
 * that draw nothing left out, no script, no handler, no class of the page's own. Pictures become
 * `page-picture:<n>` until the design holds them.
 */
import { utilitiesFor } from "../utilities.ts";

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

/** Elements written as themselves; any other becomes a `div`, or a `span` when it sits in words. */
const KEPT = new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "a",
  "button",
  "ul",
  "ol",
  "li",
  "img",
  "section",
  "header",
  "footer",
  "nav",
  "main",
  "article",
  "aside",
  "span",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "small",
  "br",
  "hr",
  "input",
  "textarea",
  "label",
  "select",
  "option",
  "blockquote",
  "figure",
  "figcaption",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "code",
  "pre",
  "svg",
  "video",
]);
const INLINE = new Set([
  "a",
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

/** Properties that never make a design: motion, the pointer's own, the browser's plumbing. */
const DROPPED =
  /^(transition|animation|will-change|pointer-events|user-select|cursor|caret|scroll|overscroll|touch-action|-webkit-|text-rendering|font-feature-settings|font-variation-settings|font-kerning|font-optical-sizing|tab-size|outline|box-sizing|content-visibility|contain|isolation|text-size-adjust|appearance|accent-color|text-decoration-color|text-decoration-thickness|text-underline-offset|text-decoration-style|list-style-image|inset-block|inset-inline|margin-block|margin-inline|padding-block|padding-inline|border-block|border-inline|block-size|inline-size|min-block|min-inline|max-block|max-inline)/u;

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");

/** Four sides that agree, or a box's four values, as one shorthand. */
function compact(styles: Readonly<Record<string, string>>): Array<[string, string]> {
  const out = new Map(Object.entries(styles));
  if (out.get("vertical-align") === "baseline") out.delete("vertical-align");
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
  if (out.get("row-gap") !== undefined && out.get("row-gap") === out.get("column-gap")) {
    out.set("gap", out.get("row-gap")!);
    out.delete("row-gap");
    out.delete("column-gap");
  }
  return [...out].filter(([name, value]) =>
    !DROPPED.test(name) && value !== "" && !/^(normal|auto|none|0px)$/u.test(value)
      ? true
      : keepsPlain(name, value),
  );
}

/** A plain value that still says something: `display: none` is no element, `0px` a margin set back. */
const keepsPlain = (name: string, value: string) =>
  (name === "display" && value === "none") || (name === "flex-shrink" && value === "0");

const isText = (node: SnapshotNode): node is { readonly text: string } => "text" in node;

/** Whether an element draws anything of its own: a ground, an edge, a shadow, a room around it. */
const draws = (styles: ReadonlyArray<[string, string]>) =>
  styles.some(([name]) =>
    /^(background|border|box-shadow|padding|margin|width|height|min-|max-|position|display|flex|grid|gap|opacity|transform|overflow|color|font|text|line-height|letter-spacing|align|justify)/u.test(
      name,
    ),
  );

/** The snapshot as the screen's HTML. */
export function snapshotToHtml(root: SnapshotNode): SnapshotHtml {
  const pictures: string[] = [];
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

  const write = (node: SnapshotNode, indent: string, inWords: boolean): string => {
    if (isText(node)) return escapeText(node.text.replace(/\s+/gu, " "));
    const element = unwrap(node);
    if (element.svg) return `${indent}${element.svg}`;
    const styles = compact(element.styles);
    if (styles.some(([name, value]) => name === "display" && value === "none")) return "";
    const tag = KEPT.has(element.tag) ? element.tag : inWords ? "span" : "div";
    const css: Array<[string, string]> = [];
    for (const [name, value] of styles) {
      const urls = /url\(\s*(['"]?)([^'")]+)\1\s*\)/u.exec(value);
      if (name === "background-image" && urls) css.push([name, `url(${picture(urls[2]!)})`]);
      else css.push([name, value]);
    }
    // A side at nothing is what a screen gives every element already.
    const classes = css
      .flatMap(([name, value]) => utilitiesFor(name, value))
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
    const open = `<${tag}${attributes.length > 0 ? ` ${attributes.join(" ")}` : ""}`;
    if (VOID.has(tag)) return `${indent}${open} />`;
    const kids = element.children.filter((child) => !(isText(child) && child.text.trim() === ""));
    if (kids.length === 0) {
      return draws(styles) || tag !== "div" ? `${indent}${open}></${tag}>` : "";
    }
    // Words and inline elements stay on one line; blocks stand one a line.
    const wordy = kids.every((child) => isText(child) || INLINE.has(child.tag));
    if (wordy) {
      const inner = element.children
        .map((child) =>
          isText(child) ? escapeText(child.text.replace(/\s+/gu, " ")) : write(child, "", true),
        )
        .join("")
        .trim();
      return `${indent}${open}>${inner}</${tag}>`;
    }
    const inner = kids
      .map((child) =>
        isText(child)
          ? `${indent}  ${escapeText(child.text.trim())}`
          : write(child, `${indent}  `, false),
      )
      .filter(Boolean);
    return `${indent}${open}>\n${inner.join("\n")}\n${indent}</${tag}>`;
  };

  return { html: write(root, "", false), pictures };
}
