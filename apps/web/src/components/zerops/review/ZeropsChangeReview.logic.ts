/** How a change's sheet lays out: its version times, which folds and files start open. */

import type { HqChangeMetadata } from "@t3tools/client-runtime/data";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import { clockWords, dayWords, type HourClock } from "@t3tools/shared/dateWords";

export function changeReadReason(read: Exclude<HqChangeMetadata, { kind: "read" }>) {
  if (read.kind === "reading") return undefined;
  if (read.kind === "gone") return hqRefusalWords({ code: "change_not_found", reason: undefined });
  return read.reason.trim() || "No answer right now.";
}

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

/** The most files a sheet opens its list on: more would bury its checks and versions under them. */
const FILES_OPEN_MOST = 20;

/**
 * Which of a change sheet's folds start open: the Description beside the conversation (never wide),
 * and a Draft's Files, which its reader tries before Accept, while they are known and few (`files`:
 * none where HQ recorded none); while the sheet walks several changes both start closed, so each
 * reads by its Now first.
 */
export function sheetFoldsOpen(facts: {
  readonly draft: boolean;
  readonly files: number | undefined;
  readonly walking: boolean;
}): {
  readonly whatChanged: boolean;
  readonly files: boolean;
} {
  return {
    whatChanged: !facts.walking,
    files:
      facts.draft && !facts.walking && facts.files !== undefined && facts.files <= FILES_OPEN_MOST,
  };
}

/** How many files a wide sheet opens on their diff at most: Now beside them stays the point. */
const WIDE_OPEN_FILES = 2;

/**
 * Which of a change sheet's files start open on their diff: wide, the first two that change lines
 * of their own (a new file is all additions, its diff no change to read); opened from its Description press
 * beside the conversation, its first file; otherwise none.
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
  return facts.fromWhatChanged ? facts.files.slice(0, 1).map((file) => file.path) : [];
}
