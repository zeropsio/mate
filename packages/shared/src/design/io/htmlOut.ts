/**
 * HTML that stands on its own: a screen as one file, or an element to paste elsewhere, with the
 * CSS the browser compiled for it (Tailwind's, the theme's, its fonts inside) and nothing it loads
 * or runs.
 */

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
