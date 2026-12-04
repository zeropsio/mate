const workClock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const workDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const workYear = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function formatWorkTime(at: string, nowMs = Date.now()): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  const time = workClock.format(date);
  const now = new Date(nowMs);
  if (date.toDateString() === now.toDateString()) return time;
  const day = date.getFullYear() === now.getFullYear() ? workDay : workYear;
  return `${day.format(date)}, ${time}`;
}

export function workMoment(
  at: string | undefined,
  prefix = "",
  nowMs?: number,
): string | undefined {
  const moment = at === undefined ? "" : formatWorkTime(at, nowMs);
  return moment === "" ? undefined : prefix + moment;
}

export function shortAge(fromIso: string | null, nowMs = Date.now()): string {
  const from = fromIso === null ? Number.NaN : Date.parse(fromIso);
  if (!Number.isFinite(from)) return "—";
  const minutes = Math.max(0, Math.floor((nowMs - from) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${String(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h`;
  const days = Math.floor(hours / 24);
  return days < 8 ? `${days}d` : workDay.format(from);
}

export function workElapsed(since: string, nowMs = Date.now()): string | undefined {
  const from = Date.parse(since);
  if (!Number.isFinite(from)) return undefined;
  const seconds = Math.max(0, Math.floor((nowMs - from) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`;
  return seconds % 60 === 0 ? `${minutes}m` : `${minutes}m ${seconds % 60}s`;
}

export function workDropMoment(at: string | null, nowMs: number): string | undefined {
  return at !== null && nowMs - Date.parse(at) < 60_000
    ? "just now"
    : workMoment(at ?? undefined, "", nowMs);
}
