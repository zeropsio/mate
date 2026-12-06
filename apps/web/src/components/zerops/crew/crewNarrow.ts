import { createContext, useContext } from "react";

/**
 * The Crew tab narrower than 512 px (a 1280 window, or a panel dragged narrow): its seats draw at 32
 * and keep their + seats for a wider tab, and its presses step down a size (P101).
 */
export const CREW_NARROW_BELOW_PX = 512;

export const CrewNarrow = createContext(false);

export function useCrewNarrow(): boolean {
  return useContext(CrewNarrow);
}
