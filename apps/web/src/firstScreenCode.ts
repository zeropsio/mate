/**
 * The order in which a page fetches its code: the first screen's own at once, everything else once
 * that screen stands (`lib/firstScreen.ts`), because code fetched ahead shares the connection with what
 * the person waits for. A built page has asked for the first screen's files before this runs
 * (`lib/pageFiles.ts`). A failed fetch ahead is dropped; a press loads its own code whether or not
 * this has run.
 */
import { preloadChatView } from "./components/ChatViewBoundary";
import { preloadMateStage } from "./components/zerops/MateLinkStageLazy";
import { warmAppChunksAfterSettling } from "./lib/appChunks";
import { firstScreenStands, idleAfterFirstScreen, whenFirstScreenStands } from "./lib/firstScreen";
import { DRAWS_CONVERSATION, type RouteId } from "./firstScreen.routes";
import type { AppRouter } from "./router";

/** The latest the other code waits: a first screen that fills late or never must not keep it. */
const LATEST_MS = 10_000;

/** Routes that say themselves when they stand; `/` only leads to the overview. */
const SAYS_ITSELF: ReadonlySet<string> = new Set<RouteId>([
  "/_chat/",
  "/zerops",
  "/_chat/$environmentId/$threadId",
]);

/**
 * What one press reaches from any page: the conversation, the Mate's page that every menu door passes,
 * and the project's Board and settings, which a conversation's pill opens.
 */
const ONE_PRESS_AWAY = [
  "/_chat",
  "/_chat/draft/$draftId",
  "/_chat/mate/$projectId",
  "/_chat/group/$groupId/board",
  "/_chat/group/$groupId/settings",
] as const satisfies ReadonlyArray<RouteId>;

/** Route chunks carry no Mate data: their guards and loaders run only when a person goes there. */
export function fetchCodeInOrder(router: AppRouter): void {
  const loadRoute = (id: RouteId) => {
    void router.loadRouteChunk(router.routesById[id])?.catch(() => undefined);
  };
  const loadConversation = () => {
    preloadMateStage();
    preloadChatView();
  };

  const first = router.matchRoutes(router.latestLocation).map((match) => match.routeId);
  for (const id of first) loadRoute(id);
  if (first.some((id) => DRAWS_CONVERSATION.has(id))) loadConversation();

  router.subscribe("onResolved", () => {
    const drawn = router.state.matches.at(-1)?.routeId;
    if (drawn !== undefined && !SAYS_ITSELF.has(drawn)) firstScreenStands();
  });
  window.setTimeout(firstScreenStands, LATEST_MS);

  idleAfterFirstScreen(() => {
    loadConversation();
    for (const id of ONE_PRESS_AWAY) loadRoute(id);
  });
  whenFirstScreenStands(warmAppChunksAfterSettling);
}
