import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/group/$groupId/$projectId")({
  // Resolve the place before rendering so its legacy URL never starts a second transition.
  beforeLoad: ({ params: { groupId, projectId } }) => {
    throw redirect({
      params: { groupId },
      search: { setup: "places", place: projectId },
      replace: true,
      to: "/group/$groupId/flow",
    });
  },
});
