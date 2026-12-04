import { ZeropsDataLinkContext } from "./dataLink";
import { useRightPanelStore } from "../../rightPanelStore";
/**
 * The Zerops right-panel surface: the project this Mate works in — its places,
 * each opening its page, and the way to the project's page — then the service
 * map of the Mate's own project.
 *
 * The coding agents' card is the control plane's: it is handed to the map,
 * which grows it out of the control plane's card, beside the Mate who lives
 * there. Only while the map cannot identify this environment's service — the
 * project unread, or read and found without one — does the card stand on its
 * own under a heading. While the agent-auth feed has no snapshot, the card's
 * place says so instead of showing no agents.
 *
 * The card and its sign-in controls are shared with the Mate's Settings.
 */
import type { ProviderInstanceId, ScopedThreadRef, ZeropsAgentId } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";
import { ScrollArea } from "~/components/ui/scroll-area";
import { buildZeropsServiceMap } from "@t3tools/client-runtime/zerops/serviceMap";
import { crewPortOwners } from "@t3tools/client-runtime/zerops/projections/crew";
import { useCrew } from "../../zerops/crew/useCrew";
import { useLeaseChats } from "../../zerops/useLeaseChats";
import { useProjectTopology } from "../../zerops/useProjectTopology";
import { useZeropsMateCopies } from "../../zerops/useZeropsFeeds";
import { ZeropsMateUpdateControl } from "./ZeropsMateUpdateControl";
import { useMateAgents } from "./useMateAgents";
import { useMateOnPanel } from "./useMateOnPanel";
import { useMatePanelProject } from "./useMatePanelProject";
import { ZeropsServiceMap } from "./ZeropsServiceMap";
import { MatePanelColumn } from "./MatePanelPlaces";
import { MicroLabel } from "./primitives";
import { Loading } from "~/components/ui/loading";

export function ZeropsPanel({
  threadRef,
  visible = true,
  agentSignInDemanded = false,
  conversationAgentId,
  onManageAgent,
  runningToolLabel,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly visible?: boolean;
  /** Whether the conversation's own agent needs a sign-in (`agentAdmission(...).attention`). */
  readonly agentSignInDemanded?: boolean | undefined;
  /** The agent the conversation runs on, where it is one the card signs in. */
  readonly conversationAgentId?: ZeropsAgentId | undefined;
  readonly onManageAgent: (instanceId: ProviderInstanceId) => void;
  /** The caller's own reading of `ZeropsThreadModel.running` (`ChatView`) — the map never derives this itself. */
  readonly runningToolLabel?: string | undefined;
}) {
  const topology = useProjectTopology(threadRef?.environmentId ?? null, { metrics: visible });
  const lifecycle = useZeropsMateCopies(threadRef?.environmentId ?? null);
  const crew = useCrew(threadRef?.environmentId ?? null);
  const leaseChats = useLeaseChats(threadRef?.environmentId ?? null);
  // A dev service's crew ports name their routes by whose app answers there; a dev pool's
  // workspaces go by the chats working in them.
  const view = buildZeropsServiceMap(
    topology.view,
    lifecycle,
    runningToolLabel,
    crew.snapshot === null ? undefined : crewPortOwners(crew.snapshot),
    leaseChats,
  );
  const environmentId = threadRef?.environmentId;
  // An environment the Mate list has not reached shows the panel without a
  // Mate, and no service is marked as its container until one is known.
  const { identity: mateIdentity, mate } = useMateOnPanel(environmentId);
  const project = useMatePanelProject(environmentId);
  const currentServiceId = mateIdentity?.serviceId;
  const hasCurrentControlPlane =
    view?.groups.some((group) =>
      group.rows.some((row) => row.isControlPlane && row.service.serviceId === currentServiceId),
    ) ?? false;
  const { agents, dialogs } = useMateAgents({
    environmentId: environmentId ?? null,
    mate: mateIdentity,
    crew: crew.snapshot,
    density: hasCurrentControlPlane ? "compact" : "card",
    signInDemanded: agentSignInDemanded,
    conversationAgentId,
    onManage: onManageAgent,
  });
  const body =
    view === undefined ? (
      <ZeropsPanelPlaceholder />
    ) : (
      <ZeropsDataLinkContext
        value={
          threadRef
            ? (hostname) => useRightPanelStore.getState().openData(threadRef, hostname)
            : null
        }
      >
        <ZeropsServiceMap
          currentServiceId={currentServiceId}
          agents={hasCurrentControlPlane ? agents : undefined}
          error={topology.error}
          liveness={topology.liveness}
          mate={mate}
          project={project}
          mateUpdate={
            // The Mate's version and its one verb live with its body: the
            // same control the project page's menus read, so an update
            // started here is the update started there.
            mate === undefined || environmentId === undefined ? undefined : (
              <ZeropsMateUpdateControl environmentId={environmentId} mateName={mate.name}>
                {({ line }) => line}
              </ZeropsMateUpdateControl>
            )
          }
          view={view}
        />
      </ZeropsDataLinkContext>
    );

  return (
    <>
      <ScrollArea className="h-full">
        <div className="pb-4">
          {/* The Code page's own column: the project's card stands where it does there. */}
          <MatePanelColumn data-zerops-project-panel>
            {body}
            {topology.error === undefined ? null : (
              <div>
                <Button variant="secondary" size="sm" onClick={topology.again}>
                  Try again
                </Button>
              </div>
            )}
            {agents === null || hasCurrentControlPlane ? null : (
              <section className="space-y-2" data-zerops-agent-auth-tray>
                <MicroLabel>Coding agents</MicroLabel>
                {agents}
              </section>
            )}
          </MatePanelColumn>
        </div>
      </ScrollArea>
      {dialogs}
    </>
  );
}

/**
 * The client can no longer tell "still resolving which project this is" apart
 * from "never will" — that distinction was `zcp studio topology`'s
 * `available: false`, a fact only the container's own zcp binary could state.
 * `useProjectTopology` has no equivalent signal (a project ref that never
 * resolves and one still in flight look identical from here), and every mate
 * environment is a Zerops project by construction (`docs/spec-mate.md` §9.3),
 * so one honest, non-committal message covers both.
 */
export function ZeropsPanelPlaceholder() {
  return <Loading count={4} data-zerops-panel-placeholder label="The project" shape="rows" />;
}
