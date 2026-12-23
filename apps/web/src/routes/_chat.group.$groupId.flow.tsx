import { createFileRoute, redirect } from "@tanstack/react-router";

/** The project link in Zerops' own app (its Mate chip) ends in `/flow`: it opens the project's page. */
export const Route = createFileRoute("/_chat/group/$groupId/flow")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/group/$groupId/settings", params, replace: true });
  },
});
