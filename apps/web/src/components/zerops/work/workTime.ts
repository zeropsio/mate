const workClock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

export function formatWorkTime(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : workClock.format(date);
}
