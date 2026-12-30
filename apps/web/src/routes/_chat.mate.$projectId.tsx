import { useAtomValue } from "@effect/atom-react";
import { createFileRoute, Navigate } from "@tanstack/react-router";

import type { ReactNode } from "react";

import { taskCardSearch } from "../components/chat/taskCardSearch";
import { ZeropsMateComingPage } from "../components/zerops/ZeropsMateComingPage";
import { mateEntriesOf } from "../components/settingsNext/mates/mates.logic";
import { comingHandOverDestination } from "../threadRoutes";
import { menuTreeAtom } from "../zerops/menuRows";
import { useKnownMateConversation } from "../zerops/useOpenMate";

/**
 * A new Mate's own view while it comes up, by the project the platform made for it: where Add
 * lands, and where its row opens until it is up. Keyed by the project: another Mate is another
 * view, with none of this one's hand-over. `?task=` names the task whose card the conversation it
 * hands over to opens at. `?see=entries` is who came into its server: a computer that closed for the
 * Mate opens it, and knows the Mate by its project alone.
 */
export const Route = createFileRoute("/_chat/mate/$projectId")({
  validateSearch: (raw: Record<string, unknown>): { task?: string; see?: "entries" } => ({
    ...taskCardSearch(raw),
    ...(raw.see === "entries" ? { see: "entries" } : {}),
  }),
  component: MateComingRoute,
});

function MateComingRoute() {
  const { projectId } = Route.useParams();
  const { task, see } = Route.useSearch();
  const address = <MateAddress key={projectId} projectId={projectId} task={task} />;
  return see === "entries" ? <MateEntries projectId={projectId}>{address}</MateEntries> : address;
}

/** Who came into the Mate's server; the Mate itself where its settings are not this reader's. */
function MateEntries({ projectId, children }: { projectId: string; children: ReactNode }) {
  const tree = useAtomValue(menuTreeAtom);
  if (tree.state === "loading") return null;
  const location = mateEntriesOf(tree.groups, projectId);
  return location === null ? children : <Navigate {...location} replace />;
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
