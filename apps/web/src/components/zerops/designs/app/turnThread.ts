/**
 * The conversation a run card's design row and design names belong to: what they open the Design
 * tab in, and whose Mate's designs they read.
 */
import { createContext, use } from "react";

import { TimelineRowCtx } from "../../../chat/timelineContext";

export function useTurnThread() {
  return use(TimelineRowCtx)?.threadRef ?? null;
}

/**
 * The app's one part in this conversation, where it has exactly one: what a reply's Build this
 * names as the page's service. Null where there are none or several.
 */
export const TurnAppServiceContext = createContext<string | null>(null);

/** The conversation, as the design row takes it. */
export type TurnThread = NonNullable<ReturnType<typeof useTurnThread>>;
