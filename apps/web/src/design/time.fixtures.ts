/** One clock instant for the evidence drawn by a kit page. */
export const NOW = Date.now();

export const minutesAgo = (minutes: number): string =>
  new Date(NOW - minutes * 60_000).toISOString();
