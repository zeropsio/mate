/**
 * How many pages a turn's reply shows of the Mate's designs, as its sheets stand (`sheetsOf`): told
 * by the sheets, read by the turn's own line, so the count in the line is the count under it.
 */
import { create } from "zustand";

interface ShownPages {
  /** By turn, each design's pages shown. */
  readonly pages: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly tell: (turn: string, design: string, count: number) => void;
}

const shownPages = create<ShownPages>()((set) => ({
  pages: {},
  tell: (turn, design, count) =>
    set((state) =>
      state.pages[turn]?.[design] === count
        ? state
        : { pages: { ...state.pages, [turn]: { ...state.pages[turn], [design]: count } } },
    ),
}));

export const tellShownPages = (turn: string, design: string, count: number): void =>
  shownPages.getState().tell(turn, design, count);

/** The pages a turn's reply shows, over its designs; null until its sheets have said. */
export function useShownPages(turn: string | null | undefined): number | null {
  return shownPages((state) => {
    const told = turn == null ? undefined : state.pages[turn];
    return told === undefined ? null : Object.values(told).reduce((sum, each) => sum + each, 0);
  });
}
