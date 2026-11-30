/** The kit's reference clock at 08:27 in Europe/Prague. */
export const NOW = Date.parse("2026-11-29T08:27:00+01:00");

export const minutesAgo = (minutes: number): string =>
  new Date(NOW - minutes * 60_000).toISOString();
