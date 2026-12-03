import { formatWorkTime } from "./work/workTime";

/** Time on the ladder's version lines, in the reader's local time. */
export function addressTime(at: string | undefined, prefix = ""): string | undefined {
  const formatted = at === undefined ? "" : formatWorkTime(at);
  return formatted.length === 0 ? undefined : prefix + formatted;
}
