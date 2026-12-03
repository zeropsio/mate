import { projectNameInApp, readZeropsMembership } from "@t3tools/client-runtime/zerops";
import { isZcpService } from "@t3tools/client-runtime/zerops/containerAddress";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import type { EnvironmentId } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Row } from "~/components/ui/row";
import { useAccountOrgId, useProjectServices } from "~/zerops/accountData";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useCrewValue } from "~/zerops/crew/useCrew";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { environmentRoleLabel } from "../ZeropsGroupTree.logic";
import { ZeropsMateUpdateControl } from "../ZeropsMateUpdateControl";
import { useSidebarMateMenus } from "../mateActions/useSidebarMateMenus";
import { accessColumnAnchor } from "../projects/accessTable.logic";
import { roleProjectKind, usePlaceAccessPeople } from "../projects/ProjectPeople";
import { useMateAgents } from "../useMateAgents";
import { useProjectVault } from "../vault/VaultPanelContainer";
import { MateSettings, MateSettingsLink, type MateSettingsServerRow } from "./MateSettings";
import { mateSettingsActions } from "./projectSettings.logic";

export function MateOperationalSettings({
  candidate,
  header,
  onVault,
}: {
  readonly candidate: ZeropsCandidatePresentation;
  readonly header: (actions: ReactNode) => ReactNode;
  readonly onVault: (() => void) | undefined;
}) {
  const { getMateActions, dialogs } = useSidebarMateMenus({ settings: true });
  const orgId = useAccountOrgId();
  const openAddresses = useAddressesSheet((state) => state.open);
  const offered = getMateActions(candidate, undefined);
  const actions = mateSettingsActions(offered);
  const { project } = candidate;
  const { groupId, label, role } = readZeropsMembership(project);
  const setupOnly = offered?.setupOnly === true;
  useMateScreenLease(setupOnly ? null : project.id);
  const { services } = useProjectServices(setupOnly ? null : project.id);
  const vault = useProjectVault(setupOnly || onVault === undefined ? null : project.id, {
    history: false,
  });
  const vaultCount =
    vault.status === "ready" && vault.complete
      ? vault.scopes.reduce((total, scope) => total + scope.values.length, 0)
      : undefined;
  const name = projectNameInApp(project);
  const platformUrl = zeropsProjectUrl(project.id);
  const environmentId = offered?.environmentId ?? null;
  const holding =
    candidate.group === "ready" ? `Connecting to ${name}…` : "Available when the Mate connects.";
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
          <MateSettingsAgents
            candidate={candidate}
            environmentId={environmentId}
            fallback={holding}
            groupId={groupId}
            key={environmentId}
          />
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
  return !setupOnly && candidate.group === "connected" && environmentId !== null ? (
    <ZeropsMateUpdateControl environmentId={environmentId} mateName={name}>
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
}: {
  readonly candidate: ZeropsCandidatePresentation;
  readonly environmentId: EnvironmentId | null;
  readonly fallback: string;
  readonly groupId: string | undefined;
}) {
  const { project } = candidate;
  const { snapshot } = useCrewValue(environmentId);
  const { agents, dialogs } = useMateAgents({
    environmentId,
    mate: { name: projectNameInApp(project), automated: project.hq?.mate?.automated },
    crew: snapshot,
    density: "compact",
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
