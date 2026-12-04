import { mateRestartOf, operationFailureWords } from "@t3tools/client-runtime/data";
import { projectNameInApp, readZeropsMembership } from "@t3tools/client-runtime/zerops";
import { isZcpService } from "@t3tools/client-runtime/zerops/containerAddress";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import type { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Row } from "~/components/ui/row";
import { useAccountOrgId, useProjectServices } from "~/zerops/accountData";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useCrewValue } from "~/zerops/crew/useCrew";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { AgentSettings } from "../../settings/AgentSettings";
import {
  mateSettingsLocation,
  type AgentSettingsTarget,
} from "../../settings/agentSettingsLocation";
import { environmentRoleLabel } from "../ZeropsGroupTree.logic";
import { ZeropsMateUpdateControl } from "../ZeropsMateUpdateControl";
import { useSidebarMateMenus } from "../mateActions/useSidebarMateMenus";
import { accessColumnAnchor } from "../projects/accessTable.logic";
import { roleProjectKind, usePlaceAccessPeople } from "../projects/ProjectPeople";
import { useMateAgents } from "../useMateAgents";
import { useProjectVault } from "../vault/VaultPanelContainer";
import { MateSettingsConfiguration } from "./MateSettingsConfiguration";
import { MateSettings, MateSettingsLink, type MateSettingsServerRow } from "./MateSettings";
import { mateSettingsActions } from "./projectSettings.logic";

export function MateOperationalSettings({
  agentSettings,
  candidate,
  header,
  onVault,
  settingsGroupId,
}: {
  readonly agentSettings: AgentSettingsTarget | undefined;
  readonly candidate: ZeropsCandidatePresentation;
  readonly header: (actions: ReactNode) => ReactNode;
  readonly onVault: (() => void) | undefined;
  readonly settingsGroupId: string;
}) {
  const { getMateActions, dialogs } = useSidebarMateMenus({ settings: true });
  const navigate = useNavigate();
  const orgId = useAccountOrgId();
  const openAddresses = useAddressesSheet((state) => state.open);
  const offered = getMateActions(candidate, undefined);
  const actions = mateSettingsActions(offered);
  const { project } = candidate;
  const { groupId, label, role } = readZeropsMembership(project);
  const setupOnly = offered?.setupOnly === true;
  useMateScreenLease(setupOnly ? null : project.id);
  const showAgentSettings = !setupOnly && agentSettings !== undefined;
  const workspaceProjectId = setupOnly || showAgentSettings ? null : project.id;
  const { services } = useProjectServices(workspaceProjectId);
  const vault = useProjectVault(onVault === undefined ? null : workspaceProjectId, {
    history: false,
  });
  const name = projectNameInApp(project);
  const environmentId = offered?.environmentId ?? null;
  const settingsLocation = (target: AgentSettingsTarget) =>
    mateSettingsLocation(settingsGroupId, project.id, target);
  if (showAgentSettings) {
    return (
      <AgentSettings
        environmentId={environmentId}
        environmentLabel={name}
        key={environmentId}
        mateLogins={project.hq?.mate?.automated !== true}
        target={agentSettings}
        onNavigate={(target, options) => {
          void navigate({ ...settingsLocation(target), ...options });
        }}
      />
    );
  }
  const vaultCount =
    vault.status === "ready" && vault.complete
      ? vault.scopes.reduce((total, scope) => total + scope.values.length, 0)
      : undefined;
  const platformUrl = zeropsProjectUrl(project.id);
  const connectedId = !setupOnly && candidate.group === "connected" ? environmentId : null;
  const holding =
    candidate.group === "ready" ? `Connecting to ${name}…` : "Available when the Mate connects.";
  const restart = mateRestartOf(project);
  const render = (server: MateSettingsServerRow) => (
    <MateSettings
      access={
        actions.access && groupId !== undefined && role !== undefined ? (
          <MateSettingsAccess groupId={groupId} name={name} projectId={project.id} role={role} />
        ) : null
      }
      actions={actions}
      agents={
        setupOnly ? null : (
          <>
            <MateSettingsAgents
              candidate={candidate}
              environmentId={environmentId}
              fallback={holding}
              groupId={groupId}
              key={environmentId}
              onManage={(instanceId) => {
                void navigate(settingsLocation({ agents: "providers", instanceId }));
              }}
            />
            <MateSettingsLink
              render={<Link {...settingsLocation({ agents: "providers" })} />}
              title="Provider instances"
            />
            <MateSettingsLink
              render={<Link {...settingsLocation({ agents: "usage" })} />}
              title="Usage sources"
            />
          </>
        )
      }
      configuration={
        setupOnly ? null : (
          <MateSettingsConfiguration environmentId={connectedId} holding={holding} name={name} />
        )
      }
      dialogs={dialogs}
      {...(label === undefined || setupOnly
        ? {}
        : { project: { name: label, role: environmentRoleLabel(role) } })}
      renderHeader={header}
      {...(setupOnly
        ? actions.platform
          ? { workspace: { platformUrl } }
          : {}
        : {
            workspace: {
              server,
              ...(restart.kind === "failed"
                ? { restartFailure: operationFailureWords(restart.failure) }
                : {}),
              addresses:
                orgId === null ? undefined : () => openAddresses({ orgId, projectId: project.id }),
              vault: onVault === undefined ? undefined : { open: onVault, count: vaultCount },
              platformUrl,
              services: services?.filter((service) => !isZcpService(service)).length,
            },
          })}
    />
  );
  const held: MateSettingsServerRow = { title: "Server", line: holding };
  return connectedId !== null ? (
    <ZeropsMateUpdateControl environmentId={connectedId} mateName={name}>
      {({ settings }) =>
        render(settings ?? { title: "Server", line: "Reading the server version…" })
      }
    </ZeropsMateUpdateControl>
  ) : (
    render(held)
  );
}

function MateSettingsAccess({
  groupId,
  name,
  projectId,
  role,
}: {
  readonly groupId: string;
  readonly name: string;
  readonly projectId: string;
  readonly role: Parameters<typeof roleProjectKind>[0];
}) {
  const { summary } = usePlaceAccessPeople({ projectId, name, kind: roleProjectKind(role) });
  const count =
    summary?.unread === false
      ? summary.people.filter((person) => !person.pending).length
      : undefined;
  const home = "In People and access";
  return (
    <MateSettingsLink
      line={count === undefined ? home : `${count} ${count === 1 ? "person" : "people"} · ${home}`}
      render={
        <Link
          hash={accessColumnAnchor(projectId)}
          params={{ groupId }}
          search={{ setup: "people" }}
          to="/group/$groupId/flow"
        />
      }
      title="Who has access"
    />
  );
}

function MateSettingsAgents({
  candidate,
  environmentId,
  fallback,
  groupId,
  onManage,
}: {
  readonly candidate: ZeropsCandidatePresentation;
  readonly environmentId: EnvironmentId | null;
  readonly fallback: string;
  readonly groupId: string | undefined;
  readonly onManage: (instanceId: ProviderInstanceId) => void;
}) {
  const { project } = candidate;
  const { snapshot } = useCrewValue(environmentId);
  const { agents, dialogs } = useMateAgents({
    environmentId,
    mate: { name: projectNameInApp(project), automated: project.hq?.mate?.automated },
    crew: snapshot,
    density: "compact",
    onManage,
    renderAutomated: (line) =>
      groupId === undefined ? (
        <Row line={line} lineWraps setting size="sm" title="Organization key" />
      ) : (
        <MateSettingsLink
          line={line}
          render={
            <Link params={{ groupId }} search={{ setup: "automation" }} to="/group/$groupId/flow" />
          }
          title="Automation settings"
        />
      ),
  });
  return (
    <>
      {agents ?? (
        <Row
          line={candidate.group === "connected" ? "Reading sign-ins…" : fallback}
          lineWraps
          setting
          size="sm"
          title="Sign-ins"
        />
      )}
      {dialogs}
    </>
  );
}
