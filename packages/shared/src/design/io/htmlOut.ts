/**
 * HTML that stands on its own: a screen as one file, or an element to paste elsewhere, with the
 * CSS the browser compiled for it (Tailwind's, the theme's, its fonts inside) and nothing it loads
 * or runs.
 */
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";

import { NODE_ATTRIBUTE, PART_CYCLE_ATTRIBUTE } from "../compose.ts";
import { GRID_ATTRIBUTE } from "../grids.ts";
import { classReplaces, PART_NODE_ATTRIBUTE } from "../parts.ts";
import { designLengths, utilitiesFor } from "../utilities.ts";
import { pageOf } from "./play.ts";

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Markup without scripts or handlers: what is copied out never acts. */
const inert = (markup: string) =>
  markup
    .replace(/<script\b[\s\S]*?<\/script\s*>/giu, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu, "");

const styleOf = (css: string) => `<style>\n${css.replace(/<\/style/giu, "<\\/style")}\n</style>`;

/** What the canvas marks its pages with: no file handed on carries them. */
const OUR_MARKS = new Set([
  NODE_ATTRIBUTE,
  PART_NODE_ATTRIBUTE,
  PART_CYCLE_ATTRIBUTE,
  GRID_ATTRIBUTE,
]);
/** A press's attributes that name the page it leads to. */
const WAYS = new Set(["data-go", "data-open", "data-else", "data-else-open"]);
/** What only a head holds: in a body it says the page's rules or title a second time. */
const HEAD_ONLY = new Set(["style", "title", "meta", "link", "base"]);

/**
 * A page's body as a file of its own holds it: our marks out, what belongs in the head out (its
 * rules are the file's CSS already), and each link to a page of the design led to that page's
 * file (`way`, null where it does not come along: the link is dropped, its look kept).
 */
function handedBody(body: string, way: (file: string) => string | null): string {
  // The file of the page a way leads to, read as Play reads it.
  const fileOf = (address: string) => {
    const page = pageOf(address, (one) => way(one) !== null);
    return page === null ? null : way(page);
  };
  const fragment = parseFragment(
    body.replace(/^\s*<body\b/iu, "<x-body").replace(/<\/body>\s*$/iu, "</x-body>"),
  );
  const visit = (node: DefaultTreeAdapterTypes.ParentNode) => {
    node.childNodes = node.childNodes.filter((child) => !HEAD_ONLY.has(child.nodeName));
    for (const child of node.childNodes) {
      if (!("attrs" in child)) continue;
      child.attrs = child.attrs.filter((attribute) => !OUR_MARKS.has(attribute.name));
      // A press's way to another page (`data-go`, `data-else`, what it opens) goes to its file too;
      // back, a place on the page and an address stay as they are.
      for (const named of child.attrs) {
        if (!WAYS.has(named.name)) continue;
        const said = named.value.trim().replace(/^\.\//u, "");
        if (said === "" || said === "back" || /^(?:[a-z][\w+.-]*:|\/\/|#)/iu.test(said)) continue;
        const to = fileOf(said);
        if (to === null) child.attrs = child.attrs.filter((a) => a !== named);
        else named.value = to;
      }
      const href = child.nodeName === "a" ? child.attrs.find((a) => a.name === "href") : undefined;
      if (href && !/^(?:[a-z][\w+.-]*:|\/\/|#|$)/iu.test(href.value.trim())) {
        const to = fileOf(href.value);
        const place = href.value.indexOf("#");
        if (to === null) child.attrs = child.attrs.filter((a) => a !== href);
        else href.value = `${to}${place < 0 ? "" : href.value.slice(place)}`;
      }
      visit(child);
      if ("content" in child) visit(child.content as DefaultTreeAdapterTypes.DocumentFragment);
    }
  };
  visit(fragment);
  return serialize(fragment)
    .replace(/^<x-body\b/u, "<body")
    .replace(/<\/x-body>$/u, "</body>");
}

/**
 * A screen as one HTML file; `body` is its `<body>` element whole. `way` names the file each page
 * of the design it links to is handed on as; without it, no link leads to another page.
 */
export function htmlFile(input: {
  readonly title: string;
  readonly css: string;
  readonly body: string;
  readonly theme: string | null;
  readonly way?: (file: string) => string | null;
  /**
   * What makes it play among the pages handed on with it (`pressScripts`): its head's and its
   * body's end's; none, and it is a page that only shows.
   */
  readonly scripts?: { readonly head: string; readonly body: string };
}): string {
  const handed = handedBody(inert(input.body), input.way ?? (() => null));
  const body = input.scripts
    ? handed.replace(/<\/body>\s*$/u, () => `${input.scripts!.body}</body>`)
    : handed;
  return `<!doctype html>
<html lang="en"${input.theme ? ` data-theme="${escapeText(input.theme).replaceAll('"', "&quot;")}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(input.title)}</title>
${styleOf(input.css)}${input.scripts ? `\n${input.scripts.head}` : ""}
</head>
${/^<body[\s>]/iu.test(body) ? body : `<body>${body}${input.scripts?.body ?? ""}</body>`}
</html>
`;
}

/** An element to paste into another page: its CSS first, then its markup. */
export function htmlSnippet(input: { readonly css: string; readonly markup: string }): string {
  return `${styleOf(input.css)}\n${inert(input.markup)}\n`;
}

/**
 * Markup said in Tailwind only: each element's `style` becomes the classes that say it (a value
 * with no class of its own as an arbitrary property), so a copy as Tailwind has no inline look.
 */
export function stylesAsClasses(markup: string, theme: string | null): string {
  // A whole body stands in as an element of its own: a fragment holds no body.
  const body = /^\s*<body\b/iu.test(markup);
  if (body) {
    const inner = stylesAsClasses(
      markup.replace(/^\s*<body\b/iu, "<x-body").replace(/<\/body>\s*$/iu, "</x-body>"),
      theme,
    );
    return inner.replace(/^<x-body\b/u, "<body").replace(/<\/x-body>$/u, "</body>");
  }
  const lengths = designLengths(theme);
  const fragment = parseFragment(markup);
  const visit = (
    node: DefaultTreeAdapterTypes.ChildNode | DefaultTreeAdapterTypes.DocumentFragment,
  ) => {
    if ("attrs" in node) {
      const style = node.attrs.find((attribute) => attribute.name === "style");
      if (style) {
        const classes = style.value
          .split(";")
          .map((declaration) => {
            const at = declaration.indexOf(":");
            return at < 0
              ? null
              : ([declaration.slice(0, at).trim(), declaration.slice(at + 1).trim()] as const);
          })
          .filter((pair): pair is readonly [string, string] => pair !== null && pair[0] !== "")
          .flatMap(([property, value]) => utilitiesFor(property, value, lengths));
        node.attrs = node.attrs.filter((attribute) => attribute.name !== "style");
        if (classes.length > 0) {
          const own = node.attrs.find((attribute) => attribute.name === "class");
          // A class the style says otherwise gives way, as the style won over it.
          if (own)
            own.value = [
              ...own.value
                .split(/\s+/u)
                .filter(
                  (token) => token && !classes.some((other) => classReplaces(theme, token, other)),
                ),
              ...classes,
            ].join(" ");
          else node.attrs.push({ name: "class", value: classes.join(" ") });
        }
      }
    }
    const content =
      "content" in node ? (node.content as DefaultTreeAdapterTypes.DocumentFragment) : null;
    for (const child of [
      ...("childNodes" in node ? node.childNodes : []),
      ...(content ? content.childNodes : []),
    ])
      visit(child);
  };
  visit(fragment);
  return serialize(fragment);
}
