/**
 * A place's confirm holds its press until the place's row shows the run (Karel, 12-20 14:07: "Po
 * tom přidání produkce strašně dlouho trvalo, než se tady objevilo"). HQ answers the start before
 * its navigation push brings the operation, and the row is drawn from that push alone: closed at
 * the answer, the row said nothing for that while. Held, the press says *Adding…* until the row
 * says *Being created*, then the confirm closes. A push that never comes lets go after `ms`, so the
 * confirm never hangs on it.
 *
 * @module components/zerops/place/useHeldUntilShown
 */
import { useEffect, useState } from "react";

/** How long a taken press waits for its row: past it, the confirm closes without it. */
export const SHOWN_WITHIN_MS = 10_000;

/** `true` while a taken press waits for its row to show it, at most `ms`. */
export function useHeldUntilShown(taken: boolean, shown: boolean, ms = SHOWN_WITHIN_MS): boolean {
  const waiting = taken && !shown;
  const [lapsed, setLapsed] = useState(false);
  // Each new wait starts unlapsed: reset as the render sees it start, never in the effect.
  const [wasWaiting, setWasWaiting] = useState(waiting);
  if (waiting !== wasWaiting) {
    setWasWaiting(waiting);
    if (waiting) setLapsed(false);
  }
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLapsed(true), ms);
    return () => clearTimeout(timer);
  }, [waiting, ms]);
  return waiting && !lapsed;
}
