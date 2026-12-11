/**
 * **markOpens** tells the page's open timer (`openTiming`) where the page goes: its own start on
 * the conversation it loads on, each route change to or away from a conversation, and the page
 * going out of sight. The rest of an open's marks come from their owners (the ticket, the link,
 * the synchronized history, the paint of the messages).
 */
import { openTiming, type OpenPlace } from "@t3tools/client-runtime/zerops/openTiming";
import type { ParsedLocation } from "@tanstack/react-router";

import type { AppRouter } from "../router";

const CONVERSATION_ROUTE = "/_chat/$environmentId/$threadId";

function placeOf(router: AppRouter, location: ParsedLocation): OpenPlace | null {
  const match = router
    .matchRoutes(location)
    .find((candidate) => candidate.routeId === CONVERSATION_ROUTE);
  if (match === undefined) return null;
  const { environmentId, threadId } = match.params as { environmentId?: string; threadId?: string };
  return environmentId === undefined || threadId === undefined ? null : { environmentId, threadId };
}

export function markOpens(router: AppRouter): void {
  const navigation = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  openTiming.mark({
    kind: "page",
    load: navigation?.type === "reload" ? "warm" : "cold",
    at: document.visibilityState === "hidden" ? null : placeOf(router, router.latestLocation),
  });
  router.subscribe("onBeforeNavigate", (event) => {
    openTiming.mark({ kind: "route", at: placeOf(router, event.toLocation) });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") openTiming.mark({ kind: "hidden" });
  });
}
