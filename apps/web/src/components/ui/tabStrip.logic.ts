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
 * Whether the strip folds every tab but the open one to its icon: once the tabs with their names,
 * side by side, outgrow its room. Weighed with every name shown, whether folded now or not, so
 * folding never unfolds the strip again on the next measure.
 */
export function tabsCompact(input: {
  /** Each tab's width with its name shown. */
  readonly widths: ReadonlyArray<number>;
  /** The width the tabs have beside the strip's action. */
  readonly room: number;
}): boolean {
  if (input.widths.length === 0) return false;
  const named = input.widths.reduce((sum, width) => sum + width, 0);
  // A pixel of rounding is not an overflow: layout boxes land on fractions.
  return named > input.room + 1;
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
  };
}

/**
 * Whether the strip shows the open tab alone, the others all in its "N more" menu: once they are
 * folded and the open tab's whole name, with the strip's faded edges on both sides, no longer fits
 * beside the menu. Weighed with the menu's words, so standing alone never unsettles it.
 */
export function tabsAlone(input: {
  /** The others are folded to their icons already (`tabsCompact`). */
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
