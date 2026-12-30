/**
 * Which pages are live: real pages in their frames, under the person's hands. Every other page is
 * the picture it drew of itself on the stage. A live page is a document of its own to keep and to
 * draw at every zoom step, so few are: those in hand, those seen live that have no picture to stand
 * as, the one under a resting pointer, those large on screen, and the last few that were.
 */

/** Live at most, beside what is in hand (which always is). */
export const MOST_LIVE = 6;
/** A page this large a share of the stage, in sight, is live. */
export const LARGE_SHARE = 0.2;
/** Pages live a moment ago and still in sight stay, this many: a look back finds them as they were. */
export const LAST_FEW = 3;
/** Pages chosen whole up to this many are in hand; a larger choice stays pictures. */
export const CHOSEN_LIVE = 2;

export interface LiveAsk {
  /**
   * In hand, most wanted first: chosen, written in, typed in, dragged inside, being written by a
   * hand or a person, played. Always live.
   */
  readonly held: ReadonlyArray<string>;
  /**
   * Seen live and in sight, with no picture of what they show (none made, or the page cannot give
   * one), or something in them moves for good while they may move (`pagesMoving`): they keep their
   * frame.
   */
  readonly unpictured: ReadonlyArray<string>;
  /**
   * In sight and shown at more pixels than their picture holds, where no sharper one will come (a
   * design handed on; close up, past what a picture holds, where the page draws its piece),
   * largest first: their pages are drawn sharp.
   */
  readonly coarse: ReadonlyArray<string>;
  /** Under the pointer as it rests; null for none. */
  readonly resting: string | null;
  /** Each page's share of the stage it covers in sight (0 out of sight), by page. */
  readonly seen: ReadonlyMap<string, number>;
  /** The pages live until now, the latest first. */
  readonly before: ReadonlyArray<string>;
}

/** The live pages, most wanted first. */
export function liveScreens({
  held,
  unpictured,
  coarse,
  resting,
  seen,
  before,
}: LiveAsk): ReadonlyArray<string> {
  const live: string[] = [];
  const add = (screen: string) => {
    if (!live.includes(screen)) live.push(screen);
  };
  for (const screen of held) add(screen);
  const inHand = live.length;
  const room = () => live.length < inHand + MOST_LIVE;
  for (const screen of unpictured) if (room()) add(screen);
  if (resting !== null && room()) add(resting);
  const large = [...seen]
    .filter(([, share]) => share >= LARGE_SHARE)
    .toSorted((a, b) => b[1] - a[1]);
  for (const [screen] of large) if (room()) add(screen);
  for (const screen of coarse) if (room()) add(screen);
  let kept = 0;
  for (const screen of before) {
    if (!room() || kept === LAST_FEW) break;
    if ((seen.get(screen) ?? 0) > 0 && !live.includes(screen)) {
      add(screen);
      kept += 1;
    }
  }
  return live;
}
