import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { hqMateOverviewAtom, mateGoing, type MenuMate } from "@t3tools/client-runtime/data";
import { readZeropsMembership } from "@t3tools/client-runtime/zerops";
import type { EnvironmentId } from "@t3tools/contracts";
import { Suspense, useState, type ReactNode } from "react";

import { McpPanel, PersonaPanel } from "~/components/ConversationLazyPanels";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { AutomatedAgentSettingsRow } from "~/components/zerops/AutomatedAgentSettingsRow";
import { ZeropsAgentSettings } from "~/components/zerops/ZeropsAgentSettings";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { usePlaceAccessPeople } from "~/components/zerops/projects/ProjectPeople";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useProjectServices } from "~/zerops/accountData";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { automatedMateOutOfCredit } from "~/zerops/automatedMate.logic";
import { useCrew } from "~/zerops/crew/useCrew";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { useMutedMates } from "~/zerops/mutedMates";
import { useOpenMate } from "~/zerops/useOpenMate";
import { usePublicAccess } from "~/zerops/usePublicAccess";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import { useZeropsContainers } from "~/zerops/zeropsContainers";

import { SettingsPlatformLink } from "../SettingsPlatformLink";
import { ValuesDoor, ValuesVault } from "../values/ValuesVault";
import { MateLeadCard } from "./MateLeadCard";
import { MateSettingRow, MateSettingsSection, MatesView } from "./MatesView";
import { matePageHeading, matePageOffers, matePageReach } from "./mates.logic";
import { useMateConfigurationReading } from "./useMateConfigurationReading";
import { useMateLead } from "./useMateLead";

const PANEL_TITLES = { persona: "Persona", tools: "Tools" } as const;
type Panel = keyof typeof PANEL_TITLES;

export function MateDetail({
  member,
  projectId,
  groupId,
  trail,
  candidate,
  environmentId,
  organization,
  spent,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
  readonly groupId: string;
  readonly trail: ReactNode;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly environmentId: EnvironmentId | undefined;
  readonly organization: string | undefined;
  readonly spent: string | undefined;
}) {
  const activity = mateActivityAtom(projectId);
  const {
    identity,
    name,
    face,
    person,
    orgId,
    chip,
    automatedKey,
    deletion,
    signIn: standing,
    connection,
    operationLine,
    projectChange,
    stop,
  } = useMateConfigurationReading(member, projectId, candidate, environmentId, organization, {
    page: true,
  });
  const { serverVersions, levels } = useZeropsContainers();
  const actions = useMateActions({ serverVersions, levels });
  const entries =
    candidate === undefined
      ? []
      : actions.actionsFor(candidate, readZeropsMembership(candidate.project)).entries;
  const offers = matePageOffers(entries);
  const reach = matePageReach(person?.entry, mateGoing(deletion));
  const { writable } = reach;
  const controlsEnvironment = writable ? environmentId : undefined;
  const vaultOrganization = writable ? orgId : null;
  const access = usePlaceAccessPeople({ projectId, kind: "mate", name });
  const people =
    access.view.kind === "table" && access.view.columns[0]?.unread === false
      ? access.summary?.people.filter(({ pending }) => !pending).length
      : undefined;
  const openAccess = writable && offers.access !== undefined;
  useMateScreenLease(reach.live ? projectId : null);
  const openMate = useOpenMate();
  const { muted, toggle } = useMutedMates();
  const overview = hqMateOverviewAtom(projectId);
  const mainEnvironment = useAtomValue(overview, (answer) =>
    answer?.main ? answer.identity?.environmentId : undefined,
  );
  const hqVersion = useAtomValue(overview, (answer) => answer?.identity?.serverVersion);
  const threadId = useAtomValue(activity, (reading) => reading?.threadId);
  const muteEnvironment = mainEnvironment ?? (threadId !== undefined ? environmentId : undefined);
  const mute =
    muteEnvironment !== undefined && reach.openConversation
      ? {
          id: "mute",
          label: muted.includes(muteEnvironment) ? "Unmute notifications" : "Mute notifications",
          onSelect: () => toggle(muteEnvironment),
        }
      : undefined;
  const agentEnvironment = automatedKey === undefined ? (controlsEnvironment ?? null) : null;
  const crew = useCrew(agentEnvironment);
  const signIn = useZeropsAgentSignInDialog(agentEnvironment);
  const publicAccess = usePublicAccess(projectId);
  const { services } = useProjectServices(projectId);
  const openAddresses = useAddressesSheet((state) => state.open);
  const vault = useProjectVault(vaultOrganization !== null ? projectId : null);
  const values = vault.complete
    ? vault.scopes.reduce((count, scope) => count + scope.values.length, 0)
    : undefined;
  const phone = useMediaQuery("max-sm");
  const [panel, setPanel] = useState<Panel | null>(null);

  const start = chip.kind === "stopped" || offers.start !== undefined;
  const lifecycle = start ? offers.start : offers.restart;
  const reason = automatedKey === undefined ? undefined : chip.reportedError;
  const recovering = offers.recovery.length > 0;
  const operationReason =
    operationLine !== undefined && "text" in operationLine ? operationLine.text : undefined;
  const recoveryReason = recovering
    ? (actions.trouble ?? operationReason ?? "The operation stopped.")
    : undefined;
  const powerFailure =
    projectChange?.kind === "mate_start" &&
    projectChange.standing.kind === "failed" &&
    operationReason
      ? { line: operationReason.replace("Start failed · ", "Start failed: "), dot: true }
      : operationLine?.kind === "restart-failed"
        ? { line: operationLine.text, dot: false }
        : undefined;
  const lead = useMateLead({
    projectId,
    connection,
    environmentId: reach.live ? (environmentId ?? null) : null,
    name,
    hqVersion,
    serviceId: candidate?.service?.id,
    stop,
    held:
      operationLine?.kind === "deleting" ||
      operationLine?.kind === "moving" ||
      operationLine?.kind === "restarting" ||
      operationLine?.kind === "handing-over" ||
      operationLine?.kind === "mate-changing",
    operationStopped: operationLine?.kind === "move-stopped" || recovering,
    failure: powerFailure,
    recovery: offers.recovery,
    recoveryReason,
    mayConnect: person?.entry !== "read_only" && person?.entry !== "none",
    operates: person?.entry === "operates",
    headHasPrimary:
      start ||
      standing.kind === "needs-sign-in" ||
      matePageHeading(chip, undefined, false, recovering).primary !== undefined,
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
      trail={trail}
      name={name}
      face={face}
      chip={chip}
      owner={person?.mine ? undefined : person?.owner?.called}
      readOnly={reach.readOnly}
      automated={automatedKey !== undefined}
      offers={{ ...offers, mute }}
      openConversation={
        reach.openConversation ? () => openMate(candidate ?? { projectId }) : undefined
      }
      power={
        reach.canOperate
          ? {
              label: start ? "Start" : "Restart…",
              onSelect: lifecycle?.disabled ? undefined : lifecycle?.onSelect,
            }
          : undefined
      }
      recovering={recovering}
      trouble={recoveryReason === undefined ? actions.trouble : null}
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
      <MateLeadCard {...lead} />
      {automatedKey === undefined ? (
        <ZeropsAgentSettings
          crew={crew.snapshot}
          environmentId={agentEnvironment}
          mateName={name}
          openAgentSignIn={signIn.openFor}
          orgId={orgId ?? undefined}
          projectId={projectId}
          signInDemanded={standing.kind === "needs-sign-in" && standing.canSignIn}
          writable={writable}
          section
        >
          {controlsEnvironment !== undefined && (
            <MateSettingRow
              title="Models and usage in Settings"
              link={
                <Link to="/settings/providers" search={{ environmentId: controlsEnvironment }} />
              }
            />
          )}
        </ZeropsAgentSettings>
      ) : (
        <Section title="Agents">
          <Card size="rows">
            <AutomatedAgentSettingsRow
              organization={automatedKey.organization}
              spent={spent}
              outOfCredit={automatedMateOutOfCredit(reason)}
            />
          </Card>
        </Section>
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
      {(openAccess || people !== undefined) && (
        <MateSettingsSection title={`Who reaches ${name}`}>
          <MateSettingRow
            title="Project access"
            line={
              people === undefined ? undefined : `${people} ${people === 1 ? "person" : "people"}`
            }
            link={
              openAccess ? (
                <Link
                  to="/group/$groupId/settings"
                  params={{ groupId }}
                  search={{ tab: "access" }}
                />
              ) : undefined
            }
          />
        </MateSettingsSection>
      )}
    </MatesView>
  );
}
