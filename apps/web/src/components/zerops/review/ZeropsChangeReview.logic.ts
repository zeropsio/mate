/** How a change's sheet lays out: its version times, which folds and files start open. */

import { clockWords, dayWords, type HourClock } from "@t3tools/shared/dateWords";

export function versionTime(at: string, now: number, clock: HourClock): string {
  const time = new Date(at);
  const today = new Date(now);
  if (time.toDateString() === today.toDateString())
    return `today ${clockWords(time, "time", clock)}`;
  today.setDate(today.getDate() - 1);
  return time.toDateString() === today.toDateString()
    ? `yesterday ${clockWords(time, "time", clock)}`
    : dayWords(time, "day");
}

/** How many files a wide sheet opens on their diff at most: Now beside them stays the point. */
const WIDE_OPEN_FILES = 2;

/**
 * Which of a change sheet's files start open on their diff: wide, the first two that change lines
 * of their own (a new file is all additions, its diff no change to read); opened from its Description press
 * beside the conversation, its first file; a change of one file, that file; otherwise none.
 */
export function sheetFilesOpen(facts: {
  readonly wide: boolean;
  readonly fromWhatChanged: boolean;
  readonly files: ReadonlyArray<{ readonly path: string; readonly deletions: number }>;
}): ReadonlyArray<string> {
  if (facts.wide)
    return facts.files
      .filter((file) => file.deletions > 0)
      .slice(0, WIDE_OPEN_FILES)
      .map((file) => file.path);
  // A change of one file is its diff: it stands open.
  return facts.fromWhatChanged || facts.files.length === 1
    ? facts.files.slice(0, 1).map((file) => file.path)
    : [];
}
