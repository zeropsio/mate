/**
 * What a page wanted on the stage still owes: a picture at all, of what it shows now, and as sharp
 * as it stands, and whether its live frame or a worker makes it. Pure: every wait it returns
 * nothing for ends by an event the maker hears (a picture read, a page changed), never by the
 * person's hand.
 */

/** The first picture of a page asked of a worker: soon, then as sharp as it stands. */
export const FIRST_WIDTH = 512;

/**
 * What all of a tab's pictures of pages may hold together, in bytes: the design shown and the ones
 * held in its other tabs. Measured: a design of 80 pages held 848 MB at 100 % on DPR 2, and tabs
 * with designs died reloading them (V8 out of memory) as the renderer passed 3.5 GB.
 */
export const PICTURE_BYTES = 300 * 1024 * 1024;

/** The widths a page farther from the view steps down through; the least is every page's floor. */
const STILL_STEPS = [64, 128, 256, 512, 1024, 2048, 4096] as const;

/** A page the stage wants a picture of, as wide as it stands; `tall`: its height per unit of width. */
export interface StillWant {
  readonly screen: string;
  readonly width: number;
  readonly tall: number;
}

/**
 * How wide each wanted page's picture is, nearest the view first: as wide as it stands while the
 * pictures together, with room for the largest again (a picture being replaced stands beside its
 * old one), stay within `budget`; else the widest step that does; else the least, which every page
 * keeps, so none is ever without one.
 */
export function stillWidths(
  wants: ReadonlyArray<StillWant>,
  budget: number,
): ReadonlyMap<string, number> {
  const bytesOf = (want: StillWant) => (width: number) =>
    width * Math.max(1, Math.round(width * want.tall)) * 4;
  const least = (want: StillWant) => Math.min(STILL_STEPS[0], want.width);
  let total = 0;
  let most = 0;
  for (const want of wants) {
    const floor = bytesOf(want)(least(want));
    total += floor;
    most = Math.max(most, floor);
  }
  const widths = new Map<string, number>();
  for (const want of wants) {
    const size = bytesOf(want);
    const floorWidth = least(want);
    const floor = size(floorWidth);
    /** What is left once this page is `width` wide, the others as they are given so far. */
    const room = (width: number) => budget - (total - floor + size(width));
    const steps = STILL_STEPS.filter((step) => step < want.width && step > floorWidth).toReversed();
    const width =
      [want.width, ...steps].find(
        (each) => each > floorWidth && room(each) >= Math.max(most, size(each)),
      ) ?? floorWidth;
    total += size(width) - floor;
    most = Math.max(most, size(width));
    widths.set(want.screen, width);
  }
  return widths;
}

/**
 * When a page's picture taken before its faces or pictures came is taken again, `times` retakes
 * after the first: 1, 2, 4, 8 and 16 s later; null after that, and the picture it has stands. A page
 * that never settles (a face that never answers) is never taken for good: one of 100,000 boxes cost
 * its frame 1 to 3.5 s a take.
 */
const RETAKE_FIRST_MS = 1000;
const RETAKES = 5;
export const retakeAfter = (times: number): number | null =>
  times < RETAKES ? RETAKE_FIRST_MS * 2 ** times : null;

/** A page whose picture failed this many times for the same text owes nothing more. */
export const FAILS_GIVEN_UP = 2;

/**
 * Whether the page as it stands now has no true picture, so that in sight its live frame shows
 * it: its picture was given up, the one kept lacks a part, or the newest one made lacked a part
 * and was let go while an older whole one stands (a picture of another page, its colours old).
 * The last holds until a whole picture of it comes: asked again once a read that may bring the
 * part has ended (`stillNeed`'s `again`).
 */
export function pictureFailed(input: {
  /** The page as it is now, by what it is made from. */
  readonly key: string;
  /** The page whose picture was given up (`FAILS_GIVEN_UP`), if any. */
  readonly givenUp: string | undefined;
  /** The page of the picture kept, when that picture lacks a part. */
  readonly partial: string | undefined;
  /** The page of the newest picture made, when that picture lacked a part. */
  readonly lacking: string | undefined;
  /** The page of the picture kept, if any. */
  readonly kept: string | undefined;
}): boolean {
  if (input.givenUp === input.key || input.partial === input.key) return true;
  return input.lacking === input.key && input.kept !== input.key;
}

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
  /** The narrowest that serves the view at rest (`PageStills.want`); `width` where absent. */
  readonly enough?: number;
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
  // made smaller blurs small words and thin lines. Another width waits for the view to rest. Far
  // out, where a page is asked twice as fine and made smaller by the stage anyway, any picture of
  // as many pixels as it stands on or more serves: none is drawn again in a frame only to be finer
  // than the view shows, and one wider than the budget allows is made smaller from itself.
  if (Math.abs(kept.width - widest(input.width, kept.page)) <= 1) return null;
  if (input.enough !== undefined && kept.width >= widest(input.enough, kept.page)) return null;
  return { width: input.width, first: false, live };
}
