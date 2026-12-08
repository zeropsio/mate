import { useAtomValue } from "@effect/atom-react";
import { hqMateOverviewAtom, mateGoing, type MenuMate } from "@t3tools/client-runtime/data";
import { mateOutOfCredit } from "@t3tools/client-runtime/data/mateStatus";
import { readZeropsMembership } from "@t3tools/client-runtime/zerops";
import { poolPairsOf } from "@t3tools/client-runtime/zerops/serviceMap";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { useNavigate } from "@tanstack/react-router";
import { Suspense, type ReactElement } from "react";

import { McpPanel, MatePersonaSheet } from "~/components/ConversationLazyPanels";
import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { AutomatedAgentSettingsRow } from "~/components/zerops/AutomatedAgentSettingsRow";
import { ZeropsAgentSettings } from "~/components/zerops/ZeropsAgentSettings";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ProjectVaultPanel, useProjectVault } from "~/components/zerops/vault/VaultPanelContainer";
import { useEnvironment } from "~/state/environments";
import { mcpServersEnvironment } from "~/state/mcpServers";
import { serverEnvironment } from "~/state/server";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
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

import { PlaceAddressesPage } from "~/components/zerops/addresses/PlaceAddressesPage";

import { MatePageLink, SettingsSubPage } from "../SettingsSubPage";
import type { MateSubPage, SettingsSearch } from "../settingsNext.logic";
import { useValues } from "../values/useValues";
import { vaultCount } from "../values/values.logic";
import { valuesPageLine, ValuesVault } from "../values/ValuesVault";
import { MateLeadCard } from "./MateLeadCard";
import {
  MATE_SUB_PAGE_TITLES,
  MateHowItWorks,
  MateSettingsBody,
  MateWorkspace,
  type MateConfigurationPanel,
} from "./MateSettingsBody";
import { enabledMateToolNames, mateServices } from "./mateSettingsBody.logic";
import { MateSettingRow, MatesView } from "./MatesView";
import {
  matePageHeading,
  matePageOffers,
  matePageReach,
  mateSettingsLocation,
} from "./mates.logic";
import { ObserveLine } from "./ObserveCredentialControl";
import { useMateConfigurationReading } from "./useMateConfigurationReading";
import { useMateLead } from "./useMateLead";

export function MateDetail({
  member,
  projectId,
  page,
  candidate,
  environmentId,
  organization,
  spent,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
  /** Where the Mate's page stands, and which of its pages below it is open. */
  readonly page: {
    readonly groupId: string;
    readonly mateKey: string;
    readonly sub: MateSubPage | undefined;
    readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
  };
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
  const vault = useProjectVault(platformAccess && orgId !== null ? projectId : null);
  const values = useValues(
    page.sub === "vault" && platformAccess && orgId !== null ? { orgId, projectId } : null,
    vault,
  );
  const navigate = useNavigate();
  const pageLink = (sub: MateSubPage) => (
    <MatePageLink groupId={page.groupId} mate={page.mateKey} sub={sub} />
  );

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
  if (page.sub !== undefined) {
    const sub = page.sub;
    const body =
      sub === "persona" ? (
        controlsEnvironment === undefined ? null : (
          <Suspense fallback={<Loading shape="lines" label="Reading Persona" />}>
            <MatePersonaSheet
              automated={automatedKey !== undefined}
              environmentId={controlsEnvironment}
              key={controlsEnvironment}
              mate={name}
              onClose={() => void navigate(mateSettingsLocation(page.groupId, page.mateKey))}
              presentation="page"
              writable={writable}
            />
          </Suspense>
        )
      ) : sub === "tools" ? (
        controlsEnvironment === undefined ? null : (
          <Suspense fallback={<Loading shape="rows" label="Reading tools" />}>
            <McpPanel
              environmentId={controlsEnvironment}
              key={controlsEnvironment}
              mateName={name}
              presentation={{ kind: "page" }}
              writable={writable}
            />
          </Suspense>
        )
      ) : sub === "addresses" ? (
        platformAccess && orgId !== null ? (
          <PlaceAddressesPage
            domain={page.addresses.domain}
            intent={page.addresses.intent}
            orgId={orgId}
            place={{ kind: "mate", name }}
            projectId={projectId}
          />
        ) : null
      ) : platformAccess && orgId !== null ? (
        <ProjectVaultPanel
          actor="mate"
          body={ValuesVault}
          offerOf={values.offerOf}
          onReveal={values.onReveal}
          project={{ orgId, projectId }}
          who={{ kind: "mate", name, tint: face.tint, shape: face.shape }}
          onWritten={(change) => recordVaultWrite(projectId, change)}
        />
      ) : null;
    return (
      <SettingsSubPage
        line={sub === "vault" ? valuesPageLine(values.kind) : undefined}
        trail={[
          {
            label: name,
            onClick: () => void navigate(mateSettingsLocation(page.groupId, page.mateKey)),
          },
          { label: MATE_SUB_PAGE_TITLES[sub] },
        ]}
      >
        {body ?? <Text variant="meta">Not read</Text>}
      </SettingsSubPage>
    );
  }
  return (
    <MatesView
      kind="detail"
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
              open={pageLink}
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
                    render={pageLink("addresses")}
                  />
                )
              }
              vault={
                platformAccess &&
                orgId !== null && (
                  <MateSettingRow
                    title="Vault"
                    line={vaultCount(vault)}
                    render={pageLink("vault")}
                  />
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
  open,
}: {
  readonly environmentId: EnvironmentId;
  readonly connected: boolean;
  readonly open: (page: MateConfigurationPanel) => ReactElement;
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
      open={open}
    />
  );
}
