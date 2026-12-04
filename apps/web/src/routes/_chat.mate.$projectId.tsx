import { createFileRoute } from "@tanstack/react-router";

import { taskCardSearch } from "../components/chat/taskCardReveal";
import { ZeropsMateComingPage } from "../components/zerops/ZeropsMateComingPage";
import { workSearch } from "../zerops/mainViewSwitch";

/**
 * A new Mate's own view while it comes up, by the project the platform made for it: where Add
 * lands, and where its row opens until it is up. Keyed by the project: another Mate is another
 * view, with none of this one's hand-over. `?task=` names the task whose card the conversation it
 * hands over to opens at.
 */
export const Route = createFileRoute("/_chat/mate/$projectId")({
  validateSearch: (raw) => ({ ...taskCardSearch(raw), ...workSearch(raw) }),
  component: () => {
    const { projectId } = Route.useParams();
    const { task, ...work } = Route.useSearch();
    return <ZeropsMateComingPage key={projectId} projectId={projectId} task={task} work={work} />;
  },
});
