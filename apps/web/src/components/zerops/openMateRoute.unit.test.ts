import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
} from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";
import {
  matchOpenMateRoute,
  resolveOpenMateConversation,
  selectOpenMatePathname,
} from "../../threadRoutes.ts";
import { routeTree } from "../../routeTree.gen.ts";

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

// witness: apps/web/src/routes/_chat.group.$groupId.index.tsx | throw redirect({ to: "/group/$groupId/settings", params, replace: true }); → throw redirect({ to: "/group/$groupId/board", params, replace: true });
it("MN518: A group's address alone opens the group's own page and names no conversation; breaks: `/group/<id>` waits on a conversation it never named until the find patience ends.", () => {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/group/acme"] }),
  });
  const { foundRoute } = router.getMatchedRoutes("/group/acme");
  let opened: unknown = null;
  try {
    foundRoute?.options.beforeLoad?.({ params: { groupId: "acme" } } as never);
  } catch (thrown) {
    opened = thrown;
  }

  expect(matchOpenMateRoute("/group/acme", router.getMatchedRoutes)).toBeNull();
  expect(isRedirect(opened) ? router.buildLocation(opened.options).pathname : opened).toBe(
    "/group/acme/settings",
  );
});
