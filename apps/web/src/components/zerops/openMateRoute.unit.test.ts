import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";
import {
  matchOpenMateRoute,
  resolveOpenMateConversation,
  selectOpenMatePathname,
} from "../../threadRoutes.ts";

// witness: apps/web/src/threadRoutes.ts | return state.location.pathname; → return (state.resolvedLocation ?? state.location).pathname;
it("MN469: Pressing a Mate makes its menu row current while the destination's route guard is pending.", () => {
  const root = createRootRoute();
  const chat = createRoute({ getParentRoute: () => root, id: "_chat" });
  const mate = createRoute({ getParentRoute: () => chat, path: "/mate/$projectId" });
  const router = createRouter({
    routeTree: root.addChildren([chat.addChildren([mate])]),
    history: createMemoryHistory({ initialEntries: ["/mate/first-project"] }),
  });
  const previous = router.state.location;
  const destination = router.buildLocation({
    to: "/mate/$projectId",
    params: { projectId: "second-project" },
  });
  const pathname = selectOpenMatePathname({
    ...router.state,
    status: "pending",
    isLoading: true,
    location: destination,
    resolvedLocation: previous,
  });
  const target = matchOpenMateRoute(pathname, router.getMatchedRoutes);

  expect(resolveOpenMateConversation(target, null).projectId).toBe("second-project");
});
