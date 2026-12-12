const SECOND = 1_000;
import { oneOrMany } from "./listWords.ts";
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const JUST_NOW = "just now";

const MINUTE_WORDS = { ms: MINUTE, short: "m", name: "minute", article: "a" };
const HOUR_WORDS = { ms: HOUR, short: "h", name: "hour", article: "an" };
const DAY_WORDS = { ms: DAY, short: "d", name: "day", article: "a" };
const WEEK_WORDS = { ms: 7 * DAY, name: "week", article: "a" };
const MONTH_WORDS = { ms: 30 * DAY, name: "month", article: "a" };
const YEAR_WORDS = { ms: 365 * DAY, name: "year", article: "a" };

function ageAt(at: string | null | undefined, now: number): number | undefined {
  if (at == null) return undefined;
  const age = now - Date.parse(at);
  return Number.isFinite(age) ? age : undefined;
}

function compactUnit(elapsed: number) {
  if (elapsed < MINUTE) return undefined;
  if (elapsed < HOUR) return MINUTE_WORDS;
  if (elapsed < DAY) return HOUR_WORDS;
  return DAY_WORDS;
}

function sentenceUnit(elapsed: number) {
  if (elapsed >= 730 * DAY) return YEAR_WORDS;
  if (elapsed >= 60 * DAY) return MONTH_WORDS;
  if (elapsed >= 14 * DAY) return WEEK_WORDS;
  return compactUnit(elapsed);
}

/** Parts for surfaces that style the count separately from its suffix. */
export function compactAgoParts(
  at: string | null | undefined,
  now: number,
): { readonly value: string; readonly suffix: "ago" | null } | undefined {
  const age = ageAt(at, now);
  if (age === undefined) return undefined;
  const unit = compactUnit(age);
  return unit === undefined
    ? { value: JUST_NOW, suffix: null }
    : { value: `${Math.floor(age / unit.ms)}${unit.short}`, suffix: "ago" };
}

type AgoStyle =
  | { style: "compact" }
  | { style: "bare" }
  | { style: "sentence"; future?: "relative" };

/**
 * Relative to the caller's clock. Dates of past events may be ahead because of clock skew.
 * Bare is compact without its "ago", for a column of ages: "now", "4m", "3h", "2d".
 */
export function agoWords(
  at: string | null | undefined,
  now: number,
  options: AgoStyle,
): string | undefined {
  if (options.style === "compact" || options.style === "bare") {
    const parts = compactAgoParts(at, now);
    if (parts === undefined) return undefined;
    if (options.style === "bare") return parts.suffix === null ? "now" : parts.value;
    return parts.suffix === null ? parts.value : `${parts.value} ${parts.suffix}`;
  }

  const age = ageAt(at, now);
  if (age === undefined) return undefined;
  const future = options.future === "relative" && age < 0;
  const distance = future ? -age : age;
  const unit = sentenceUnit(distance);
  if (unit === undefined) return JUST_NOW;
  const count = Math.floor(distance / unit.ms);
  if (unit === DAY_WORDS && count === 1) return future ? "tomorrow" : "yesterday";
  const amount = oneOrMany(count, `${unit.article} ${unit.name}`, `${count} ${unit.name}s`);
  return future ? `in ${amount}` : `${amount} ago`;
}

type ClockStyle = { style: "clock"; notation?: "units" };
type CompactStyle = { style: "compact"; precision: "millisecond" | "minute" };
type WholeSecondsStyle = { style: "compact"; precision?: never };

/** The clock pads its smaller unit. Compact durations omit seconds from ten minutes on by default. */
export function elapsedWords(ms: number, options: ClockStyle | CompactStyle): string;
export function elapsedWords(
  ms: number | undefined,
  options: WholeSecondsStyle,
): string | undefined;
export function elapsedWords(
  ms: number | undefined,
  options: ClockStyle | CompactStyle | WholeSecondsStyle,
): string | undefined {
  if (ms === undefined) return undefined;
  const precision = options.style === "compact" ? (options.precision ?? "second") : undefined;
  if (precision === "second" && (!Number.isFinite(ms) || ms < SECOND)) return undefined;
  if (precision === "millisecond") {
    if (!Number.isFinite(ms) || ms < 0) return "0ms";
    if (ms < SECOND) return `${Math.max(1, Math.round(ms))}ms`;
    if (ms < 10 * SECOND) {
      const tenths = Math.round(ms / 100) / 10;
      return tenths >= 10 ? "10s" : `${tenths.toFixed(1)}s`;
    }
    if (ms < MINUTE) return `${Math.round(ms / SECOND)}s`;
  }

  const roundedSeconds =
    precision === "millisecond" ? Math.round(ms / SECOND) : Math.floor(ms / SECOND);
  const totalSeconds = Math.max(0, roundedSeconds);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const seconds = totalSeconds % 60;

  if (options.style === "clock") {
    if (totalMinutes >= 60) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
    if (options.notation === "units") {
      return totalMinutes === 0
        ? `${seconds}s`
        : `${minutes}m ${String(seconds).padStart(2, "0")}s`;
    }
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  if (precision === "minute") {
    if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
    return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  }

  if (totalMinutes === 0) return `${seconds}s`;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 && (precision === "millisecond" || totalMinutes < 10)) parts.push(`${seconds}s`);
  return parts.join(" ");
}
