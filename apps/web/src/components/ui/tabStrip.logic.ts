/** A tab's or the strip's horizontal extent, in one coordinate space. */
import { oneOrMany } from "@t3tools/shared/listWords";
interface HorizontalExtent {
  readonly left: number;
  readonly right: number;
}

/** The tabs the strip's edges cut off, in strip order: the ones its overflow menu lists. */
export function tabsOutOfView<Id extends string>(
  viewport: HorizontalExtent,
  tabs: ReadonlyArray<HorizontalExtent & { readonly id: Id }>,
): Id[] {
  // A pixel of rounding is not a cut: layout boxes land on fractions.
  return tabs
    .filter((tab) => tab.left < viewport.left - 1 || tab.right > viewport.right + 1)
    .map((tab) => tab.id);
}

/** The overflow menu's name: how many tabs the strip cuts off. Its face says "3 more". */
export function hiddenTabsLabel(count: number): string {
  return oneOrMany(count, "1 more tab", `${count} more tabs`);
}

/**
 * How the strip's tabs share a room their names do not all fit, as a browser's tabs do: the tabs
 * other than the open one give up room evenly, the longest cut first, each to at most `most`, never
 * below `least`, where a name still says something; the open one keeps its whole name. Only where
 * even that does not fit do they fold to their icons (`fold`). Weighed with every name whole,
 * however the tabs are drawn now, so a cut or a fold never undoes itself on the next measure.
 */
export function tabsFit(input: {
  /** Each tab's width with its whole name. */
  readonly widths: ReadonlyArray<number>;
  /** The open tab's place among them; -1 for none. */
  readonly open: number;
  /** The width the tabs have beside the strip's action. */
  readonly room: number;
  /** The narrowest a tab other than the open one is cut to: its icon and a few letters. */
  readonly least: number;
}): { readonly fold: boolean; readonly most: number | null } {
  const whole = input.widths.reduce((sum, width) => sum + width, 0);
  // A pixel of rounding is not an overflow: layout boxes land on fractions.
  if (input.widths.length === 0 || whole <= input.room + 1) return { fold: false, most: null };
  const others = input.widths.filter((_, index) => index !== input.open).toSorted((a, b) => a - b);
  const room = input.room - (input.widths[input.open] ?? 0);
  /** What the others take, each cut to at most `most`. */
  const cut = (most: number) => others.reduce((sum, width) => sum + Math.min(width, most), 0);
  if (others.length === 0 || cut(input.least) > room + 1) return { fold: true, most: null };
  // The widest cut that fits: the narrow ones whole, the rest sharing what is left evenly.
  let left = room + 1;
  for (const [index, width] of others.entries()) {
    const share = left / (others.length - index);
    if (width > share) return { fold: false, most: Math.max(input.least, Math.floor(share)) };
    left -= width;
  }
  return { fold: false, most: null };
}

/** The rooms the strip sets aside, in pixels: each follows the interface size. */
export function stripRooms(drawn: {
  /** One rem, the interface size. */
  readonly rem: number;
  /** The scrolling viewport's computed style: its scroll padding is what its faded edges take. */
  readonly viewport: { readonly scrollPaddingLeft: string; readonly scrollPaddingRight: string };
}) {
  const fade = (padding: string) => Number.parseFloat(padding) || 0;
  return {
    /** The faded edges, both together. */
    fades: fade(drawn.viewport.scrollPaddingLeft) + fade(drawn.viewport.scrollPaddingRight),
    /** Between two tabs, and around them on their ground (`gap-0.75`, `p-0.75`). */
    tabGap: drawn.rem * 0.1875,
    /** Between the strip's list and its action (`gap-1`). */
    stripGap: drawn.rem * 0.25,
    /** The "N more" menu folded to its chevron (`icon-sm`). */
    moreFolded: drawn.rem * 1.75,
    /**
     * The narrowest a tab beside the open one is cut to: its icon and five or six letters of its
     * name (`tabsFit`).
     */
    cutLeast: drawn.rem * 5,
    /** The widest a tab stands, its name cut past it (`max-w-52`). */
    tabMost: drawn.rem * 13,
  };
}

/**
 * Whether the strip shows the open tab alone, the others all in its "N more" menu: once they are
 * folded and the open tab's whole name, with the strip's faded edges on both sides, no longer fits
 * beside the menu. Weighed with the menu's words, so standing alone never unsettles it.
 */
export function tabsAlone(input: {
  /** The others are folded to their icons already (`tabsFit`). */
  readonly folds: boolean;
  /** The open tab's width with its whole name. */
  readonly open: number;
  /** The width the tabs have beside the strip's action and the menu with its words. */
  readonly room: number;
  /** What the strip's faded edges take, both together. */
  readonly fades: number;
}): boolean {
  return input.folds && input.open + input.fades > input.room + 1;
}
