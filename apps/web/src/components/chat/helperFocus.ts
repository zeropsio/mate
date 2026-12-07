/**
 * The conversation and destination a Helpers press opens. Each press gets a
 * new number so the same card or group can be brought back into view.
 */
import { useSyncExternalStore } from "react";
import type { HelperTarget } from "./helperGroups.logic";

interface HelperFocus {
  readonly threadKey: string;
  readonly target: HelperTarget;
  readonly at: number;
}

let focus: HelperFocus | null = null;
let asks = 0;
/** The newest ask a panel already opened: never opened again on a later opening. */
let answered = 0;
const listeners = new Set<() => void>();

export function showHelpers(threadKey: string, target: HelperTarget): void {
  asks += 1;
  focus = { threadKey, target, at: asks };
  for (const listener of listeners) listener();
}

/** The newest ask a panel opened on. */
export function answeredHelperAsk(): number {
  return answered;
}

/** A panel opened on this ask: the next panel opens as the person leaves it. */
export function answerHelperAsk(at: number): void {
  answered = Math.max(answered, at);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The last destination asked for in this conversation. */
export function useHelperFocus(threadKey: string | null): HelperFocus | null {
  return useSyncExternalStore(
    subscribe,
    () => (focus !== null && focus.threadKey === threadKey ? focus : null),
    () => null,
  );
}
