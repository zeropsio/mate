import type { TimestampFormat } from "@t3tools/contracts/settings";

import { formatDayAwareTimestamp } from "~/timestampFormat";

/** The moment on place and version lines, on the reader's clock as cards and sheets show it. */
export function addressTime(timestampFormat: TimestampFormat, nowMs?: number) {
  return (at: string | undefined, prefix = ""): string | undefined => {
    const formatted = at === undefined ? "" : formatDayAwareTimestamp(at, timestampFormat, nowMs);
    return formatted.length === 0 ? undefined : prefix + formatted;
  };
}
