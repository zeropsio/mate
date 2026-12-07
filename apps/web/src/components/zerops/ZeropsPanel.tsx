import { crewPortOwners } from "@t3tools/client-runtime/zerops/projections/crew";
import { buildZeropsServiceMap } from "@t3tools/client-runtime/zerops/serviceMap";
import type { ScopedThreadRef, ZeropsAgentId } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { ScrollArea } from "~/components/ui/scroll-area";
import { useRightPanelStore } from "~/rightPanelStore";
import { useCrew } from "~/zerops/crew/useCrew";
import { useLeaseChats } from "~/zerops/useLeaseChats";
import { useMateReadOnly } from "~/zerops/useMateReadOnly";
import { useProjectTopology } from "~/zerops/useProjectTopology";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { useZeropsMateCopies } from "~/zerops/useZeropsFeeds";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { AutomatedAgentSettingsRow } from "./AutomatedAgentSettingsRow";
import { ZeropsDataLinkContext } from "./dataLink";
import { ZeropsAgentSettings } from "./ZeropsAgentSettings";
import type { OpenZeropsAgentSignIn } from "./useZeropsAgentSignInDialog";
import { ZeropsMateUpdateControl } from "./ZeropsMateUpdateControl";
import { useMateOnPanel } from "./useMateOnPanel";
import { useMatePanelProject } from "./useMatePanelProject";
import { ZeropsServiceMap } from "./ZeropsServiceMap";
import { MatePanelColumn } from "./MatePanelPlaces";
import { MicroLabel } from "./primitives";

export function ZeropsPanel({
  threadRef,
  visible = true,
  openAgentSignIn,
  agentSignInDemanded = false,
  conversationAgentId,
  runningToolLabel,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly visible?: boolean;
  readonly openAgentSignIn: OpenZeropsAgentSignIn;
  /** Whether the conversation's own agent needs a sign-in (`agentAdmission(...).attention`). */
  readonly agentSignInDemanded?: boolean | undefined;
  /** The agent the conversation runs on, where it is one the card signs in. */
  readonly conversationAgentId?: ZeropsAgentId | undefined;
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
  const { identity: mateIdentity, mate } = useMateOnPanel(environmentId);
  const project = useMatePanelProject(environmentId);
  const mateProject = useZeropsEnvironmentProject(environmentId ?? null);
  // The one verdict on acting in this Mate: it folds in watching, and an unread role still offers.
  const readOnly = useMateReadOnly(environmentId ?? null);
  const organization = useZeropsSessionOptional()?.activeOrganization;
  const currentServiceId = mateIdentity?.serviceId;
  const hasCurrentControlPlane =
    view?.groups.some((group) =>
      group.rows.some((row) => row.isControlPlane && row.service.serviceId === currentServiceId),
    ) ?? false;
  const automatedAgent = (
    <AutomatedAgentSettingsRow
      organization={organization?.id === mateProject?.orgId ? organization?.name : undefined}
    />
  );
  const agents =
    mateIdentity?.automated === true ? (
      hasCurrentControlPlane ? (
        automatedAgent
      ) : (
        <Card size="rows">{automatedAgent}</Card>
      )
    ) : environmentId === undefined ? null : (
      <ZeropsAgentSettings
        crew={crew.snapshot}
        environmentId={environmentId}
        projectId={mateProject?.projectId}
        orgId={mateProject?.orgId}
        mateName={mateIdentity?.name ?? null}
        writable={!readOnly}
        embedded={hasCurrentControlPlane}
        signInDemanded={agentSignInDemanded}
        conversationAgentId={conversationAgentId}
        openAgentSignIn={openAgentSignIn}
      />
    );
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
              <MicroLabel>Agents</MicroLabel>
              {agents}
            </section>
          )}
        </MatePanelColumn>
      </div>
    </ScrollArea>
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
