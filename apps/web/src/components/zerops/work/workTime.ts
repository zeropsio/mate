const workClock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

export function formatWorkTime(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : workClock.format(date);
}

/** "4m", "3h", "2d": an age as the board's numbers column shows it. */
export function shortAge(fromIso: string | null, nowMs = Date.now()): string {
  const from = fromIso === null ? Number.NaN : Date.parse(fromIso);
  if (!Number.isFinite(from)) return "—";
  const minutes = Math.max(0, Math.floor((nowMs - from) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${String(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h`;
  return `${String(Math.floor(hours / 24))}d`;
}
