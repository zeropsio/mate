import { createContext } from "react";

/**
 * Goes down to the conversation's newest turn, as its scroll-to-end press does: a card whose Mate
 * is changing it says so with Latest, which goes to the turn doing it. `null` outside a timeline.
 */
export const JumpToLatestContext = createContext<(() => void) | null>(null);
