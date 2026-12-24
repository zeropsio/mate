/**
 * A screen and its phone page: what Ask offers about the pair. A screen that has a phone or tablet
 * page beside it can have them follow it; one that has none can get one. A change the person just
 * made on such a screen brings the offer to the head of the properties, once per change.
 */
import { desktopOf, deviceOfPage, type DesignPages } from "@t3tools/shared/design/format";

import { companionsOf } from "./versions.logic";

/** A screen wider than this is not a phone's own: it can get a phone page. */
const PHONE_WIDEST = 480;

export type PhonePage =
  /** Its phone and tablet pages take what changed on it. */
  | { readonly kind: "follow"; readonly screen: string; readonly pages: ReadonlyArray<string> }
  /** It has none: one is drawn. */
  | { readonly kind: "draw"; readonly screen: string };

/** What can be asked about the phone page of the screen in hand, or null where nothing can. */
export function phonePageOf(input: {
  /** The one screen selected, or the screen of what is selected in it. */
  readonly screen: string | null;
  /** Something inside the screen is selected, not the screen itself. */
  readonly part: boolean;
  /** The screen's own width, where it is read. */
  readonly width: number | null;
  readonly screens: ReadonlyArray<string>;
  readonly pages: DesignPages;
}): PhonePage | null {
  const { screen, screens } = input;
  if (screen === null) return null;
  // A phone page is the one that follows, never followed.
  if (desktopOf(screen, input.pages) !== null) return null;
  const pages = companionsOf(screen, screens, input.pages);
  if (pages.length > 0) return { kind: "follow", screen, pages };
  if (input.part || input.width === null || input.width <= PHONE_WIDEST) return null;
  return { kind: "draw", screen };
}

/**
 * Of the pages a link shows, those a phone would see squeezed or scaled: drawn wider than a phone
 * and with no phone page of their own among them.
 */
export function withoutPhonePage(
  screens: ReadonlyArray<string>,
  widthOf: (screen: string) => number | null,
  all: DesignPages,
): ReadonlyArray<string> {
  const phones = new Set(
    screens.flatMap((screen) =>
      deviceOfPage(screen, all) === "phone" ? [desktopOf(screen, all)] : [],
    ),
  );
  return screens.filter((screen) => {
    if (desktopOf(screen, all) !== null || phones.has(screen)) return false;
    const width = widthOf(screen);
    return width !== null && width > PHONE_WIDEST;
  });
}

/** A press's words for it: said the same at the head of the properties and in Ask's menu; `short` where room is tight. */
export function phonePageWords(
  page: PhonePage,
  pages: DesignPages,
): {
  readonly words: string;
  readonly short: string;
} {
  if (page.kind === "draw") return { words: "A phone page of it", short: "Phone page" };
  const [only, ...more] = page.pages;
  if (more.length > 0) return { words: "On its other sizes too", short: "Other sizes too" };
  return only !== undefined && deviceOfPage(only, pages) === "tablet"
    ? { words: "On the tablet page too", short: "Tablet too" }
    : { words: "On the phone page too", short: "Phone too" };
}

/**
 * The person's newest own change of a screen, by its id, or null where they made none: the
 * offer stands while this is newer than the last one the phone page was asked to follow.
 */
export function ownChangeOf(
  changes: ReadonlyArray<{
    readonly id: number;
    readonly by: string | null;
    readonly files: ReadonlyArray<{ readonly file: string }>;
  }>,
  screen: string,
): number | null {
  const last = changes.findLast(
    (change) => change.by === "You" && change.files.some((each) => each.file === screen),
  );
  return last?.id ?? null;
}
