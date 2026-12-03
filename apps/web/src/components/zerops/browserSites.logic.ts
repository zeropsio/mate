import { formatDayAwareTimestamp } from "~/timestampFormat";

/** Time on the ladder's version lines, in the reader's local time. */
export function addressTime(
  at: string | undefined,
  prefix = "",
  nowMs?: number,
): string | undefined {
  const formatted = at === undefined ? "" : formatDayAwareTimestamp(at, "24-hour", nowMs);
  return formatted.length === 0 ? undefined : prefix + formatted;
}
