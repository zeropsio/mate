/**
 * The conversation a run card's design row and design names belong to: what they open the Design
 * tab in, and whose Mate's designs they read.
 */
import { use } from "react";

import { TimelineRowCtx } from "../../../chat/timelineContext";

export function useTurnThread() {
  return use(TimelineRowCtx)?.threadRef ?? null;
}

/** The conversation, as the design row takes it. */
export type TurnThread = NonNullable<ReturnType<typeof useTurnThread>>;
