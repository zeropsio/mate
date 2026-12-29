/**
 * Whether a page shows as its picture or as its live frame, at any zoom. A picture stands over a
 * live frame only when it is a picture of the page as it is now (`pictureIsNow`); in every other
 * case the live frame shows as soon as its page is up (`frameShows`): an old picture or bare
 * ground never stands over a frame that shows the page.
 */

/**
 * How long a page stands unchanged before its picture stands for it again: a page an agent
 * writes again and again keeps its live frame, never taking turns with its picture at each write.
 */
export const PAGE_RESTS_MS = 2000;

/** Whether the picture kept of a page is a picture of the page as it is now. */
export function pictureIsNow(input: {
  /** The picture kept: of which page (its key: its text and theme), of which drawing. */
  readonly kept: { readonly key: string; readonly drawn: number } | undefined;
  /** The page as it is now, by what it is made from. */
  readonly key: string;
  /** Its live frame's drawing now (`DesignSessionState.drawn`). */
  readonly drawn: number;
  /** When the page last changed while shown; undefined where it has not since it came. */
  readonly changedAt: number | undefined;
  readonly now: number;
}): boolean {
  const { kept } = input;
  if (kept === undefined || kept.key !== input.key || kept.drawn < input.drawn) return false;
  return input.changedAt === undefined || input.now - input.changedAt >= PAGE_RESTS_MS;
}

/** Whether a page's live frame shows: the stage leaves its place clear. */
export function frameShows(page: {
  /** It has a frame. */
  readonly framed: boolean;
  /** Its frame has drawn its page and measured it (`DesignSessionState.painted`). */
  readonly up: boolean;
  /** Its frame is whole: its faces and pictures in, or waited for long enough (`standing`). */
  readonly whole: boolean;
  /** The view shows pages as their pictures (far out, a zoom held), this page not kept live. */
  readonly picturesShown: boolean;
  /** Its picture is a picture of it as it is now (`pictureIsNow`). */
  readonly pictureNow: boolean;
}): boolean {
  if (!page.framed) return false;
  // Nothing true to stand for it, an old picture or none: its frame, as soon as it is up.
  if (!page.pictureNow) return page.up || page.whole;
  // Under a picture of what it shows, a frame waits unseen until it is whole.
  return page.whole && !page.picturesShown;
}
