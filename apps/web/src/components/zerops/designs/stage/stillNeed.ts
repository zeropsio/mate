/**
 * What a page wanted on the stage still owes: a picture at all, of what it shows now, and as sharp
 * as it stands, and whether its live frame or a worker makes it. Pure: every wait it returns
 * nothing for ends by an event the maker hears (a picture read, a page changed), never by the
 * person's hand.
 */

/** The first picture of a page asked of a worker: soon, then as sharp as it stands. */
export const FIRST_WIDTH = 512;

/** A page whose picture failed this many times for the same text owes nothing more. */
export const FAILS_GIVEN_UP = 2;

/** The widest picture of a page a canvas holds, at most `width` (as the frame's runtime draws). */
export const widest = (width: number, page: { readonly width: number; readonly height: number }) =>
  Math.round(
    page.width *
      Math.min(
        width / page.width,
        16_384 / page.width,
        16_384 / page.height,
        Math.sqrt(268_000_000 / (page.width * page.height)),
      ),
  );

export function stillNeed(input: {
  /** The page as it is now, by what it is made from. */
  readonly key: string;
  /** The width it is wanted at. */
  readonly width: number;
  /** It has a live frame. */
  readonly live: boolean;
  /** The live frame's drawing now, and the drawing it last could not picture. */
  readonly drawn: number;
  readonly missed: number | undefined;
  /** Its picture failed this many times in a row for this text. */
  readonly failures: number;
  /** Its last picture lacked a part, and nothing came in since that could bring it. */
  readonly lacks: boolean;
  /** Its last picture lacked a part that may come now: it is made again. */
  readonly again: boolean;
  /** The picture kept of it: of which page, which drawing, how wide, of how large a page. */
  readonly kept:
    | {
        readonly key: string;
        readonly drawn: number;
        readonly width: number;
        readonly page: { readonly width: number; readonly height: number };
      }
    | undefined;
}): { readonly width: number; readonly first: boolean; readonly live: boolean } | null {
  if (input.failures >= FAILS_GIVEN_UP || input.lacks) return null;
  // A live frame that could not picture this drawing of itself: a worker pictures it, now.
  const live = input.live && input.missed !== input.drawn;
  // A live page draws itself in milliseconds, at once as sharp as asked: the stage swaps it for its
  // picture without a blur.
  const first = live ? input.width : Math.min(input.width, FIRST_WIDTH);
  const { kept } = input;
  if (kept === undefined) return { width: first, first: true, live };
  const stale = live
    ? kept.drawn !== input.drawn || kept.key !== input.key
    : kept.key !== input.key;
  if (stale || input.again) return { width: first, first: true, live };
  // At rest a picture stands at exactly the width it is shown at, from either side: a wider one
  // made smaller blurs small words and thin lines. Another width waits for the view to rest.
  if (Math.abs(kept.width - widest(input.width, kept.page)) <= 1) return null;
  return { width: input.width, first: false, live };
}
