/**
 * Whether the Mate's list was read since an approval, so an Add it does not hold never reached it:
 * the one rule a proposal's card and its row in Tools both say it by.
 */
import { useEffect, useState } from "react";

/** How long after its approval an Add is surely at the Mate, if it left the tab at all. */
const ADD_REACHES_MS = 5_000;

export function useAddReadSince(
  /** When the approval HQ holds with no end was made; `null` where none waits. */
  approvedAt: string | null,
  mcp: {
    readonly state: {
      readonly list: { readonly adds?: unknown } | null;
      readonly busy: boolean;
      readonly error: string | null;
    };
    readonly refresh: () => void;
  },
): boolean {
  const { refresh, state } = mcp;
  // The Mate keeps each Add and how it ended; its list answers once an Add running now has ended.
  const keepsAdds = state.list?.adds !== undefined;
  const [readFor, setReadFor] = useState<string | null>(null);
  useEffect(() => {
    if (!keepsAdds || approvedAt === null || readFor === approvedAt) return;
    // Another screen may hear of the approval before the Mate has its Add.
    // At most that long, whatever the clock that wrote the approval says.
    const left = Date.parse(approvedAt) + ADD_REACHES_MS - Date.now();
    const wait = Math.min(ADD_REACHES_MS, Math.max(0, left));
    const timer = window.setTimeout(() => {
      refresh();
      setReadFor(approvedAt);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [approvedAt, keepsAdds, readFor, refresh]);
  // Once that read answered, a later read of the same list takes nothing back.
  const [answeredFor, setAnsweredFor] = useState<string | null>(null);
  const answered =
    approvedAt !== null && readFor === approvedAt && !state.busy && state.error === null;
  if (answered && answeredFor !== approvedAt) setAnsweredFor(approvedAt);
  return approvedAt !== null && answeredFor === approvedAt;
}
