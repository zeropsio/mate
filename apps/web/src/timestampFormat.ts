import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  clockRangeWords,
  clockWords,
  dayWords,
  type HourClock,
  localeClock,
} from "@t3tools/shared/dateWords";
import { compactAgoParts } from "@t3tools/shared/timeWords";

/** The browser's own clock, which the "locale" setting follows. */
const hostClock = localeClock(undefined);

/** The clock a time of day is said on for this person's setting (`useHourClock` reads it). */
export const personClock = (timestampFormat: TimestampFormat): HourClock =>
  timestampFormat === "locale" ? hostClock : timestampFormat;

function parseTimestampDate(isoDate: string): Date | null {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatTimestamp(isoDate: string, timestampFormat: TimestampFormat): string {
  return clockWords(isoDate, "timeSeconds", personClock(timestampFormat));
}

function ordinalSuffix(day: number): string {
  const lastTwo = day % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return "th";
  switch (day % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
}

/**
 * Long-form tooltip label, e.g. `12:04, 4th June`.
 * Renders the wall-clock time without seconds followed by the ordinal day and month name.
 */
export function formatChatTimestampTooltip(
  isoDate: string,
  timestampFormat: TimestampFormat,
): string {
  const date = parseTimestampDate(isoDate);
  if (!date) return "";
  const time = formatShortTimestamp(isoDate, timestampFormat);
  const day = date.getDate();
  const month = dayWords(date, "month");
  const year = date.getFullYear();
  return `${time}, ${day}${ordinalSuffix(day)} ${month} ${year}`;
}

export function formatShortTimestamp(isoDate: string, timestampFormat: TimestampFormat): string {
  return clockWords(isoDate, "time", personClock(timestampFormat));
}

/** "Sep 24", or "Sep 24, 2025" once the calendar year differs from now's. */
const shortDay = (date: Date, now: Date): string =>
  dayWords(date, date.getFullYear() === now.getFullYear() ? "day" : "dayYear");

/** A day as it heads what happened on it: "Today", "Yesterday", "Wednesday, Sep 24", "Sep 24, 2025". */
export function formatDayHeading(iso: string, nowMs: number = Date.now()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date(nowMs);
  const startOf = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return dayWords(date, "weekdayDay");
  return shortDay(date, now);
}

/**
 * The conversation's one clock: today `9:14 PM`, the day before `Yesterday
 * 9:14 PM`, older `Sep 24 9:14 PM` (locale order), with the year once the
 * calendar year differs. Boundaries are local calendar days, not 24-hour
 * windows.
 */
export function formatDayAwareTimestamp(
  isoDate: string,
  timestampFormat: TimestampFormat,
  nowMs: number = Date.now(),
  /** `within` a sentence ("since yesterday 8:45 PM"), its day word in lower case. */
  place: "alone" | "within" = "alone",
): string {
  const date = parseTimestampDate(isoDate);
  if (!date) return "";
  const time = formatShortTimestamp(isoDate, timestampFormat);

  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMessageDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  // Round so DST-shifted 23/25 hour days still count as whole days.
  const dayDiff = Math.round((startOfToday - startOfMessageDay) / 86_400_000);

  if (dayDiff <= 0) return time;
  if (dayDiff === 1) return `${place === "within" ? "yesterday" : "Yesterday"} ${time}`;
  return `${shortDay(date, now)} ${time}`;
}

/**
 * When a release went out, the one way every place and release says it: today `Today 10:19`, an
 * earlier day `Dec 17`, with the year once the calendar year differs (`Dec 17, 2025`).
 */
export function formatReleaseMoment(
  isoDate: string,
  timestampFormat: TimestampFormat,
  nowMs: number = Date.now(),
): string {
  const date = parseTimestampDate(isoDate);
  if (!date) return "";
  const now = new Date(nowMs);
  return date.toDateString() === now.toDateString()
    ? `Today ${formatShortTimestamp(isoDate, timestampFormat)}`
    : shortDay(date, now);
}

/**
 * The forward-looking counterpart of {@link formatDayAwareTimestamp} for an
 * instant that has not happened yet (a usage-limit reset): today `12:34 PM`,
 * tomorrow `tomorrow at 12:34 PM`, later `8/13 12:34 PM`.
 */
export function formatUpcomingTimestamp(
  isoDate: string,
  timestampFormat: TimestampFormat,
  nowMs: number = Date.now(),
): string {
  const date = parseTimestampDate(isoDate);
  if (!date) return "";
  const time = formatShortTimestamp(isoDate, timestampFormat);

  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTargetDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfTargetDay - startOfToday) / 86_400_000);

  if (dayDiff <= 0) return time;
  if (dayDiff === 1) return `tomorrow at ${time}`;
  return `${shortDay(date, now)} ${time}`;
}

/** A coming moment as a sentence says it: "at 1:00 PM", "tomorrow at 1:00 PM", "on Oct 12 1:00 PM". */
export function spokenUpcomingTimestamp(
  isoDate: string,
  timestampFormat: TimestampFormat,
  nowMs: number = Date.now(),
): string {
  const stamp = formatUpcomingTimestamp(isoDate, timestampFormat, nowMs);
  return stamp.startsWith("tomorrow ") ? stamp : /^\d/.test(stamp) ? `at ${stamp}` : `on ${stamp}`;
}

/** A past moment as a sentence says it: "at 2:14 PM", "yesterday at 2:14 PM", "on Dec 17 at 2:14 PM". */
export function spokenPastTimestamp(
  isoDate: string,
  timestampFormat: TimestampFormat,
  nowMs: number = Date.now(),
): string {
  const time = formatShortTimestamp(isoDate, timestampFormat);
  const day = formatDayAwareTimestamp(isoDate, timestampFormat, nowMs, "within")
    .slice(0, -time.length)
    .trim();
  return `${day === "" || day === "yesterday" ? day : `on ${day}`} at ${time}`.trim();
}

/** A span on the clock: "12:31 – 1:05 PM" within a day, "Oct 11, 12:31 PM – Oct 12, 1:05 PM" across. */
export function formatTimeRange(
  fromIso: string,
  toIso: string,
  timestampFormat: TimestampFormat,
): string {
  return clockRangeWords(fromIso, toIso, personClock(timestampFormat));
}

type RelativeTimeState =
  | { status: "missing" }
  | { status: "invalid" }
  | { status: "relative"; value: string; suffix: string | null };

export function getRelativeTimeState(isoDate: string | null): RelativeTimeState {
  if (!isoDate) return { status: "missing" };
  const relative = compactAgoParts(isoDate, Date.now());
  if (!relative) return { status: "invalid" };
  return { status: "relative", ...relative };
}
