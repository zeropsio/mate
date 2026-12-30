/**
 * The seam between the pictures of pages and the stage that draws them: a screen without a live
 * frame is shown as a picture its own page drew of itself, never one we render a second way.
 */

/** One picture of a screen as its page drew it. */
export interface PageStill {
  readonly screen: string;
  /** Which drawing of the screen (`DesignSessionState.drawn`). */
  readonly drawn: number;
  /** Px of the bitmap's width; its height follows the page's own shape. */
  readonly width: number;
  /** Owned by the store; closed when replaced or let go. */
  readonly bitmap: ImageBitmap;
  /** CSS px of the page it shows. */
  readonly page: { readonly width: number; readonly height: number };
  /** Taken with every face and picture of the page in: it may stand in what is kept of a view. */
  readonly settled: boolean;
}

export interface PageStills {
  /** The best still at hand now, of any size; undefined where none was made yet. */
  readonly now: (screen: string) => PageStill | undefined;
  /**
   * Whether the still at hand is a picture of the page as it is now (`pictureIsNow`): only such a
   * picture stands over a live frame. Null while that is not known yet (a picture still looked
   * for in the browser's memory).
   */
  readonly isNow: (screen: string) => boolean | null;
  /** What the stage wants next, nearest first: made in that order, the rest let go of by age and size. */
  readonly want: (
    wants: ReadonlyArray<{
      readonly screen: string;
      readonly width: number;
      /**
       * The narrowest picture that serves the view at rest: as many pixels as it stands on. Far out
       * a page is asked twice as fine (`width`), and any picture this wide or wider is enough;
       * absent, only one of `width` is.
       */
      readonly enough?: number;
      /** In sight now: its first picture comes before any page out of sight is laid out. */
      readonly seen?: true;
    }>,
  ) => void;
  /** Told when a still of a screen comes, is replaced or goes, or its page will not load. */
  readonly subscribe: (told: (screen: string) => void) => () => void;
  /**
   * The page as it stands now has no true picture: it did not load or draw in time (no still),
   * or a picture of another site in it could not be read (`now` has it with that place showing
   * the ground under it: the best there is out of reach of a live frame), or its newest picture
   * lacked a part and an older one stands (`pictureFailed`). In sight its live frame shows it.
   */
  readonly failed: (screen: string) => boolean;
  /**
   * The page's own ground colour as its words say it (a CSS colour), for its place until its
   * still comes and under it as it fades in; null where they do not say it plainly.
   */
  readonly ground: (screen: string) => string | null;
}
