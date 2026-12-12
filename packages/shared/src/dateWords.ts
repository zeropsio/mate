// @effect-diagnostics globalDate:off -- the one owner of date words reads instants as JS Dates for Intl.
import type { TimestampFormat } from "@t3tools/contracts/settings";

/**
 * Every date and time a person reads is put into words here, and nowhere else: one formatter per
 * shape, cached, in English (the sentences around it are English), on the person's clock. A time
 * of day cannot be said without a clock, so no surface can fix its own 12 or 24 hours; the web
 * passes the person's setting (`timestampFormat`), and "locale" follows the host's own clock.
 * Calendar arithmetic in a time zone reads its parts here too (`zoneParts`, `zoneDay`).
 */

/** The clock a time of day is said on: the person's setting. */
export type HourClock = TimestampFormat;

type Instant = number | string | Date;

/** A day without its time: "Dec 9", "Dec 9, 2025", "Wednesday, Sep 24", "Sat 18 Oct", "December", "Dec". */
export type DayShape =
  | "day"
  | "dayYear"
  | "weekdayDay"
  | "weekdayDayMonth"
  | "month"
  | "monthShort";

/**
 * A moment with its time of day: "9:14 PM", "9:14:05 PM", "Dec 9, 9:14 PM", "Sat, Dec 9, 9:14 PM",
 * "Dec 9, 2025, 9:14 PM", an hour "2 PM", the hour with its zone "2 PM EST", and "Aug 11, 2:37 PM UTC".
 */
export type ClockShape =
  | "time"
  | "timeSeconds"
  | "dayTime"
  | "weekdayDayTime"
  | "dayYearTime"
  | "hour"
  | "hourZone"
  | "dayTimeZone";

const WORDS_LOCALE = "en-US";

const DAY_OPTIONS: Record<DayShape, Intl.DateTimeFormatOptions> = {
  day: { month: "short", day: "numeric" },
  dayYear: { month: "short", day: "numeric", year: "numeric" },
  weekdayDay: { weekday: "long", month: "short", day: "numeric" },
  weekdayDayMonth: { weekday: "short", month: "short", day: "numeric" },
  month: { month: "long" },
  monthShort: { month: "short" },
};

const TIME: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
const CLOCK_OPTIONS: Record<ClockShape, Intl.DateTimeFormatOptions> = {
  time: TIME,
  timeSeconds: { ...TIME, second: "2-digit" },
  dayTime: { month: "short", day: "numeric", ...TIME },
  weekdayDayTime: { weekday: "short", month: "short", day: "numeric", ...TIME },
  dayYearTime: { month: "short", day: "numeric", year: "numeric", ...TIME },
  hour: { hour: "numeric" },
  hourZone: { hour: "numeric", timeZoneName: "short" },
  dayTimeZone: { month: "short", day: "numeric", ...TIME, timeZoneName: "short" },
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(
  key: string,
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const cached = formatters.get(key);
  if (cached !== undefined) return cached;
  const made = new Intl.DateTimeFormat(locale, options);
  // Zones come from people's settings: a bounded cache, never one that grows with them.
  if (formatters.size >= 64) formatters.clear();
  formatters.set(key, made);
  return made;
}

function instantOf(at: Instant): Date | null {
  const date = at instanceof Date ? at : new Date(at);
  return Number.isNaN(date.getTime()) ? null : date;
}

const zoned = (timeZone: string | undefined): Intl.DateTimeFormatOptions =>
  timeZone === undefined ? {} : { timeZone };

/** A tag the runtime can format in, or undefined: a host's locale the runtime cannot read falls back. */
export function knownLocale(tag: string | null | undefined): string | undefined {
  const trimmed = tag?.trim();
  if (!trimmed) return undefined;
  try {
    Intl.DateTimeFormat.supportedLocalesOf([trimmed]);
    return trimmed;
  } catch {
    return undefined;
  }
}

/** The clock a locale reads time on; the runtime's own where none is named. */
export function localeClock(locale?: string): "12-hour" | "24-hour" {
  const cycle = formatter(`cycle|${locale ?? ""}`, locale, { hour: "numeric" }).resolvedOptions()
    .hourCycle;
  return cycle === "h11" || cycle === "h12" ? "12-hour" : "24-hour";
}

/** The zone of the person at this runtime; UTC where it cannot tell. */
export function hostTimeZone(): string {
  try {
    return formatter("zone", undefined, {}).resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** A day in words ("Dec 9"); "" for a moment that is not one. In `timeZone` where given. */
export function dayWords(at: Instant, shape: DayShape, timeZone?: string): string {
  const date = instantOf(at);
  if (date === null) return "";
  const format = formatter(`day|${shape}|${timeZone ?? ""}`, WORDS_LOCALE, {
    ...DAY_OPTIONS[shape],
    ...zoned(timeZone),
  });
  if (shape !== "weekdayDayMonth") return format.format(date);
  const parts = format.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

function clockFormatter(
  shape: ClockShape,
  clock: HourClock,
  timeZone: string | undefined,
): Intl.DateTimeFormat {
  const hours = clock === "locale" ? localeClock() : clock;
  return formatter(`clock|${shape}|${hours}|${timeZone ?? ""}`, WORDS_LOCALE, {
    ...CLOCK_OPTIONS[shape],
    hourCycle: hours === "12-hour" ? "h12" : "h23",
    ...zoned(timeZone),
  });
}

/** A moment with its time of day, on the person's clock ("9:14 PM" or "21:14"); "" for none. */
export function clockWords(
  at: Instant,
  shape: ClockShape,
  clock: HourClock,
  timeZone?: string,
): string {
  const date = instantOf(at);
  return date === null ? "" : clockFormatter(shape, clock, timeZone).format(date);
}

/** A span on the clock: "12:31 – 1:05 PM" within a day, "Oct 11, 12:31 PM – Oct 12, 1:05 PM" across. */
export function clockRangeWords(from: Instant, to: Instant, clock: HourClock): string {
  const start = instantOf(from);
  const end = instantOf(to);
  if (start === null || end === null) return "";
  const [first, last] = end < start ? [end, start] : [start, end];
  const shape = first.toDateString() === last.toDateString() ? "time" : "dayTime";
  // The range's thin spaces read as plain ones in a line of words.
  return clockFormatter(shape, clock, undefined).formatRange(first, last).replaceAll("\u2009", " ");
}

/** A moment's wall-clock parts in a time zone, for calendar arithmetic; throws for an unknown zone. */
export interface ZoneParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

export function zoneParts(at: number, timeZone: string): ZoneParts {
  const parts = formatter(`parts|${timeZone}`, "en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(at);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

/** A moment's wall clock in a time zone read as if it were UTC, to the second: offsets come from it. */
export function zoneWall(at: number, timeZone: string): number {
  const wall = zoneParts(at, timeZone);
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
}

/** The calendar day a moment falls on in a time zone, "2026-12-09"; throws for an unknown zone. */
/** Whether two instants fall on the same calendar day in a zone (the host's by default). */
export function sameDay(left: Instant, right: Instant, timeZone: string = hostTimeZone()): boolean {
  const from = instantOf(left);
  const to = instantOf(right);
  return from !== null && to !== null && zoneDay(from, timeZone) === zoneDay(to, timeZone);
}

export function zoneDay(at: number | Date, timeZone: string): string {
  return formatter(`zoneDay|${timeZone}`, "en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}
