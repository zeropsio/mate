/**
 * What the person asked to see in Helpers, per conversation. A press is a new
 * ask each time (`at`), so pressing the same row brings its destination back into view.
 */
import { useSyncExternalStore } from "react";

interface HelperFocus {
  readonly threadKey: string;
  readonly helperId: string | null;
  readonly rowId: string | null;
  readonly at: number;
}

let focus: HelperFocus | null = null;
let asks = 0;
/** The newest ask a panel already opened: never opened again on a later opening. */
let answered = 0;
const listeners = new Set<() => void>();

export function showHelper(threadKey: string, helperId: string | null, rowId = helperId): void {
  asks += 1;
  focus = { threadKey, helperId, rowId, at: asks };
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

/** The last helper asked for in this conversation; null when none was. */
export function useHelperFocus(threadKey: string | null): HelperFocus | null {
  const current = useSyncExternalStore(
    subscribe,
    () => focus,
    () => null,
  );
  return current !== null && current.threadKey === threadKey ? current : null;
}
