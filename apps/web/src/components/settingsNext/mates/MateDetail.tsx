import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import {
  hqMateOverviewAtom,
  mateDeletionOf,
  mateGoing,
  mateHandOverOf,
  mateProjectChangeOf,
  mateRestartOf,
  projectMoveOf,
  type MenuMate,
} from "@t3tools/client-runtime/data";
import { readZeropsMembership } from "@t3tools/client-runtime/zerops";
import {
  agentSignInStanding,
  zeropsAgentAuthView,
} from "@t3tools/client-runtime/zerops/agentLogin";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import { candidateContainerRuns } from "@t3tools/client-runtime/zerops/candidates";
import { mateConversationOffers } from "@t3tools/client-runtime/zerops/mateAccess";
import { mateLoginSigner } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { isZeropsAgentId } from "@t3tools/contracts";
import { Suspense, useState, type ReactNode } from "react";

import { McpPanel, PersonaPanel } from "~/components/ConversationLazyPanels";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import {
  mateDeletionLine,
  mateHandOverLine,
  mateMoveLine,
  mateProjectChangeLine,
  mateRestartLine,
  MATE_STOP_WORDS,
} from "~/components/zerops/SidebarMateRow.logic";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ZeropsMateUpdateControl } from "~/components/zerops/ZeropsMateUpdateControl";
import type { ZeropsMenuAction, ZeropsMenuEntry } from "~/components/zerops/ZeropsProjectMenu";
import { ProjectVaultPanel } from "~/components/zerops/vault/VaultPanelContainer";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useProjectServices } from "~/zerops/accountData";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { usePublicAccess } from "~/zerops/usePublicAccess";
import { useZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import { useZeropsContainers } from "~/zerops/zeropsContainers";

import { ValuesDoor, ValuesVault } from "../values/ValuesVault";
import {
  MatePlatformButton,
  MatesView,
  type ConfigurationRow,
  type ConfigurationSection,
} from "./MatesView";
import { useMateConfigurationReading } from "./useMateConfigurationReading";

const LIFECYCLE_ACTIONS = new Set([
  "start",
  "restart",
  "stop",
  "continue-restart",
  "end-restart",
  "continue-mate-change",
  "end-mate-change",
  "continue-operation",
  "end-deletion",
]);
const ACCESS_ACTIONS = new Set([
  "assign",
  "move",
  "delete",
  "continue-move",
  "end-move",
  "continue-handover",
  "end-handover",
]);
const PANEL_TITLES = { persona: "Persona", tools: "Tools" } as const;
type Panel = keyof typeof PANEL_TITLES;

function ActionButton({ action }: { readonly action: ZeropsMenuAction }) {
  return (
    <Button
      variant={action.variant === "destructive" ? "destructive-ghost" : "secondary"}
      size="sm"
      disabled={action.disabled}
      title={action.why}
      onClick={action.onSelect}
    >
      {action.label}
    </Button>
  );
}

function actionButtons(actions: ReadonlyArray<ZeropsMenuAction>) {
  return actions.length === 0
    ? undefined
    : actions.map((action) => <ActionButton key={action.id} action={action} />);
}

function rowActions(actions: ReadonlyArray<ZeropsMenuAction>) {
  const buttons = actionButtons(actions);
  return buttons === undefined ? undefined : <div className="flex flex-wrap gap-2">{buttons}</div>;
}

export function MateDetail({
  member,
  projectId,
  groupId,
  back,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
  readonly groupId: string;
  readonly back: ReactNode;
}) {
  const { identity, face, person, owner, version, orgId } = useMateConfigurationReading(projectId);
  const personName = usePersonNames(orgId ?? undefined);
  const { listing } = useZeropsDetailCandidates();
  const candidate = heldCandidates(listing).rows.find((row) => row.project.id === projectId);
  const { serverVersions, levels } = useZeropsContainers();
  const actions = useMateActions({ serverVersions, levels });
  const menu: ReadonlyArray<ZeropsMenuEntry> =
    candidate === undefined
      ? []
      : actions.actionsFor(candidate, readZeropsMembership(candidate.project)).entries;
  const configurationActions = menu.filter(
    (entry): entry is ZeropsMenuAction => !("separator" in entry),
  );
  const lifecycleActions = configurationActions.filter((action) =>
    LIFECYCLE_ACTIONS.has(action.id),
  );
  const accessActions = configurationActions.filter((action) => ACCESS_ACTIONS.has(action.id));
  const nameAndFace = configurationActions.filter(
    (action) => action.id === "rename-agent" || action.id === "face",
  );
  const access = configurationActions.find((action) => action.id === "access");

  const name = identity?.name ?? member.placement?.name ?? "Mate";
  const operation = { hq: { operation: member.placement?.operation } };
  const deletion = mateDeletionOf({
    operation: operation.hq.operation,
    status: candidate?.project.status,
  });
  const inFlight =
    mateDeletionLine(deletion) ??
    mateRestartLine(mateRestartOf(operation)) ??
    mateProjectChangeLine(mateProjectChangeOf(operation.hq.operation)) ??
    mateHandOverLine(mateHandOverOf(operation)) ??
    mateMoveLine(projectMoveOf(operation), candidate?.project.name ?? name);
  const stop = candidate === undefined ? undefined : mateStopStanding(candidate);
  const running = candidate !== undefined && candidateContainerRuns(candidate);
  const levelLine = stop === undefined ? (running ? "Running" : undefined) : MATE_STOP_WORDS[stop];
  const reach = mateConversationOffers(person?.entry);
  const writable = reach.write && !mateGoing(deletion);
  useMateScreenLease(reach.live && !mateGoing(deletion) ? projectId : null);
  const { linkTarget } = useEnvironmentLinks();
  const environmentId = linkTarget({
    key: candidate?.key ?? projectId,
    project: { id: projectId },
  });
  const signIn = useZeropsAgentSignInDialog(writable ? (environmentId ?? null) : null);
  const snapshot = zeropsAgentAuthView(
    useZeropsAgentAuth(writable ? (environmentId ?? null) : null),
  ).snapshot;
  const logins = useAtomValue(hqMateOverviewAtom(projectId), (answer) => answer?.logins);
  const publicAccess = usePublicAccess(writable ? projectId : undefined);
  const { services } = useProjectServices(projectId);
  const openAddresses = useAddressesSheet((state) => state.open);
  const phone = useMediaQuery("max-sm");
  const [panel, setPanel] = useState<Panel | null>(null);

  const agentRows: Array<ConfigurationRow> = [];
  if (identity?.automated) {
    agentRows.push({
      title: "Organization key",
      link: writable ? (
        <Link to="/settings/automation" aria-label="Organization key connections" />
      ) : undefined,
    });
  } else {
    if (snapshot !== null) {
      for (const agent of snapshot.agents) {
        const standing = agentSignInStanding(agent, agent.login);
        const signer =
          standing.tone === "ok" && agent.authorizedBy !== undefined
            ? personName(agent.authorizedBy.subject)
            : undefined;
        agentRows.push({
          title: ZEROPS_AGENT_NAMES[agent.agentId],
          line: signer === undefined ? standing.label : "Signed in by " + signer,
          control:
            writable && standing.action === "sign-in" ? (
              <Button size="sm" variant="secondary" onClick={() => signIn.openFor(agent.agentId)}>
                Sign in
              </Button>
            ) : undefined,
        });
      }
    } else if (logins !== undefined) {
      for (const [id, login] of Object.entries(logins)) {
        if (!isZeropsAgentId(id)) continue;
        const userId = mateLoginSigner(login);
        const signer = userId === null ? undefined : personName(userId);
        agentRows.push({
          title: ZEROPS_AGENT_NAMES[id],
          line: signer === undefined ? undefined : "Signed in by " + signer,
        });
      }
    }
    agentRows.push({
      title: "Models and usage",
      link:
        writable && environmentId !== undefined ? (
          <Link to="/settings/providers" search={{ environmentId }} />
        ) : undefined,
    });
  }

  const sections: ReadonlyArray<ConfigurationSection> = [
    { id: "agents", title: "Agents", rows: agentRows },
    {
      id: "mate",
      title: name,
      rows: [
        { title: "Name and face", control: rowActions(nameAndFace) },
        ...(["persona", "tools"] as const).map((id) => ({
          title: PANEL_TITLES[id],
          link:
            writable && environmentId !== undefined ? (
              <Button variant="bare" onClick={() => setPanel(id)} />
            ) : undefined,
        })),
        {
          title: "Values",
          element:
            writable && orgId !== null ? (
              <ValuesDoor name={name} title="Values">
                <ProjectVaultPanel
                  actor="mate"
                  body={ValuesVault}
                  project={{ orgId, projectId }}
                  who={{ kind: "mate", name, tint: face.tint, shape: face.shape }}
                  onWritten={(change) => recordVaultWrite(projectId, change)}
                />
              </ValuesDoor>
            ) : undefined,
        },
      ],
    },
    {
      id: "workspace",
      title: "Workspace",
      rows: [
        {
          title: "Addresses",
          line:
            publicAccess.state === "ready"
              ? publicAccess.routes.length + " open to the web"
              : undefined,
          link:
            writable && orgId !== null ? (
              <Button variant="bare" onClick={() => openAddresses({ orgId, groupId, projectId })} />
            ) : undefined,
        },
        {
          title: "Open in Platform",
          line:
            services === undefined
              ? undefined
              : services.length + (services.length === 1 ? " service" : " services"),
          control:
            writable && identity?.projectUrl !== undefined ? (
              <MatePlatformButton href={identity.projectUrl} />
            ) : undefined,
        },
      ],
    },
    {
      id: "access",
      title: "Access",
      rows: [
        {
          title: "Who reaches " + name,
          line:
            person?.entry === "operates"
              ? "You can write"
              : person?.entry === "watches" || member.visibility === "listed"
                ? "You can read"
                : undefined,
          link:
            writable && access !== undefined ? (
              <Link
                to="/group/$groupId/settings"
                params={{ groupId }}
                search={{ setup: "access" }}
              />
            ) : undefined,
        },
        ...accessActions.map((action) => ({
          title: action.label,
          line: action.why,
          destructive: action.variant === "destructive",
          link: <Button variant="bare" disabled={action.disabled} onClick={action.onSelect} />,
        })),
      ],
    },
  ];

  const line = [
    inFlight !== undefined && "text" in inFlight ? inFlight.text : levelLine,
    owner,
    version ? "Server v" + version : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <MatesView
      kind="detail"
      back={back}
      name={name}
      face={face}
      line={line || undefined}
      lifecycle={
        environmentId === undefined || !writable ? (
          actionButtons(lifecycleActions)
        ) : (
          <ZeropsMateUpdateControl environmentId={environmentId} mateName={name}>
            {({ menuActions }) =>
              actionButtons([
                ...lifecycleActions,
                ...menuActions.filter((action) => action.id === "update"),
              ])
            }
          </ZeropsMateUpdateControl>
        )
      }
      trouble={actions.trouble}
      sections={sections}
      dialogs={
        <>
          {actions.dialogs}
          {signIn.dialog}
          <Sheet
            open={panel !== null && writable && environmentId !== undefined}
            onOpenChange={(open) => {
              if (!open) setPanel(null);
            }}
          >
            <SheetPopup side={phone ? "bottom" : "right"}>
              {panel !== null && environmentId !== undefined && (
                <>
                  <SheetHeader>
                    <SheetTitle>
                      {name} · {PANEL_TITLES[panel]}
                    </SheetTitle>
                  </SheetHeader>
                  <SheetPanel>
                    <Suspense
                      fallback={<Loading shape="lines" label={"Reading " + PANEL_TITLES[panel]} />}
                    >
                      {panel === "persona" && (
                        <PersonaPanel environmentId={environmentId} mate={name} />
                      )}
                      {panel === "tools" && (
                        <McpPanel
                          environmentId={environmentId}
                          threadId={undefined}
                          driver={null}
                        />
                      )}
                    </Suspense>
                  </SheetPanel>
                </>
              )}
            </SheetPopup>
          </Sheet>
        </>
      }
    />
  );
}
