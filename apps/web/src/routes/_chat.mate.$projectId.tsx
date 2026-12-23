import { createFileRoute, Navigate } from "@tanstack/react-router";

import { taskCardSearch } from "../components/chat/taskCardSearch";
import { ZeropsMateComingPage } from "../components/zerops/ZeropsMateComingPage";
import { comingHandOverDestination } from "../threadRoutes";
import { useKnownMateConversation } from "../zerops/useOpenMate";

/**
 * A new Mate's own view while it comes up, by the project the platform made for it: where Add
 * lands, and where its row opens until it is up. Keyed by the project: another Mate is another
 * view, with none of this one's hand-over. `?task=` names the task whose card the conversation it
 * hands over to opens at.
 */
export const Route = createFileRoute("/_chat/mate/$projectId")({
  validateSearch: taskCardSearch,
  component: MateComingRoute,
});

function MateComingRoute() {
  const { projectId } = Route.useParams();
  const { task } = Route.useSearch();
  return <MateAddress key={projectId} projectId={projectId} task={task} />;
}

/** A Mate whose conversation is known already opens it, its page never built. */
function MateAddress(props: { readonly projectId: string; readonly task: string | undefined }) {
  const known = useKnownMateConversation(props.projectId);
  return known === null ? (
    <ZeropsMateComingPage {...props} />
  ) : (
    <Navigate {...comingHandOverDestination(known, props.task)} />
  );
}
