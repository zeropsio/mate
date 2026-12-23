/**
 * A link to one screen of a Mate's design: the conversation's own address with the design and the
 * screen in its search (`?design=app/design/checkout&screen=home.html`), which opens the
 * conversation with the Design tab on that design and the screen in view. Apart from the reveal,
 * so the routes' search parsing loads it alone.
 */

/** A design's folder as the Mate's list names it: relative, no step up. */
const DESIGN_PATH = /^(?![./])(?!.*\.\.)[\w.@ /-]{1,200}$/u;
/** A screen's file in it. */
const SCREEN_FILE = /^[\w.@ -]{1,120}\.html?$/u;

/** The conversation route's search: the design and screen a link opens at, if any. */
export function designLinkSearch(raw: Record<string, unknown>): {
  readonly design?: string;
  readonly screen?: string;
} {
  const { design, screen } = raw;
  if (typeof design !== "string" || !DESIGN_PATH.test(design)) return {};
  return typeof screen === "string" && SCREEN_FILE.test(screen) ? { design, screen } : { design };
}

/** The link to `screen` of `design` from the conversation at `href`, its other search dropped. */
export function designLinkOf(href: string, design: string, screen: string): string {
  const url = new URL(href);
  url.search = new URLSearchParams({ design, screen }).toString();
  url.hash = "";
  return url.toString();
}
