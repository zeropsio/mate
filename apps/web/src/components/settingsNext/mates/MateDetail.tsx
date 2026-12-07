import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import {
  hqMateOverviewAtom,
  mateGoing,
  shownHqAppChangesAtom,
  type MenuMate,
} from "@t3tools/client-runtime/data";
import { readZeropsMembership } from "@t3tools/client-runtime/zerops";
import {
  agentSignInStanding,
  zeropsAgentAuthView,
} from "@t3tools/client-runtime/zerops/agentLogin";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import { mateLoginSigner } from "@t3tools/client-runtime/zerops/mateSignIn";
import { isZeropsAgentId, type EnvironmentId } from "@t3tools/contracts";
import { Suspense, useState, type ReactNode } from "react";

import { McpPanel, PersonaPanel } from "~/components/ConversationLazyPanels";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { usePlaceAccessPeople } from "~/components/zerops/projects/ProjectPeople";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useProjectServices } from "~/zerops/accountData";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useOpenReview } from "~/zerops/review";
import { useOpenMate } from "~/zerops/useOpenMate";
import { usePublicAccess } from "~/zerops/usePublicAccess";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import { useZeropsContainers } from "~/zerops/zeropsContainers";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { SettingsPlatformLink } from "../SettingsPlatformLink";
import { ValuesDoor, ValuesVault } from "../values/ValuesVault";
import {
  AutomatedMateKeyLine,
  MatePageMenu,
  MateSettingRow,
  MateSettingsSection,
  MatesView,
} from "./MatesView";
import { mateChangeReview, matePageOffers, matePageReach, matePageRows } from "./mates.logic";
import { useMateConfigurationReading } from "./useMateConfigurationReading";

const PANEL_TITLES = { persona: "Persona", tools: "Tools" } as const;
type Panel = keyof typeof PANEL_TITLES;

export function MateDetail({
  member,
  projectId,
  groupId,
  back,
  candidate,
  environmentId,
  organization,
  projectReadOnly,
  automationLink,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
  readonly groupId: string;
  readonly back: ReactNode;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly environmentId: EnvironmentId | undefined;
  readonly organization: string | undefined;
  readonly projectReadOnly: boolean;
  readonly automationLink: boolean;
}) {
  const { identity, name, face, person, owner, orgId, chip, automatedKey, deletion } =
    useMateConfigurationReading(member, projectId, candidate, environmentId, organization);
  const personName = usePersonNames(orgId ?? undefined);
  const { serverVersions, levels } = useZeropsContainers();
  const actions = useMateActions({ serverVersions, levels });
  const entries =
    candidate === undefined
      ? []
      : actions.actionsFor(candidate, readZeropsMembership(candidate.project)).entries;
  const offers = matePageOffers(entries);
  const reach = matePageReach(person?.entry, mateGoing(deletion), chip.press);
  const { writable } = reach;
  const openReview = useOpenReview();
  const changes = useAtomValue(shownHqAppChangesAtom, (apps) =>
    reach.reviewChange ? apps[groupId] : undefined,
  );
  const userId = useZeropsSessionOptional()?.user?.id;
  const review =
    reach.reviewChange && chip.change !== undefined
      ? mateChangeReview(groupId, chip.change, changes, {
          userId,
          person: personName,
          mateName: name,
        })
      : null;
  const access = usePlaceAccessPeople({ projectId, kind: "mate", name });
  const people =
    access.view.kind === "table" && access.view.columns[0]?.unread === false
      ? access.summary?.people.filter(({ pending }) => !pending).length
      : undefined;
  const rows = matePageRows(reach, {
    environmentId,
    orgId,
    projectReadOnly,
    accessOffered: offers.access !== undefined,
    people,
    owner: person?.owner?.called,
  });
  const { controlsEnvironment, vaultOrganization } = rows;
  useMateScreenLease(reach.live ? projectId : null);
  const openMate = useOpenMate();
  const signIn = useZeropsAgentSignInDialog(controlsEnvironment ?? null);
  const snapshot = zeropsAgentAuthView(useZeropsAgentAuth(controlsEnvironment ?? null)).snapshot;
  const agents = snapshot?.agents.map((agent) => ({
    agent,
    standing: agentSignInStanding(agent, agent.login),
  }));
  const firstSignIn = reach.signIn
    ? agents?.find(({ standing }) => standing.action === "sign-in")?.agent.agentId
    : undefined;
  const logins = useAtomValue(hqMateOverviewAtom(projectId), (answer) => answer?.logins);
  const publicAccess = usePublicAccess(projectId);
  const { services } = useProjectServices(projectId);
  const openAddresses = useAddressesSheet((state) => state.open);
  const vault = useProjectVault(vaultOrganization !== null ? projectId : null);
  const values = vault.complete
    ? vault.scopes.reduce((count, scope) => count + scope.values.length, 0)
    : undefined;
  const phone = useMediaQuery("max-sm");
  const [panel, setPanel] = useState<Panel | null>(null);

  const lifecycle = offers.restart ?? offers.start;
  const reason = automatedKey === undefined ? undefined : chip.reportedError;
  const line = [
    review?.line ?? chip.change?.line,
    reason ?? chip.stoppedReason ?? chip.detail,
    owner,
    rows.readOnlyLine ? "You can read the conversation" : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const agentRows =
    automatedKey !== undefined
      ? [
          <MateSettingRow
            key="organization-key"
            title="Organization key"
            line={<AutomatedMateKeyLine {...automatedKey} />}
            link={automationLink ? <Link to="/settings/automation" /> : undefined}
          />,
        ]
      : agents !== undefined
        ? agents.map(({ agent, standing }) => {
            const signer =
              standing.tone === "ok" && agent.authorizedBy !== undefined
                ? personName(agent.authorizedBy.subject)
                : undefined;
            return (
              <MateSettingRow
                key={agent.agentId}
                title={ZEROPS_AGENT_NAMES[agent.agentId]}
                line={signer === undefined ? standing.label : "Signed in by " + signer}
                control={
                  writable &&
                  standing.action === "sign-in" &&
                  agent.agentId !== firstSignIn && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => signIn.openFor(agent.agentId)}
                    >
                      Sign in
                    </Button>
                  )
                }
              />
            );
          })
        : logins !== undefined &&
          Object.entries(logins).flatMap(([id, login]) => {
            if (!isZeropsAgentId(id)) return [];
            const userId = mateLoginSigner(login);
            if (userId === null) return [];
            const signer = personName(userId);
            return [
              <MateSettingRow
                key={id}
                title={ZEROPS_AGENT_NAMES[id]}
                line={signer === undefined ? "Signed in" : "Signed in by " + signer}
              />,
            ];
          });
  const addressLine =
    publicAccess.state === "ready" ? `${publicAccess.routes.length} open to the web` : undefined;
  const addressDoor =
    writable && orgId !== null ? (
      <Button
        aria-haspopup="dialog"
        aria-label="Open addresses"
        onClick={() => openAddresses({ orgId, groupId, projectId })}
        size="sm"
        variant="secondary"
      >
        Open
      </Button>
    ) : undefined;
  const platformDoor =
    writable && identity?.projectUrl !== undefined ? (
      <SettingsPlatformLink href={identity.projectUrl} />
    ) : undefined;
  return (
    <MatesView
      kind="detail"
      back={back}
      name={name}
      face={face}
      chip={chip}
      line={line || undefined}
      menu={<MatePageMenu name={name} offers={offers} />}
      actions={
        <>
          {review !== null && (
            <Button
              size="sm"
              variant="primary"
              onClick={(event) => openReview(review.target, { from: event.currentTarget })}
            >
              Open #{review.target.number}
            </Button>
          )}
          {reach.signIn && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                if (firstSignIn !== undefined) signIn.openFor(firstSignIn);
                else openMate({ projectId });
              }}
            >
              Sign in
            </Button>
          )}
          {reach.openConversation && (
            <Button size="sm" variant="secondary" onClick={() => openMate({ projectId })}>
              Open conversation
            </Button>
          )}
          {lifecycle && (
            <Button size="sm" variant="secondary" onClick={lifecycle.onSelect}>
              {lifecycle.label}
            </Button>
          )}
        </>
      }
      trouble={actions.trouble}
      dialogs={
        <>
          {actions.dialogs}
          {signIn.dialog}
          <Sheet
            open={panel !== null && controlsEnvironment !== undefined}
            onOpenChange={(open) => {
              if (!open) setPanel(null);
            }}
          >
            <SheetPopup side={phone ? "bottom" : "right"}>
              {panel !== null && controlsEnvironment !== undefined && (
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
                        <PersonaPanel environmentId={controlsEnvironment} mate={name} />
                      )}
                      {panel === "tools" && (
                        <McpPanel
                          environmentId={controlsEnvironment}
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
    >
      {((agentRows && agentRows.length > 0) ||
        (automatedKey === undefined && controlsEnvironment !== undefined)) && (
        <MateSettingsSection title="Agents">
          {agentRows}
          {automatedKey === undefined && controlsEnvironment !== undefined && (
            <MateSettingRow
              title="Models and usage in Settings"
              link={
                <Link to="/settings/providers" search={{ environmentId: controlsEnvironment }} />
              }
            />
          )}
        </MateSettingsSection>
      )}
      {(controlsEnvironment !== undefined || vaultOrganization !== null) && (
        <MateSettingsSection title="How it works">
          {controlsEnvironment !== undefined &&
            (["persona", "tools"] as const).map((id) => (
              <MateSettingRow
                key={id}
                title={PANEL_TITLES[id]}
                control={
                  <Button
                    aria-haspopup="dialog"
                    aria-label={`Open ${PANEL_TITLES[id]}`}
                    onClick={() => setPanel(id)}
                    size="sm"
                    variant="secondary"
                  >
                    Open
                  </Button>
                }
              />
            ))}
          {vaultOrganization !== null && (
            <ValuesDoor
              name={name}
              title="Vault"
              line={
                values === undefined ? undefined : `${values} ${values === 1 ? "value" : "values"}`
              }
            >
              <ProjectVaultPanel
                actor="mate"
                body={ValuesVault}
                project={{ orgId: vaultOrganization, projectId }}
                who={{ kind: "mate", name, tint: face.tint, shape: face.shape }}
                onWritten={(change) => recordVaultWrite(projectId, change)}
              />
            </ValuesDoor>
          )}
        </MateSettingsSection>
      )}
      {(addressLine !== undefined || addressDoor || services !== undefined || platformDoor) && (
        <MateSettingsSection title="Workspace">
          {(addressLine !== undefined || addressDoor) && (
            <MateSettingRow title="Addresses" line={addressLine} control={addressDoor} />
          )}
          {(services !== undefined || platformDoor) && (
            <MateSettingRow
              title="Zerops"
              line={
                services === undefined
                  ? undefined
                  : `${services.length} ${services.length === 1 ? "service" : "services"}`
              }
              control={platformDoor}
            />
          )}
        </MateSettingsSection>
      )}
      {(rows.showAccess || offers.handOver) && (
        <MateSettingsSection title={"Who reaches " + name}>
          {rows.showAccess && (
            <MateSettingRow
              title="Project access"
              line={rows.accessLine}
              link={
                rows.openAccess ? (
                  <Link
                    to="/group/$groupId/settings"
                    params={{ groupId }}
                    search={{ tab: "access" }}
                  />
                ) : undefined
              }
            />
          )}
          {offers.handOver && (
            <MateSettingRow
              title="Ownership"
              control={
                <Button
                  aria-haspopup="dialog"
                  aria-label={offers.handOver.label}
                  onClick={offers.handOver.onSelect}
                  size="sm"
                  variant="secondary"
                >
                  Hand over…
                </Button>
              }
            />
          )}
        </MateSettingsSection>
      )}
    </MatesView>
  );
}
