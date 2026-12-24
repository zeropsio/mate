import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";

import { preloadMateViews } from "./usePreloadMateViews";

// witness: apps/web/src/zerops/usePreloadMateViews.ts | route = route.parentRoute; → route = undefined;
it("CDS-LAND-LOADED: An open New project loads the layout its Mate's page stands in, not the page alone; breaks: Create lands on a blank page while the layout loads", () => {
  const root = createRootRoute();
  const chat = createRoute({ getParentRoute: () => root, id: "_chat" });
  const coming = createRoute({ getParentRoute: () => chat, path: "mate/new/$birthId" });
  const mate = createRoute({ getParentRoute: () => chat, path: "mate/$projectId" });
  const router = createRouter({
    routeTree: root.addChildren([chat.addChildren([coming, mate])]),
    isServer: true,
  });
  const loaded = new Set<string>();
  preloadMateViews({
    looseRoutesById: router.looseRoutesById,
    loadRouteChunk: (route) => loaded.add(route.id),
  });
  expect([...loaded].sort()).toEqual([
    "/_chat",
    "/_chat/mate/$projectId",
    "/_chat/mate/new/$birthId",
    "__root__",
  ]);
});
