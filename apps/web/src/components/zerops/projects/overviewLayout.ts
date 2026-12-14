/**
 * The overview's list of project cards: one under another, each as wide as the page and as tall as
 * what it holds; the page scrolls them (the owner, 2026-12-14: "It's horizontal list. Make it
 * vertical."). A phone shows the same list, one card under the next.
 */
export const LIST = "flex flex-col gap-4 max-sm:gap-3";

/** A card in the list: as tall as it holds. */
export const LIST_CARD = "flex min-w-0 rounded-sheet";

/** A card's own room, inside its sheet. */
export const CARD_ROOM = "flex w-full flex-col px-3 pt-4.5 pb-2.5";

/** The overview's filter: quiet tabs under its title; a finger's touch reaches 44 px. */
export const FILTERS =
  "-mt-1.5 flex flex-wrap gap-1 pointer-coarse:*:relative pointer-coarse:*:after:absolute pointer-coarse:*:after:inset-x-0 pointer-coarse:*:after:-inset-y-2";
