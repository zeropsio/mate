import { useAtomValue } from "@effect/atom-react";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { mateGoing } from "@t3tools/client-runtime/data";
import { mateCardState, type MateCardsRead } from "@t3tools/client-runtime/data/mateCard";
import {
  matePage,
  projectMates,
  readerReach,
  type MatePageFacts,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateCards } from "@t3tools/client-runtime/data/projections/work";
import { mateOutOfCredit } from "@t3tools/client-runtime/data/mateStatus";
import type { EnvironmentId } from "@t3tools/contracts";
import { openCodeKeyRefused } from "@t3tools/shared/openCodeKeyProviders";
import { Atom } from "effect/reactivity";
import { Suspense, useState, type ReactElement, type ReactNode } from "react";

import {
  LazyMateAccessSelect,
  McpPanel,
  MatePersonaPanel,
} from "~/components/ConversationLazyPanels";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { AutomatedAgentSettingsRow } from "~/components/zerops/AutomatedAgentSettingsRow";
import { ZeropsAgentSettings } from "~/components/zerops/ZeropsAgentSettings";
import { PlaceAddressesPage } from "~/components/zerops/addresses/PlaceAddressesPage";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { useMateSetUpPress } from "~/components/zerops/useMateSetUpPress";
import { mateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ProjectVaultPanel } from "~/components/zerops/vault/VaultPanelContainer";
import { useProjectVault } from "~/zerops/useProjectVault";
import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import { useEnvironment } from "~/state/environments";
import { useMcpServers } from "~/components/mcp/useMcpServers";
import { serverEnvironment } from "~/state/server";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useOpenTaskConversation } from "~/zerops/useBoardTasks";
import { menuTreeAtom } from "~/zerops/menuRows";
import { newProjectView } from "~/zerops/newProjectBirth";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useMateRow } from "~/zerops/useMateRow";
import { useMateRunsAs } from "~/zerops/useMateRunsAs";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";
import { HAND_OVER_AGAIN } from "~/zerops/mateHandOver.logic";

import { MatePageLink, SettingsSubPage } from "../SettingsSubPage";
import { MateServiceList, useMateServices } from "./MateServices";
import { MateMainPreview } from "~/components/zerops/place/MateMainPreview";
import { FollowSettingsFold } from "~/components/zerops/FollowSettings";

import { MateEntries } from "./MateEntries";
import { MateAsksSetting } from "./MateAsksSetting";
import type { MateSubPage, SettingsSearch } from "../settingsNext.logic";
import { useValues } from "../values/useValues";
import { vaultCount } from "../values/values.logic";
import { valuesPageLine, ValuesVault, ValuesVaultBody } from "../values/ValuesVault";
import {
  MATE_SUB_PAGE_TITLES,
  MateHowItWorks,
  MatePageLoading,
  MatePageNotRead,
  MatePageUnavailable,
  MatePageView,
} from "./MatePageView";
import { VoicePick } from "~/components/voice/voiceFields";
import { useMateSound } from "~/zerops/voice/useVoicePages";
import { VOICE_SOUNDS } from "~/zerops/voice/voice.logic";
import {
  enabledMateToolNames,
  mateSettingsLocation,
  mateSettingsTarget,
  matePageFix,
  matePageMenu,
  matePageOffers,
  matePageReach,
  matePageReadingEntries,
} from "./mates.logic";
import { ObserveNotice } from "./ObserveCredentialControl";
import { useComingMateReading, useMateConfigurationReading } from "./useMateConfigurationReading";
import { useMateLead } from "./useMateLead";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_CARDS = Atom.make<MateCardsRead>({ read: "reading", cards: [], whoseTogether: undefined });
const NO_PAGE = Atom.make<MatePageFacts>({ version: undefined });
/** A Vault row's line while whether the reader reads its values is not known yet. */
const READING_VALUES = <Loading label="Reading values" shape="line" />;

const NO_REACH = Atom.make<ReturnType<typeof readerReach.derive>>({
  said: false,
  doors: { read: false, work: false, administer: false, operate: false },
  conversation: { read: false, write: false, live: false },
});

/**
 * A Mate's page in the project's Mates tab, or one of its pages below it: it finds the Mate a saved
 * link names, and draws `MatePageView` over its answers (`mateCards`, `mateMainPreviewOf`, `readerReach`,
 * `MateState` through its menu, the agent answers, its configuration, its rules, its cost and version).
 */
export function MateSettingsPage({
  groupId,
  mateKey: routeKey,
  sub,
  addresses,
}: {
  readonly groupId: string;
  readonly mateKey: string;
  /** One of the Mate's pages below its own, drawn in the column with a trail back. */
  readonly sub: MateSubPage | undefined;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
}) {
  const tree = useAtomValue(menuTreeAtom);
  // The project of the Mate it last showed: Set up Mate's birth lists it by a new key until it ends.
  // Kept per link, so another Mate's link never falls back to this one.
  const [shown, setShown] = useState<{ readonly routeKey: string; readonly projectId: string }>();
  const target = mateSettingsTarget(
    tree,
    groupId,
    routeKey,
    shown?.routeKey === routeKey ? shown.projectId : null,
  );
  const mateKey = target.kind === "mate" || target.kind === "coming" ? target.member.key : routeKey;
  const shownNow =
    target.kind === "mate"
      ? target.projectId
      : target.kind === "coming"
        ? target.member.projectId
        : null;
  if (shownNow !== null && (shown?.routeKey !== routeKey || shown.projectId !== shownNow)) {
    setShown({ routeKey, projectId: shownNow });
  }
  const orgId = useAccountOrgId();
  // The page's Mate as the project's Mates list marks it (`projectMates`).
  const member = useProjection(
    projectMates,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  )?.find((mate) => mate.key === mateKey);
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  switch (target.kind) {
    case "moved":
      return <Navigate {...mateSettingsLocation(target.groupId, mateKey, sub)} replace />;
    case "loading":
      return <MatePageLoading />;
    case "unavailable":
      return (
        <MatePageUnavailable
          cause={
            tree.state === "refused"
              ? "The Mates list was refused."
              : "The Mates list couldn’t be read."
          }
          title="Mate settings are unavailable"
        />
      );
    case "missing":
      return (
        <MatePageUnavailable
          line="It was deleted, or moved to a project you do not reach"
          title="This Mate is not here"
        />
      );
    case "no-access":
      return (
        <MatePageUnavailable
          line={`An Owner or Admin of ${organization ?? "this organization"} can give it to you`}
          title="You have no access to this Mate"
        />
      );
    case "coming":
      if (member === undefined) return <MatePageLoading />;
      return <ComingMatePage member={member} />;
    case "mate":
      if (member === undefined) return <MatePageLoading />;
      if (sub === "entries")
        return (
          <MateEntries
            key={target.projectId}
            projectId={target.projectId}
            groupId={groupId}
            mate={mateKey}
            section={false}
          />
        );
      return (
        <ExistingMatePage
          addresses={addresses}
          groupId={groupId}
          mateKey={mateKey}
          member={member}
          organization={organization}
          projectId={target.projectId}
          sub={sub}
        />
      );
  }
}

/** A Mate still being made: its state, its birth's own presses and Delete. */
function ComingMatePage({ member }: { readonly member: ProjectMate }) {
  const navigate = useNavigate();
  const openMate = useOpenMate();
  const { name, face, chip, line, birthId } = useComingMateReading(member);
  const actions = useMateActions();
  const offers = matePageOffers(birthId === undefined ? [] : actions.birthActionsFor(birthId));
  const { projectId } = member;
  return (
    <MatePageView
      agents={undefined}
      automated={member.automated}
      dialogs={actions.dialogs}
      face={face}
      fix={undefined}
      fixedBy={undefined}
      menu={matePageMenu(offers)}
      name={name}
      operation={
        offers.recovery.length === 0
          ? undefined
          : { cause: actions.trouble ?? line ?? "Setting up stopped.", presses: offers.recovery }
      }
      openConversation={() => {
        if (projectId === null) void navigate(newProjectView(member.key));
        else openMate({ projectId });
      }}
      readsConversation={false}
      state={{ word: chip.label, tone: chip.tone, cause: undefined, fix: undefined }}
      trouble={offers.recovery.length === 0 ? actions.trouble : null}
      costAndVersion={{
        costCents: undefined,
        version: {
          title: "Mate",
          line: line ?? "Setting up…",
          ...(chip.needsAttention && { tone: "failed" }),
        },
        primary: false,
      }}
      whose={undefined}
    />
  );
}

function ExistingMatePage({
  member,
  projectId,
  groupId,
  organization,
  mateKey,
  sub,
  addresses,
}: {
  readonly member: ProjectMate;
  readonly projectId: string;
  readonly groupId: string;
  readonly organization: string | undefined;
  readonly mateKey: string;
  readonly sub: MateSubPage | undefined;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
}) {
  const actions = useMateActions({ page: projectId });
  // Its menu stands from HQ's word before Zerops has said anything of its project.
  const { candidate, menu: verbs, unread, recordUnread } = actions.page;
  const { linkTarget } = useEnvironmentLinks();
  const environmentId = linkTarget({
    key: candidate?.key ?? projectId,
    project: { id: projectId },
  });
  const reading = useMateConfigurationReading(
    member,
    projectId,
    candidate,
    environmentId,
    organization,
    { page: true },
  );
  const { name, face, orgId, chip, automatedKey, deletion } = reading;
  const reachReading = useProjection(
    readerReach,
    orgId === null ? null : { orgId, projectId },
    NO_REACH,
  );
  const reach = matePageReach(reachReading, mateGoing(deletion));
  const { writable } = reach;
  // Its live rows read the Mate for whoever it opens for; its verbs stay `writable`'s.
  const controlsEnvironment = reach.live ? environmentId : undefined;
  useMateScreenLease(reach.live ? projectId : null);
  const capabilities = useProjectCapabilities(reach.live ? projectId : undefined);
  const platformAccess = capabilities.read;
  // What How it works will hold, while HQ's word on the reader and Zerops' on their role are read:
  // its rows stand in their places from the first frame, not 0.35 s later over Services.
  const { up } = useMateRow(projectId);
  const reachUnsaid = !reachReading.said;
  const accessUnknown = reachUnsaid || (reach.live && !capabilities.projectAccessKnown);
  // Its server's rows (Persona, Tools) while the link that reaches it is found: HQ has not said
  // whether the reader reaches it, or it does and its link is not known yet (0.35 s on a first visit).
  const serverComing = up && (reachUnsaid || (reach.live && environmentId === undefined));
  const vault = useProjectVault(platformAccess && orgId !== null ? projectId : null);
  // The Vault is Zerops' own: its row stands whether or not this tab reaches the Mate's server.
  const vaultLine =
    platformAccess && orgId !== null
      ? vaultCount(vault).words
      : accessUnknown
        ? READING_VALUES
        : undefined;
  const values = useValues(
    sub === "vault" && platformAccess && orgId !== null ? { orgId, projectId } : null,
    vault,
  );
  const navigate = useNavigate();
  const { signIn: standing, connection, operationLine } = reading;
  const offers = matePageOffers(
    matePageReadingEntries(verbs, {
      stop: unread && writable && reading.stop === undefined && !reading.noContainer,
      // Its project alone decides Rename; its container need not have answered.
      rename: unread && candidate === undefined && writable && reach.update,
      record: recordUnread,
    }),
  );
  const openMate = useOpenMate();
  const openConversation = useOpenTaskConversation();
  const card = useProjection(
    mateCards,
    orgId === null ? null : { orgId, groupId, cost: true },
    NO_CARDS,
  ).cards.find(({ key }) => key === mateKey);
  const state =
    card === undefined
      ? { word: chip.label, tone: chip.tone, cause: undefined, fix: undefined }
      : mateCardState(card, chip.canWork ?? chip);
  const { press, fixedBy } = matePageFix(state);
  // No computer: Set up Mate, the projects screen's own, confirmed as its card confirms it.
  const setUp = useMateSetUpPress(reading.noContainer ? projectId : null, candidate);
  const fixAction =
    press?.verb === "start"
      ? offers.start
      : press?.verb === "restart"
        ? offers.restart
        : press?.verb === "setUp" && setUp.press !== undefined
          ? { disabled: setUp.busy, onSelect: setUp.press }
          : undefined;
  const { version } = useProjection(
    matePage,
    orgId === null ? null : { orgId, projectId },
    NO_PAGE,
  );
  const agentEnvironment = automatedKey === undefined ? (controlsEnvironment ?? null) : null;
  const signIn = useZeropsAgentSignInDialog(agentEnvironment);
  const phase = useEnvironment(controlsEnvironment ?? null)?.connection.phase;
  const connected = phase === "connected";
  // Its first connection is under way: How it works draws the rows it will have, held, so they
  // do not push the page down half a second later.
  const arriving = phase === "available" || phase === "connecting";
  const spent = useAutomatedSpend(groupId, member.automated);
  const recovering = offers.recovery.length > 0;
  // A stopped operation holds the Mate until End or Continue; a failed hand-over left it as it was.
  const stopped = offers.recovery.some((press) => press.word !== HAND_OVER_AGAIN);
  const operationReason =
    operationLine !== undefined && "text" in operationLine ? operationLine.text : undefined;
  const operationCause = recovering
    ? (actions.trouble ?? operationReason ?? "The operation stopped.")
    : undefined;
  const lead = useMateLead({
    connection,
    environmentId: reach.live ? (environmentId ?? null) : null,
    name,
    version,
    stop: reading.stop,
    held:
      operationLine?.kind === "deleting" ||
      operationLine?.kind === "moving" ||
      operationLine?.kind === "restarting" ||
      operationLine?.kind === "handing-over" ||
      operationLine?.kind === "mate-changing",
    operationStopped: operationLine?.kind === "move-stopped" || stopped,
    projectChange: reading.projectChange,
    restart: reading.restart,
    recovery: offers.recovery,
    recoveryReason: stopped ? operationCause : undefined,
    mayConnect: reading.person?.entry !== "read_only" && reading.person?.entry !== "none",
    operates: reading.person?.entry === "operates",
    mayUpdate: reach.update,
    headHasPrimary: fixAction !== undefined,
  });
  const pageLink = (page: MateSubPage) => (
    <MatePageLink groupId={groupId} mate={mateKey} sub={page} />
  );
  const services = useMateServices(reach.live ? projectId : undefined);
  if (sub !== undefined) {
    const body =
      sub === "persona" ? (
        controlsEnvironment === undefined ? null : (
          <Suspense fallback={<Loading label="Reading Persona" shape="lines" />}>
            <MatePersonaPanel
              environmentId={controlsEnvironment}
              key={controlsEnvironment}
              mate={name}
              presentation="page"
              writable={writable}
            />
          </Suspense>
        )
      ) : sub === "agents" ? (
        controlsEnvironment === undefined ? null : (
          <Suspense fallback={<Loading label="Reading tools" shape="rows" />}>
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
            domain={addresses.domain}
            intent={addresses.intent}
            orgId={orgId}
            place={{ kind: "mate", name }}
            projectId={projectId}
          />
        ) : null
      ) : platformAccess && orgId !== null ? (
        <ValuesVaultBody kind={values.kind}>
          <ProjectVaultPanel
            actor="mate"
            body={ValuesVault}
            offerOf={values.offerOf}
            onWritten={(change) => recordVaultWrite(projectId, change)}
            project={{ orgId, projectId }}
            who={{ kind: "mate", name, tint: face.tint, shape: face.shape }}
          />
        </ValuesVaultBody>
      ) : null;
    return (
      <SettingsSubPage
        line={sub === "vault" ? valuesPageLine(values.kind) : undefined}
        trail={[
          { label: name, onClick: () => void navigate(mateSettingsLocation(groupId, mateKey)) },
          { label: MATE_SUB_PAGE_TITLES[sub] },
        ]}
      >
        {body ?? <MatePageNotRead />}
      </SettingsSubPage>
    );
  }
  return (
    <MatePageView
      agents={
        automatedKey === undefined ? (
          <ZeropsAgentSettings
            environmentId={agentEnvironment}
            mateName={name}
            openAgentSignIn={signIn.openFor}
            orgId={orgId ?? undefined}
            projectId={projectId}
            section
            signInDemanded={standing.kind === "needs-sign-in" && standing.canSignIn}
            writable={reach.writable}
          />
        ) : (
          <Section title="Agents">
            <Card size="rows">
              <AutomatedAgentSettingsRow
                organization={automatedKey.organization}
                keyRefused={openCodeKeyRefused(chip.reportedError)?.whose === "organization"}
                outOfCredit={mateOutOfCredit(chip.reportedError)}
                spent={mateSpent(spent, projectId)}
              />
            </Card>
          </Section>
        )
      }
      automated={automatedKey !== undefined}
      entries={
        <MateEntries
          key={projectId}
          projectId={projectId}
          groupId={groupId}
          mate={mateKey}
          section
        />
      }
      dialogs={
        <>
          {actions.dialogs}
          {signIn.dialog}
          {setUp.dialog}
          {setUp.failure}
        </>
      }
      face={face}
      fix={
        press === undefined || fixAction === undefined
          ? undefined
          : { label: press.label, disabled: fixAction.disabled, onSelect: fixAction.onSelect }
      }
      fixedBy={fixedBy}
      howItWorks={
        controlsEnvironment === undefined ? (
          // Not reached: the section keeps its place with the rows HQ answers; while its link is
          // found, a Mate that is up holds the rows its server brings.
          <MateHowItWorks
            connected={serverComing}
            open={pageLink}
            persona={undefined}
            tools={undefined}
            vault={vaultLine}
          />
        ) : (
          <LiveMateHowItWorks
            arriving={arriving}
            connected={connected}
            environmentId={controlsEnvironment}
            name={name}
            open={pageLink}
            vault={vaultLine}
            writable={reach.writable}
          />
        )
      }
      menu={matePageMenu(offers)}
      name={name}
      operation={
        operationCause === undefined
          ? undefined
          : { cause: operationCause, presses: offers.recovery }
      }
      openConversation={
        reach.openConversation ? () => openMate(candidate ?? { projectId }) : undefined
      }
      readsConversation={reach.readOnly}
      state={state}
      trouble={operationCause === undefined ? actions.trouble : null}
      access={reach.live ? <ObserveNotice name={name} projectId={projectId} /> : undefined}
      costAndVersion={{
        costCents: card?.costCents,
        version: lead.version,
        primary: lead.primary === "version",
        onCheck: lead.onCheck,
        onUpdate: lead.onUpdate,
        onOpenHeld: reach.openConversation
          ? (conversationId) => openConversation({ mateProjectId: projectId, conversationId })
          : undefined,
      }}
      whose={card?.whose}
      services={reach.live ? <MateServiceList services={services} /> : undefined}
      mainPreview={<MateMainPreview form="page" groupId={groupId} mateProjectId={projectId} />}
      follow={<FollowSettingsFold level={{ level: "mate", projectId }} />}
      asks={<MateAsksSetting name={name} projectId={projectId} />}
    />
  );
}

/** How it works wired to the Mate's own server: its persona, its tools, and its Vault's count. */
function LiveMateHowItWorks({
  environmentId,
  arriving,
  connected,
  name,
  open,
  vault,
  writable,
}: {
  readonly environmentId: EnvironmentId;
  readonly name: string;
  readonly arriving: boolean;
  readonly connected: boolean;
  readonly open: (page: MateSubPage) => ReactElement;
  readonly vault: ReactNode | undefined;
  readonly writable: boolean;
}) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const access = useMateRunsAs(environmentId);
  const tools = useMcpServers({ environmentId, threadId: undefined }).state;
  const voice = useMateSound(environmentId);
  return (
    <MateHowItWorks
      persona={settings === null ? undefined : (settings.persona?.name ?? null)}
      tools={
        tools.error !== null && connected
          ? "failed"
          : tools.list === null
            ? undefined
            : enabledMateToolNames(tools.list.servers)
      }
      vault={vault}
      connected={connected || arriving}
      open={open}
      accessRefusal={access?.refusal ?? null}
      access={
        access === null || !writable || !connected ? undefined : (
          <Suspense fallback={null}>
            <LazyMateAccessSelect access={access} name={`${name}’s access`} />
          </Suspense>
        )
      }
      voice={
        voice === null ? undefined : (
          <VoicePick
            choices={VOICE_SOUNDS}
            name={`${name}’s voice`}
            onPick={voice.pick}
            value={voice.sound}
          />
        )
      }
    />
  );
}
