import { formatShortTimestamp } from "~/timestampFormat";

/** Time on the ladder's version lines, in the reader's local time. */
export function addressTime(at: string | undefined, prefix = ""): string | undefined {
  const formatted = at === undefined ? "" : formatShortTimestamp(at, "24-hour");
  return formatted.length === 0 ? undefined : prefix + formatted.padStart(5, "0");
}
