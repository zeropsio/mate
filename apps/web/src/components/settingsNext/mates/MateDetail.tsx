import { Link } from "@tanstack/react-router";
import { mateGoing, type MenuMate } from "@t3tools/client-runtime/data";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import type { EnvironmentId } from "@t3tools/contracts";
import { Suspense, useState, type ReactNode } from "react";

import { McpPanel, MatePersonaSheet } from "~/components/ConversationLazyPanels";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { usePlaceAccessPeople } from "~/components/zerops/projects/ProjectPeople";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ZeropsAgentSettings } from "~/components/zerops/ZeropsAgentSettings";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useProjectServices } from "~/zerops/accountData";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useOpenMate } from "~/zerops/useOpenMate";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useCrew } from "~/zerops/crew/useCrew";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import { useZeropsContainers } from "~/zerops/zeropsContainers";

import { SettingsPlatformLink } from "../SettingsPlatformLink";
import { ValuesDoor, ValuesVault } from "../values/ValuesVault";
import {
  AutomatedMateKeyLine,
  MatePageMenu,
  MateSettingRow,
  MateSettingsSection,
  MatesView,
} from "./MatesView";
import { matePageOffers, matePageReach, matePageRows } from "./mates.logic";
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
  const {
    name,
    face,
    person,
    orgId,
    chip,
    signIn: standing,
    automatedKey,
    deletion,
  } = useMateConfigurationReading(member, projectId, candidate, environmentId, organization);
  const owner = person?.mine ? "Yours" : person?.owner ? person.owner.called + "’s" : undefined;
  const actions = useMateActions(useZeropsContainers());
  const entries = candidate === undefined ? [] : actions.actionsFor(candidate).entries;
  const offers = matePageOffers(entries);
  const reach = matePageReach(
    person?.entry,
    mateGoing(deletion),
    standing.kind === "needs-sign-in" && standing.canSignIn,
  );
  const { writable } = reach;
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
  const platformAccess = useProjectCapabilities(reach.live ? projectId : undefined).read;
  const openMate = useOpenMate();
  const agentEnvironment = automatedKey === undefined ? (controlsEnvironment ?? null) : null;
  const crew = useCrew(agentEnvironment);
  const signIn = useZeropsAgentSignInDialog(agentEnvironment);
  const addresses = usePlaceAddresses(projectId);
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
    reason ?? chip.stoppedReason ?? chip.detail,
    owner,
    rows.readOnlyLine ? "You can read the conversation" : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const agentRows =
    automatedKey !== undefined ? (
      <MateSettingRow
        title="Organization key"
        line={<AutomatedMateKeyLine {...automatedKey} />}
        link={automationLink ? <Link to="/settings/automation" /> : undefined}
      />
    ) : (
      <ZeropsAgentSettings
        crew={crew.snapshot}
        environmentId={agentEnvironment}
        mateName={name}
        openAgentSignIn={signIn.openFor}
        orgId={orgId ?? undefined}
        projectId={projectId}
        signInDemanded={reach.signIn}
        writable={writable}
      />
    );
  const addressLine =
    addresses.state === "ready" ? `${addresses.open.length} open to the web` : undefined;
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
    writable && platformAccess ? (
      <SettingsPlatformLink href={zeropsProjectUrl(projectId)} />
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
          {reach.signIn && (
            <Button size="sm" variant="primary" onClick={() => openMate({ projectId })}>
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
                        <MatePersonaSheet
                          automated={automatedKey !== undefined}
                          environmentId={controlsEnvironment}
                          mate={name}
                          onClose={() => setPanel(null)}
                          presentation="page"
                          writable={writable}
                        />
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
      {(automatedKey !== undefined || agentEnvironment !== null) && (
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
