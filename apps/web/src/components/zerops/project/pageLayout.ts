/** Layout shared by Settings sections and production setup cards. */
/** One section: its label hugging its card. */
export const PAGE_GROUP = "grid min-w-0 gap-2";

/**
 * Going live's hero, and production's where it runs outside Mate: a mark, what it means, its one
 * verb. On a phone it says itself across the card, its door under its words.
 */
export const HERO =
  "flex min-w-0 items-center gap-4.5 p-5 max-sm:grid max-sm:grid-cols-[40px_minmax(0,1fr)] max-sm:gap-x-3.5 max-sm:gap-y-3 max-sm:p-4";
export const HERO_ICON =
  "flex size-10 flex-none items-center justify-center rounded-control max-sm:self-start";
export const HERO_TEXT = "grid min-w-0 flex-1 gap-1";
export const HERO_TITLE = "text-emphasis leading-5.5 font-semibold text-foreground";
export const HERO_WHY = "text-body text-pretty text-muted-foreground";
