/**
 * HTML that stands on its own: a screen as one file, or an element to paste elsewhere, with the
 * CSS the browser compiled for it (Tailwind's, the theme's, its fonts inside) and nothing it loads
 * or runs.
 */
import { parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5";

import { classReplaces } from "../parts.ts";
import { designLengths, utilitiesFor } from "../utilities.ts";

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Markup without scripts or handlers: what is copied out never acts. */
const inert = (markup: string) =>
  markup
    .replace(/<script\b[\s\S]*?<\/script\s*>/giu, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu, "");

const styleOf = (css: string) => `<style>\n${css.replace(/<\/style/giu, "<\\/style")}\n</style>`;

/** A screen as one HTML file; `body` is its `<body>` element whole. */
export function htmlFile(input: {
  readonly title: string;
  readonly css: string;
  readonly body: string;
  readonly theme: string | null;
}): string {
  const body = inert(input.body);
  return `<!doctype html>
<html lang="en"${input.theme ? ` data-theme="${escapeText(input.theme).replaceAll('"', "&quot;")}"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(input.title)}</title>
${styleOf(input.css)}
</head>
${/^<body[\s>]/iu.test(body) ? body : `<body>${body}</body>`}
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
