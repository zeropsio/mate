import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_chat/group/$groupId/$projectId")({
  component: () => {
    const { groupId, projectId: environmentId } = Route.useParams();
    return (
      <Navigate
        params={{ groupId }}
        search={{ setup: "places", place: environmentId }}
        replace
        to="/group/$groupId/flow"
      />
    );
  },
});
