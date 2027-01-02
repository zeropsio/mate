import { useAtomValue } from "@effect/atom-react";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { mateGoing } from "@t3tools/client-runtime/data";
import type { MateCardsRead } from "@t3tools/client-runtime/data/mateCard";
import {
  matePage,
  projectMates,
  readerReach,
  type MatePageFacts,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateCards } from "@t3tools/client-runtime/data/projections/work";
import { mateOutOfCredit } from "@t3tools/client-runtime/data/mateStatus";
import { MATE_MOVED_AWAY_LINE, MOVED_AWAY } from "@t3tools/client-runtime/zerops/movedAway";
import type { EnvironmentId } from "@t3tools/contracts";
import { openCodeKeyRefused } from "@t3tools/shared/openCodeKeyProviders";
import { Atom } from "effect/reactivity";
import { Suspense, useState, type ComponentProps, type ReactNode, type ReactElement } from "react";

import { appLazy } from "~/lib/appChunks";

import {
  LazyMateAccessSelect,
  McpPanel,
  MatePersonaPanel,
} from "~/components/ConversationLazyPanels";
import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { AutomatedAgentSettingsRow } from "~/components/zerops/AutomatedAgentSettingsRow";
import { FollowSettings } from "~/components/zerops/FollowSettings";
import { useMateAgentLeft } from "~/components/zerops/mateAgentLeft";
import { PlaceAddressesPage } from "~/components/zerops/addresses/PlaceAddressesPage";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { MateMainPreview, MateWorkRow } from "~/components/zerops/place/MateMainPreview";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { PersonAvatar } from "~/components/zerops/primitives";
import {
  ACCESS_TITLE,
  AccessHelp,
  AgentsHelp,
  DomainsHelp,
  PersonaHelp,
  PressesHelp,
  VaultHelp,
} from "~/components/zerops/project/projectHelp";
import { mateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { useMateSetUpPress } from "~/components/zerops/useMateSetUpPress";
import { useZeropsAgentSignInDialog } from "~/components/zerops/useZeropsAgentSignInDialog";
import { ProjectVaultPanel } from "~/components/zerops/vault/VaultPanelContainer";
import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import { useEnvironment } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { HAND_OVER_AGAIN } from "~/zerops/mateHandOver.logic";
import { menuTreeAtom } from "~/zerops/menuRows";
import { newProjectView } from "~/zerops/newProjectBirth";
import { useProjectVault } from "~/zerops/useProjectVault";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMateEntriesMine } from "~/zerops/useMateEntries";
import { useMateRow } from "~/zerops/useMateRow";
import { useMateRunsAs } from "~/zerops/useMateRunsAs";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useOpenTaskConversation } from "~/zerops/useBoardTasks";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { recordVaultWrite } from "~/zerops/vaultTurnNotes";

import { PlaceAccessPeople } from "../access/AccessSection";
import { ServiceMarkTile } from "../places/PlaceServiceList";
import { PageRow, PageRows, RowSeat } from "../pageRows";
import { backToProject, PageTop } from "../PageTop";
import { MatePageLink } from "../SettingsSubPage";
import type { MateSubPage, SettingsSearch } from "../settingsNext.logic";
import { useValues } from "../values/useValues";
import { vaultCount } from "../values/values.logic";
import { ValuesVault } from "../values/ValuesVault";
import { MateAsksSetting } from "./MateAsksSetting";
import { MateEntries } from "./MateEntries";
import {
  MateNeeds,
  MatePageLoading,
  MatePageNotRead,
  MatePageUnavailable,
  MatePageView,
  MateVersion,
  mateSubPageTitle,
  versionNeedsYou,
  type MateDoorEntry,
  type MatePagePress,
} from "./MatePageView";
import { MateServicesSection, useMateServices } from "./MateServices";
import {
  mateSettingsLocation,
  mateSettingsTarget,
  matePageFix,
  matePageMenu,
  matePageOffers,
  settingsMateRowReading,
  matePageReach,
  matePageReadingEntries,
} from "./mates.logic";
import { ObserveNotice } from "./ObserveCredentialControl";
import { useComingMateReading, useMateConfigurationReading } from "./useMateConfigurationReading";
import { useMateLead } from "./useMateLead";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_CARDS = Atom.make<MateCardsRead>({ read: "reading", cards: [], whoseTogether: undefined });
const NO_PAGE = Atom.make<MatePageFacts>({ version: undefined });
const NO_SETTINGS = Atom.make(null);
/** The Agents page's code loads when it is first opened: the project's own page never draws it. */
const LazyMateAgents = appLazy(() =>
  import("~/components/zerops/ZeropsAgentSettings").then((module) => ({
    default: module.ZeropsAgentSettings,
  })),
);
/** A Vault row's what while whether the reader reads its values is not known yet. */
const READING = <Loading label="Reading" quiet shape="line" />;

const NO_REACH = Atom.make<ReturnType<typeof readerReach.derive>>({
  said: false,
  doors: { read: false, work: false, administer: false, operate: false },
  conversation: { read: false, write: false, live: false },
});

/** The way back to a Mate's own page from a page below it. */
const backToMate = (groupId: string, mate: string) => (
  <Link {...mateSettingsLocation(groupId, mate)} />
);

/** What each page's words mean; *Who came in* says what it is in a line of its own. */
const SUB_PAGE_HELP: Partial<Record<MateSubPage, ReactElement>> = {
  agents: <AgentsHelp />,
  persona: <PersonaHelp />,
  addresses: <DomainsHelp />,
  vault: <VaultHelp />,
  settings: <PressesHelp />,
};

/**
 * A Mate's page under its project, or one of its pages below it: it finds the Mate a saved link
 * names, and draws its page over its answers (`mateCards`, `mateMainPreviewOf`, `readerReach`,
 * `MateState` through its verbs, the agent answers, its configuration, its rules, its version).
 */
export function MateSettingsPage({
  groupId,
  mateKey: routeKey,
  sub,
  addresses,
  access,
}: {
  /** The project's access changes and asks, read once for every page under it. */
  readonly access: ComponentProps<typeof PlaceAccessPeople>["reads"];
  readonly groupId: string;
  readonly mateKey: string;
  /** One of the Mate's pages below its own. */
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
  const back = sub === undefined ? backToProject(groupId) : backToMate(groupId, mateKey);
  switch (target.kind) {
    case "moved":
      return <Navigate {...mateSettingsLocation(target.groupId, mateKey, sub)} replace />;
    case "loading":
      return <MatePageLoading back={back} />;
    case "unavailable":
      return (
        <MatePageUnavailable
          back={back}
          cause={
            tree.state === "refused"
              ? "The Mates list was refused."
              : "The Mates list couldn’t be read."
          }
          title="This Mate can’t be read"
        />
      );
    case "missing":
      return (
        <MatePageUnavailable
          back={back}
          line="It was deleted, or moved to a project you do not reach"
          title="This Mate is not here"
        />
      );
    case "no-access":
      return (
        <MatePageUnavailable
          back={back}
          line={`An Owner or Admin of ${organization ?? "this organization"} can give it to you`}
          title="You have no access to this Mate"
        />
      );
    case "coming":
      if (member === undefined) return <MatePageLoading back={back} />;
      return <ComingMatePage groupId={groupId} member={member} />;
    case "mate":
      if (member === undefined) return <MatePageLoading back={back} />;
      if (sub === "entries")
        return (
          <MateEntries
            key={target.projectId}
            projectId={target.projectId}
            groupId={groupId}
            mate={mateKey}
          />
        );
      return (
        <ExistingMatePage
          access={access}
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

/** A Mate still being made: how its making stands, its birth's own presses, and its conversation. */
function ComingMatePage({
  groupId,
  member,
}: {
  readonly groupId: string;
  readonly member: ProjectMate;
}) {
  const navigate = useNavigate();
  const openMate = useOpenMate();
  const { name, chip, line, birthId } = useComingMateReading(member);
  const actions = useMateActions();
  const offers = matePageOffers(birthId === undefined ? [] : actions.birthActionsFor(birthId));
  const { projectId } = member;
  const presses = matePageMenu(offers).flat();
  return (
    <MatePageView
      back={backToProject(groupId)}
      dialogs={actions.dialogs}
      doors={[]}
      name={name}
      needs={
        <MateNeeds
          fix={undefined}
          fixedBy={undefined}
          operation={
            offers.recovery.length === 0
              ? undefined
              : {
                  cause: actions.trouble ?? line ?? "Setting up stopped.",
                  presses: offers.recovery,
                }
          }
          state={{ cause: undefined, fix: undefined }}
          trouble={offers.recovery.length === 0 ? actions.trouble : null}
        />
      }
      open={() => <span />}
      openConversation={() => {
        if (projectId === null) void navigate(newProjectView(member.key));
        else openMate({ projectId });
      }}
      work={
        <PageRow
          fix={
            presses.length === 0 ? undefined : (
              <span className="flex gap-1.5">
                {presses.map(({ action, label, pressable, destructive }) => (
                  <Button
                    disabled={!pressable}
                    key={action.id}
                    onClick={action.onSelect}
                    size="sm"
                    variant={destructive ? "destructive-ghost" : "secondary"}
                  >
                    {label}
                  </Button>
                ))}
              </span>
            )
          }
          lead={
            <RowSeat>
              <Dot tone={chip.cannotWork ? "danger" : "info"} />
            </RowSeat>
          }
          line={line ?? "Setting up…"}
          title={chip.label}
        />
      }
    />
  );
}

function ExistingMatePage({
  access,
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
  readonly access: ComponentProps<typeof PlaceAccessPeople>["reads"];
}) {
  const actions = useMateActions({ page: projectId });
  // Its verbs stand from HQ's word before Zerops has said anything of its project.
  const { candidate, menu: verbs, unread, recordUnread } = actions.page;
  const { linkTarget } = useEnvironmentLinks();
  const environmentId = linkTarget({
    key: candidate?.key ?? projectId,
    project: { id: projectId },
  });
  const reading = useMateConfigurationReading(member, projectId, candidate, organization);
  const { name, face, orgId, chip, automatedKey, deletion } = reading;
  const reachReading = useProjection(
    readerReach,
    orgId === null ? null : { orgId, projectId },
    NO_REACH,
  );
  // Its doors stand in their places from the first frame, while HQ's word on the reader and
  // Zerops' on their role are read.
  const { up, elsewhereSince } = useMateRow(projectId);
  // Another organization has its project now: nothing of its computer is read or pressed from here.
  const moved = elsewhereSince !== undefined;
  const reached = matePageReach(reachReading, mateGoing(deletion));
  const reach = moved ? { ...reached, live: false, writable: false, update: false } : reached;
  const { writable } = reach;
  // Its live rows read the Mate for whoever it opens for; its verbs stay `writable`'s.
  const controlsEnvironment = reach.live ? environmentId : undefined;
  useMateScreenLease(reach.live ? projectId : null);
  const capabilities = useProjectCapabilities(reach.live ? projectId : undefined);
  const platformAccess = capabilities.read;
  const reachUnsaid = !moved && !reachReading.said;
  const accessUnknown = reachUnsaid || (reach.live && !capabilities.projectAccessKnown);
  // Its server's doors (Persona) while the link that reaches it is found: HQ has not said whether
  // the reader reaches it, or it does and its link is not known yet (0.35 s on a first visit).
  const serverComing = up && (reachUnsaid || (reach.live && environmentId === undefined));
  const vault = useProjectVault(platformAccess && orgId !== null ? projectId : null);
  // The Vault is Zerops' own: its door stands whether or not this tab reaches the Mate's server.
  const counted = vaultCount(vault);
  const vaultWhat =
    platformAccess && orgId !== null
      ? counted.values === undefined
        ? vault.status === "failed"
          ? counted.words
          : READING
        : counted.words
      : accessUnknown
        ? READING
        : undefined;
  const values = useValues(
    sub === "vault" && platformAccess && orgId !== null ? { orgId, projectId } : null,
    vault,
  );
  const { signIn: standing, operationLine } = reading;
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
  const state = settingsMateRowReading(card, chip, offers);
  const { press, fixedBy } = matePageFix(state);
  // No computer: Set up Mate, the projects screen's own, confirmed as its card confirms it.
  const setUp = useMateSetUpPress(reading.noContainer ? projectId : null, candidate);
  const fixAction =
    press?.verb === "start"
      ? offers.start
      : press?.verb === "restart"
        ? offers.restart
        : press?.verb === "handOver"
          ? offers.handOver
          : press?.verb === "setUp" && setUp.press !== undefined
            ? { disabled: setUp.busy || setUp.held, onSelect: setUp.press }
            : undefined;
  const { version } = useProjection(
    matePage,
    orgId === null ? null : { orgId, projectId },
    NO_PAGE,
  );
  const agentEnvironment = automatedKey === undefined ? (controlsEnvironment ?? null) : null;
  const signIn = useZeropsAgentSignInDialog(agentEnvironment);
  const phase = useEnvironment(controlsEnvironment ?? null)?.connection.phase;
  // Its persona, as its own server holds it: the Persona door says its name.
  const persona = useAtomValue(
    controlsEnvironment === undefined
      ? NO_SETTINGS
      : serverEnvironment.settingsValueAtom(controlsEnvironment),
  );
  const connected = phase === "connected";
  // Its first connection is under way: its Persona door holds its place.
  const arriving = phase === "available" || phase === "connecting";
  const spent = useAutomatedSpend(groupId, member.automated);
  const left = useMateAgentLeft(agentEnvironment, projectId);
  const mine = useMateEntriesMine(projectId);
  const recovering = offers.recovery.length > 0;
  // A stopped operation holds the Mate until End or Continue; a failed hand-over left it as it was.
  const stopped = offers.recovery.some((recovery) => recovery.word !== HAND_OVER_AGAIN);
  const operationCause = recovering
    ? (actions.trouble ?? state.cause ?? "The operation stopped.")
    : undefined;
  const lead = useMateLead({
    away: reading.away,
    environmentId: reach.live ? (environmentId ?? null) : null,
    name,
    version,
    stop: reading.stop,
    held: reading.held,
    operationStopped: operationLine?.kind === "move-stopped" || stopped,
    recovery: offers.recovery,
    mayConnect: reading.person?.entry !== "read_only" && reading.person?.entry !== "none",
    operates: reading.person?.entry === "operates",
    mayUpdate: reach.update,
    headHasPrimary: fixAction !== undefined,
  });
  const services = useMateServices(reach.live ? projectId : undefined);
  const owner = reading.person?.owner ?? null;
  // Its own row on Settings; among what needs the person, with the dot that says why.
  const versionRow = (seat?: ReactNode) => (
    <MateVersion
      lead={seat}
      onCheck={lead.onCheck}
      onOpenHeld={
        reach.openConversation
          ? (conversationId) => openConversation({ mateProjectId: projectId, conversationId })
          : undefined
      }
      onUpdate={lead.onUpdate}
      primary={lead.primary === "version"}
      version={lead.version}
    />
  );
  const top = (page: MateSubPage) => (press: ReactNode) => (
    <PageTop
      back={backToMate(groupId, mateKey)}
      help={SUB_PAGE_HELP[page]}
      name={mateSubPageTitle(page, name)}
      press={press}
    />
  );
  const dialogs = (
    <>
      {actions.dialogs}
      {signIn.dialog}
      {setUp.dialog}
      {setUp.failure}
    </>
  );

  if (sub === "agents")
    return (
      <PageBody data-mate-page="agents">
        {automatedKey === undefined ? (
          <Suspense
            fallback={
              <>
                {top("agents")(null)}
                <Loading label="Reading agents" shape="rows" />
              </>
            }
          >
            <LazyMateAgents
              environmentId={agentEnvironment}
              face={<MateFace {...face} size={20} state="idle" />}
              mateName={name}
              openAgentSignIn={signIn.openFor}
              orgId={orgId ?? undefined}
              projectId={projectId}
              signInDemanded={standing.kind === "needs-sign-in" && standing.canSignIn}
              top={top("agents")}
              writable={reach.writable}
            />
          </Suspense>
        ) : (
          <>
            {top("agents")(null)}
            <PageRows>
              <AutomatedAgentSettingsRow
                organization={automatedKey.organization}
                keyRefused={openCodeKeyRefused(chip.reportedError)?.whose === "organization"}
                outOfCredit={mateOutOfCredit(chip.reportedError)}
                spent={mateSpent(spent, projectId)}
              />
            </PageRows>
          </>
        )}
        {controlsEnvironment === undefined ? null : (
          <Suspense fallback={<Loading label="Reading tools" shape="rows" />}>
            <McpPanel
              environmentId={controlsEnvironment}
              key={controlsEnvironment}
              mateName={name}
              presentation={{ kind: "page" }}
              writable={writable}
            />
          </Suspense>
        )}
        {dialogs}
      </PageBody>
    );
  if (sub === "persona")
    return (
      <PageBody data-mate-page="persona">
        {controlsEnvironment === undefined ? (
          <>
            {top("persona")(null)}
            <MatePageNotRead />
          </>
        ) : (
          <Suspense
            fallback={
              <>
                {top("persona")(null)}
                <Loading label="Reading Persona" shape="rows" />
              </>
            }
          >
            <MatePersonaPanel
              environmentId={controlsEnvironment}
              key={controlsEnvironment}
              mate={name}
              presentation="page"
              top={top("persona")}
              writable={writable}
            />
          </Suspense>
        )}
      </PageBody>
    );
  if (sub === "addresses")
    return (
      <PageBody data-mate-page="addresses">
        {top("addresses")(null)}
        {platformAccess && orgId !== null ? (
          <PlaceAddressesPage
            domain={addresses.domain}
            intent={addresses.intent}
            orgId={orgId}
            place={{ kind: "mate", name }}
            projectId={projectId}
          />
        ) : (
          <MatePageNotRead />
        )}
      </PageBody>
    );
  // Until HQ says whether this person edits, the page's line alone: its press comes with the body.
  if (sub === "vault")
    return !platformAccess || orgId === null || values.kind === "pending" ? (
      <PageBody data-mate-page="vault">
        {top("vault")(null)}
        {platformAccess && orgId !== null ? (
          <Loading count={3} label="Reading values" shape="rows" />
        ) : (
          <MatePageNotRead />
        )}
      </PageBody>
    ) : (
      <div data-mate-page="vault">
        <ProjectVaultPanel
          actor="mate"
          body={ValuesVault}
          look="page"
          offerOf={values.offerOf}
          onWritten={(change) => recordVaultWrite(projectId, change)}
          project={{ orgId, projectId }}
          top={{
            name: mateSubPageTitle("vault", name),
            back: backToMate(groupId, mateKey),
            help: <VaultHelp />,
          }}
          who={{ kind: "mate", name, tint: face.tint, shape: face.shape }}
        />
      </div>
    );
  if (sub === "settings")
    return (
      <PageBody data-mate-page="settings">
        {top("settings")(null)}
        <PageRows>
          <PageRow
            fix={
              <PressGroup
                presses={[
                  offers.face === undefined ? undefined : { ...offers.face, label: "Change face…" },
                  offers.rename === undefined ? undefined : { ...offers.rename, label: "Rename…" },
                ]}
              />
            }
            lead={<MateFace {...face} size={32} state="idle" />}
            title={name}
          />
          <PageRow
            badges={
              <Text render={<span />} variant="meta">
                Owner
              </Text>
            }
            end={
              <PressGroup
                presses={[
                  offers.handOver === undefined
                    ? undefined
                    : { ...offers.handOver, label: "Hand over…" },
                ]}
              />
            }
            lead={
              owner === null ? (
                <PersonAvatar nobody size={32} />
              ) : (
                <PersonAvatar name={owner.name} picture={owner.avatarUrl} size={32} />
              )
            }
            title={
              owner === null
                ? (card?.whose ?? "Nobody")
                : reading.person?.mine === true
                  ? `${owner.name} (you)`
                  : owner.name
            }
          />
          {moved ? null : (
            <PageRow
              badges={
                version === undefined ? undefined : (
                  <Text render={<span />} variant="meta">
                    {version}
                  </Text>
                )
              }
              fix={
                <PressGroup
                  presses={[
                    offers.restart === undefined
                      ? undefined
                      : { ...offers.restart, label: "Restart" },
                    offers.stop === undefined ? undefined : { ...offers.stop, label: "Stop" },
                    offers.move === undefined
                      ? undefined
                      : { ...offers.move, label: "Change project…" },
                  ]}
                />
              }
              lead={<ServiceMarkTile mark="computer" size="md" />}
              title={`${name}’s computer`}
            />
          )}
          {/* Its version stands beside its name: a row of its own only for a newer one or an update that failed. */}
          {versionNeedsYou(lead.version) || lead.version.busy === true
            ? versionRow(<RowSeat />)
            : null}
        </PageRows>
        {(controlsEnvironment === undefined || !writable) && offers.bell === undefined ? null : (
          <PageRows>
            {controlsEnvironment === undefined || !writable ? null : (
              <MateAccessRow
                connected={connected}
                environmentId={controlsEnvironment}
                name={name}
              />
            )}
            {offers.bell === undefined ? null : (
              <PageRow
                end={
                  <PressGroup
                    presses={[{ ...offers.bell, label: offers.bell.label ?? "Notify" }]}
                  />
                }
                title="Notifications"
              />
            )}
          </PageRows>
        )}
        {moved ? null : (
          <>
            <MateAsksSetting name={name} projectId={projectId} />
            <FollowSettings level={{ level: "mate", projectId }} />
            <Section help={<AccessHelp />} title={ACCESS_TITLE}>
              <PlaceAccessPeople groupId={groupId} projectId={projectId} reads={access} />
            </Section>
          </>
        )}
        {offers.delete === undefined ? null : (
          <PageRows>
            <PageRow
              end={
                <Button
                  disabled={offers.delete.disabled}
                  onClick={offers.delete.onSelect}
                  size="sm"
                  variant="destructive-ghost"
                >
                  Delete…
                </Button>
              }
              line={
                offers.delete.why ??
                (moved
                  ? "Nothing is deleted in the organization that has it now"
                  : "Its computer and what is on it go with it")
              }
              title={`Delete ${name}`}
            />
          </PageRows>
        )}
        {dialogs}
      </PageBody>
    );

  const doors: ReadonlyArray<MateDoorEntry> = [
    ...(automatedKey !== undefined
      ? [{ id: "agents" as const, what: mateSpent(spent, projectId) }]
      : writable
        ? [{ id: "agents" as const, what: left }]
        : []),
    ...(connected || arriving || serverComing
      ? [
          {
            id: "persona" as const,
            what: persona === null ? READING : (persona.persona?.name ?? "None"),
          },
        ]
      : []),
    ...(vaultWhat === undefined ? [] : [{ id: "vault" as const, what: vaultWhat }]),
    ...(mine === true ? [{ id: "entries" as const }] : []),
    { id: "settings" as const },
  ];
  return (
    <MatePageView
      app={
        moved ? undefined : (
          <MateMainPreview form="row" groupId={groupId} mateProjectId={projectId} />
        )
      }
      back={backToProject(groupId)}
      dialogs={dialogs}
      doors={doors}
      name={name}
      needs={
        moved ? (
          <PageRow
            lead={
              <RowSeat>
                <Dot tone="neutral" />
              </RowSeat>
            }
            line={MATE_MOVED_AWAY_LINE}
            title={MOVED_AWAY}
          />
        ) : (
          <MateNeeds
            access={reach.live ? <ObserveNotice name={name} projectId={projectId} /> : undefined}
            fix={
              press === undefined || fixAction === undefined
                ? undefined
                : { label: press.label, disabled: fixAction.disabled, onSelect: fixAction.onSelect }
            }
            fixedBy={fixedBy}
            operation={
              operationCause === undefined
                ? undefined
                : { cause: operationCause, presses: offers.recovery }
            }
            state={state}
            trouble={operationCause === undefined ? actions.trouble : null}
            version={versionNeedsYou(lead.version) ? versionRow() : undefined}
          />
        )
      }
      open={(page) => <MatePageLink groupId={groupId} mate={mateKey} sub={page} />}
      openConversation={
        reach.openConversation && !moved ? () => openMate(candidate ?? { projectId }) : undefined
      }
      owner={
        owner === null || reading.person?.mine !== false
          ? undefined
          : { name: owner.name, picture: owner.avatarUrl }
      }
      services={reach.live ? <MateServicesSection services={services} /> : undefined}
      work={<MateWorkRow groupId={groupId} mateProjectId={projectId} name={name} />}
    />
  );
}

/** A row's presses side by side, each its verb's words; a verb held now stands not pressable. */
function PressGroup({
  presses,
}: {
  readonly presses: ReadonlyArray<
    (MatePagePress & { readonly why?: string | undefined }) | undefined
  >;
}) {
  const shown = presses.filter((one) => one !== undefined);
  if (shown.length === 0) return null;
  return (
    <span className="flex gap-1.5">
      {shown.map((one) => (
        <Button
          disabled={one.disabled}
          key={one.label}
          onClick={one.onSelect}
          size="sm"
          title={one.why}
          variant="secondary"
        >
          {one.label}
        </Button>
      ))}
    </span>
  );
}

/** What the Mate does without asking, in every chat, for whoever may write to it. */
function MateAccessRow({
  environmentId,
  name,
  connected,
}: {
  readonly environmentId: EnvironmentId;
  readonly name: string;
  readonly connected: boolean;
}) {
  const access = useMateRunsAs(environmentId);
  if (access === null || !connected) return null;
  return (
    <PageRow
      end={
        <Suspense fallback={null}>
          <LazyMateAccessSelect access={access} name={`${name}’s access`} />
        </Suspense>
      }
      line={
        access.refusal === null ? (
          "What your Mate does without asking"
        ) : (
          <Failure cause={access.refusal} role="alert" size="line" />
        )
      }
      title="Access"
    />
  );
}
