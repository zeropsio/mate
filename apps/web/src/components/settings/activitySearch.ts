/**
 * What Activity's address says: `?show=everything` is what Mates, GitHub, HQ and operators did too,
 * anything else what people did. The key is always answered: the router lays this over the raw
 * query, so a value left out here would reach the page as it was typed.
 *
 * On its own because every page load holds the addresses' readers: the words of Activity's page
 * come with the page.
 */
export function activitySearch(raw: Record<string, unknown>): {
  readonly show?: "everything" | undefined;
} {
  return { show: raw.show === "everything" ? raw.show : undefined };
}
