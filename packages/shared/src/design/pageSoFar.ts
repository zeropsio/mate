/**
 * A page as an agent writes it, before its file is on disk: the part of its text so far that
 * stands as whole elements, to be shown as a picture of the work under way and never kept. Pure.
 */

/** Elements that close themselves: each is whole once its tag is. */
const VOID =
  "area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|path|circle|rect|ellipse|line|polygon|polyline|stop|use";

/** Where a whole element ends: a closing tag, a void or self-closed one. */
const WHOLE_END = new RegExp(
  `</[a-zA-Z][\\w:-]*\\s*>|<(?:${VOID})\\b[^<>]*>|<[a-zA-Z][^<>]*/>`,
  "gu",
);

/**
 * The page so far, cut after the last whole element (a tag still open is closed by the reader of
 * the page, a word or tag half written is left out), without a script, or a style or template not
 * yet closed. Null while no element of its body is whole.
 */
export function pageSoFar(text: string): string | null {
  let cut = -1;
  for (const match of text.matchAll(WHOLE_END)) cut = match.index + match[0].length;
  if (cut < 0) return null;
  let page = text.slice(0, cut);
  // A style, script or template whose end has not come would read the rest as its own.
  const open = /<(style|script|template)\b[^>]*>(?![\s\S]*<\/\1\s*>)/iu.exec(page);
  if (open) page = page.slice(0, open.index);
  page = page.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/giu, "");
  const body = /<body\b[^>]*>/iu.exec(page);
  if (body === null || !/<[a-zA-Z]/u.test(page.slice(body.index + body[0].length))) return null;
  return page;
}
