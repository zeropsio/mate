import { createFileRoute } from "@tanstack/react-router";

import { ZeropsChangeRoutePage } from "../components/zerops/ZeropsGroupDetail";

export const Route = createFileRoute("/_chat/change/$groupId/$number")({
  component: ChangeRoute,
});

function ChangeRoute() {
  const { groupId, number } = Route.useParams();
  return <ZeropsChangeRoutePage groupId={groupId} number={Number.parseInt(number, 10)} />;
}
