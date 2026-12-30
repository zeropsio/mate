import { useAtomValue } from "@effect/atom-react";
import { createFileRoute, Navigate } from "@tanstack/react-router";

import { type ReactNode, useLayoutEffect } from "react";

import { taskCardSearch } from "../components/chat/taskCardSearch";
import { ZeropsMateComingPage } from "../components/zerops/ZeropsMateComingPage";
import { mateEntriesOf } from "../components/settingsNext/mates/mates.logic";
import { comingHandOverDestination } from "../threadRoutes";
import { useRightPanelStore } from "../rightPanelStore";
import { awaitMateConversation } from "../zerops/mateOpening";
import { menuTreeAtom } from "../zerops/menuRows";
import { useKnownMateConversation } from "../zerops/useOpenMate";

/**
 * A new Mate's own view while it comes up, by the project the platform made for it: where Add
 * lands, and where its row opens until it is up. Keyed by the project: another Mate is another
 * view, with none of this one's hand-over. `?task=` names the task whose card the conversation it
 * hands over to opens at. `?see=entries` is who came into its server: a computer that closed for the
 * Mate opens it, and knows the Mate by its project alone. `?see=computers` opens the person's computers
 * beside the conversation.
 */
export const Route = createFileRoute("/_chat/mate/$projectId")({
  validateSearch: (
    raw: Record<string, unknown>,
  ): { task?: string; see?: "entries" | "computers" } => ({
    ...taskCardSearch(raw),
    ...(raw.see === "entries" || raw.see === "computers" ? { see: raw.see } : {}),
  }),
  component: MateComingRoute,
});

function MateComingRoute() {
  const { projectId } = Route.useParams();
  const { task, see } = Route.useSearch();
  const address = (
    <MateAddress
      key={projectId}
      projectId={projectId}
      task={task}
      computers={see === "computers"}
    />
  );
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
function MateAddress({
  computers,
  ...props
}: {
  readonly projectId: string;
  readonly task: string | undefined;
  readonly computers: boolean;
}) {
  const known = useKnownMateConversation(props.projectId);
  const { projectId } = props;
  // A layout effect: the page below hands over in a plain one, and tells the conversation once.
  useLayoutEffect(() => {
    if (!computers) return;
    const open: Parameters<typeof awaitMateConversation>[1] = (conversation) =>
      useRightPanelStore.getState().open(conversation, "computer");
    if (known === null) awaitMateConversation(projectId, open);
    else open(known);
  }, [computers, known, projectId]);
  return known === null ? (
    <ZeropsMateComingPage {...props} />
  ) : (
    <Navigate {...comingHandOverDestination(known, props.task)} />
  );
}
