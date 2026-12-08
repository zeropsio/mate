import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * A group's address alone opens the group's own page, where its menu row leads, never the
 * conversation route (`/$environmentId/$threadId`) its two segments would otherwise match.
 */
export const Route = createFileRoute("/_chat/group/$groupId/")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/group/$groupId/settings", params, replace: true });
  },
});
