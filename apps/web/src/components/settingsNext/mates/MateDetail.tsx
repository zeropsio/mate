import { useAtomValue } from "@effect/atom-react";
import { hqMateOverviewAtom, mateGoing, type MenuMate } from "@t3tools/client-runtime/data";
import { mateOutOfCredit } from "@t3tools/client-runtime/data/mateStatus";
import { readZeropsMembership } from "@t3tools/client-runtime/zerops";
import { poolPairsOf } from "@t3tools/client-runtime/zerops/serviceMap";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { Suspense, useState, type ReactNode } from "react";

import { McpPanel } from "~/components/ConversationLazyPanels";
import { PersonaSheet } from "~/components/persona/PersonaSheet";
import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { SheetTrigger } from "~/components/ui/sheet";
import { AutomatedAgentSettingsRow } from "~/components/zerops/AutomatedAgentSettingsRow";
import { ZeropsAgentSettings } from "~/components/zerops/ZeropsAgentSettings";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useEnvironment } from "~/state/environments";
import { mcpServersEnvironment } from "~/state/mcpServers";
import { serverEnvironment } from "~/state/server";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useCrew } from "~/zerops/crew/useCrew";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { useMutedMates } from "~/zerops/mutedMates";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useProjectTopology } from "~/zerops/useProjectTopology";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { useZeropsMateCopies } from "~/zerops/useZeropsFeeds";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import { useZeropsContainers } from "~/zerops/zeropsContainers";

import { useValues } from "../values/useValues";
import { vaultCount } from "../values/values.logic";
import { ValuesSheet, ValuesVault } from "../values/ValuesVault";
import { MateLeadCard } from "./MateLeadCard";
import {
  MateHowItWorks,
  MateSettingsBody,
  MateWorkspace,
  type MateConfigurationPanel,
} from "./MateSettingsBody";
import { enabledMateToolNames, mateServices } from "./mateSettingsBody.logic";
import { MateSettingRow, MatesView } from "./MatesView";
import { matePageHeading, matePageOffers, matePageReach } from "./mates.logic";
import { ObserveLine } from "./ObserveCredentialControl";
import { useMateConfigurationReading } from "./useMateConfigurationReading";
import { useMateLead } from "./useMateLead";

export function MateDetail({
  member,
  projectId,
  trail,
  candidate,
  environmentId,
  organization,
  spent,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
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
    restart,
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
  const reach = matePageReach(person?.entry, person?.role, mateGoing(deletion));
  const { writable } = reach;
  // Its live rows read the Mate for whoever it opens for; its verbs stay `writable`'s.
  const controlsEnvironment = reach.live ? environmentId : undefined;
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
  const connected = useEnvironment(controlsEnvironment ?? null)?.connection.phase === "connected";
  const topology = useProjectTopology(controlsEnvironment ?? null, {
    metrics: connected ? "current" : false,
  });
  const copies = useZeropsMateCopies(controlsEnvironment ?? null);
  // The person's own Zerops session reads the project: what Zerops shows their role, the page shows.
  const platformAccess = useProjectCapabilities(reach.live ? projectId : undefined).read;
  const addressRead = usePlaceAddresses(platformAccess ? projectId : undefined);
  const openAddresses = useAddressesSheet((state) => state.open);
  const vault = useProjectVault(platformAccess && orgId !== null ? projectId : null);
  const values = useValues(platformAccess && orgId !== null ? { orgId, projectId } : null, vault);
  const [panel, setPanel] = useState<MateConfigurationPanel | null>(null);

  const start = chip.kind === "stopped" || offers.start !== undefined;
  const lifecycle = start ? offers.start : offers.restart;
  const reason = automatedKey === undefined ? undefined : chip.reportedError;
  const recovering = offers.recovery.length > 0;
  const operationReason =
    operationLine !== undefined && "text" in operationLine ? operationLine.text : undefined;
  const recoveryReason = recovering
    ? (actions.trouble ?? operationReason ?? "The operation stopped.")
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
    projectChange,
    restart,
    recovery: offers.recovery,
    recoveryReason,
    mayConnect: person?.entry !== "read_only" && person?.entry !== "none",
    operates: person?.entry === "operates",
    mayUpdate: reach.update,
    headHasPrimary:
      start ||
      standing.kind === "needs-sign-in" ||
      matePageHeading(chip, undefined, false, recovering).primary !== undefined,
  });
  const addressLine =
    addressRead.state === "ready" ? (
      `${addressRead.addresses.filter(({ state }) => state === "live").length || "None"} open to the web`
    ) : addressRead.state === "failed" ? (
      <Badge dot tone="danger">
        Couldn’t read the addresses
      </Badge>
    ) : (
      <Loading shape="line" label="Reading addresses" />
    );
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
        reach.power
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
          {controlsEnvironment !== undefined && (
            <PersonaSheet
              automated={automatedKey !== undefined}
              environmentId={controlsEnvironment}
              mate={name}
              writable={writable}
              open={panel === "persona"}
              onOpenChange={(open) => {
                if (!open) setPanel(null);
              }}
            />
          )}
          {panel === "tools" && controlsEnvironment !== undefined && (
            <Suspense fallback={null}>
              <McpPanel
                environmentId={controlsEnvironment}
                key={controlsEnvironment}
                mateName={name}
                presentation={{ kind: "sheet", close: () => setPanel(null) }}
                writable={writable}
              />
            </Suspense>
          )}
        </>
      }
    >
      <MateLeadCard {...lead} />
      <MateSettingsBody
        agents={
          automatedKey === undefined ? (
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
            />
          ) : (
            <Section title="Agents">
              <Card size="rows">
                <AutomatedAgentSettingsRow
                  organization={automatedKey.organization}
                  spent={spent}
                  outOfCredit={mateOutOfCredit(reason)}
                />
              </Card>
            </Section>
          )
        }
        howItWorks={
          controlsEnvironment !== undefined && (
            <LiveMateHowItWorks
              environmentId={controlsEnvironment}
              connected={connected}
              onOpen={setPanel}
            />
          )
        }
        workspace={
          reach.live && (
            <MateWorkspace
              name={name}
              platformUrl={platformAccess ? identity?.projectUrl : undefined}
              services={mateServices(topology, {
                connected,
                computerServiceId: candidate?.service?.id,
                platformLinks: platformAccess,
                poolPairs: poolPairsOf(copies),
              })}
              again={topology.again}
              access={<ObserveLine projectId={projectId} />}
              addresses={
                platformAccess &&
                orgId !== null && (
                  <MateSettingRow
                    title="Addresses"
                    line={addressLine}
                    render={
                      <button
                        aria-haspopup="dialog"
                        onClick={() =>
                          openAddresses({ orgId, projectId, place: { kind: "mate", name } })
                        }
                        type="button"
                      />
                    }
                  />
                )
              }
              vault={
                platformAccess &&
                orgId !== null && (
                  <ValuesSheet
                    name={name}
                    verb={values.kind}
                    trigger={
                      <MateSettingRow
                        title="Vault"
                        line={vaultCount(vault)}
                        render={<SheetTrigger />}
                      />
                    }
                  >
                    <ProjectVaultPanel
                      actor="mate"
                      body={ValuesVault}
                      offerOf={values.offerOf}
                      onReveal={values.onReveal}
                      project={{ orgId, projectId }}
                      who={{ kind: "mate", name, tint: face.tint, shape: face.shape }}
                      onWritten={(change) => recordVaultWrite(projectId, change)}
                    />
                  </ValuesSheet>
                )
              }
            />
          )
        }
      />
    </MatesView>
  );
}

function LiveMateHowItWorks({
  environmentId,
  connected,
  onOpen,
}: {
  readonly environmentId: EnvironmentId;
  readonly connected: boolean;
  readonly onOpen: (panel: MateConfigurationPanel) => void;
}) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const reading = useAtomValue(mcpServersEnvironment.list({ environmentId, input: {} }));
  const servers = Option.getOrUndefined(AsyncResult.value(reading))?.servers;
  return (
    <MateHowItWorks
      persona={settings === null ? undefined : (settings.persona?.name ?? null)}
      tools={
        reading._tag === "Failure" && connected
          ? "failed"
          : servers === undefined
            ? undefined
            : enabledMateToolNames(servers)
      }
      connected={connected}
      onOpen={onOpen}
    />
  );
}
