import type { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";
import { KeptGitQuestions } from "./KeptGitQuestions";
import { menuMateKeys, shownHqListNavigationAtom } from "@t3tools/client-runtime/data";
import { useAutomatedKey } from "~/zerops/useAutomationSettings";
import { useOrgOffers } from "../../zerops/useHqOffers";
import { useCodeStandings } from "../../zerops/useCodeStandings";
import { useAddMateDoor, type AddMateDoor } from "../../zerops/addMateDoor";
import { useNavigate } from "@tanstack/react-router";
import { codeStandingLine, projectDeleteOffered } from "@t3tools/client-runtime/zerops";
import { useNewMateGate } from "../../zerops/useNewMateGates";
import { showProjectParts } from "~/components/zerops/projectPartsShown";
import { environmentDoorLabel } from "~/zerops/putLive.logic";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { readMenuRowsMemory, writeMenuRowsMemory } from "~/zerops/mateIdentityMemory";
import { useHeldFor } from "~/zerops/useHeldFor";
import { hqNavigationAtom } from "~/state/zerops";
import { fadeFillOver } from "~/lib/loadFills";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import {
  mateAdmissionSummary,
  mateDeletionOfProject,
  mateGoing,
  projectMoveOf,
  mateRestartOf,
  mateProjectChangeOf,
  mateHandOverOf,
  type AgentAdmissionAttention,
} from "@t3tools/client-runtime/data";
import { useAccountOrgId, useProjection } from "../../zerops/ZeropsAccountData";
import { mateStatus } from "../../zerops/mateStatus.logic";
/**
 * The left menu's projects: each a heading, then its Mates, each with its
 * crew and its open changes.
 *
 * A project's heading is its name and its chips — one for its stage or
 * stages, one for production, each its word alone, turning amber or red when
 * something is wrong — and, while the project is folded, the faces of its
 * Mates, each in its state.
 * Folding or unfolding it never moves the heading.
 *
 * Under it, its Mates: the menu's own kind of row, the way a messenger lists
 * people. The face in its colour wears the conversation's state on the name's
 * line; the owner's picture comes before the name; at the right edge, when
 * the Mate last did something, or the run's clock; under the name, what the
 * person last asked, then the Mate's last words — or the step it is on, the
 * question it waits on, the error it stopped on (`mateRowView`). No word says
 * the state: the face, a dot and the words do. One band, the list's own,
 * lights the open Mate and slides to the next one opened
 * (`SidebarSelectedBand`).
 *
 * A Mate's crew stands one line under it (`SidebarCrewMinis`), lit with it as
 * one (`MateUnit`). Its open change rides its own row: the change's mark and
 * title on its line, and *Review* — the one door to merging — in its time's
 * place where the change waits on the viewer.
 * After the Mates come those being created, and the ones untouched for a week
 * folded behind their count; the projects with no work lately fold behind
 * theirs at the list's end.
 *
 * A project collapses to its heading, the usual sidebar gesture, and the menu
 * remembers it; opening one of its Mates' conversations opens it again. A
 * reload paints what the sources say as they answer: nothing of them is kept.
 *
 * Membership is `hasMate` — the project declares a Mate or a container backs
 * one, and never stage or production — not the live connection, so a
 * container going to sleep changes a face rather than rearranging the menu.
 * Grouping is `buildCanonicalGroupTree`, the same derivation the projects screen
 * uses, so the two surfaces can never disagree about which project an
 * environment is in; the colours are `assignCandidateMateTints`, likewise
 * shared. Which pull requests are a Mate's to answer for, and what the
 * chips say, are read from `groupFlow` — the same derivation the projects
 * page draws from, including recipe changes, so a chip never says what the
 * page would not.
 *
 * Everything else about the account lives on the projects screen. This is
 * where you work; that is where you manage.
 */
import { RunShimmer } from "../chat/RunShimmer";
import { useWarmIntent } from "../chat/warmTimeline";
import {
  assignCandidateMateTints,
  activityRanking,
  buildCanonicalGroupTree,
  groupFlow,
  inActivityOrder,
  hasMate,
  mateEnvironmentsEmptyReason,
  mateShapeOf,
  rankZeropsCandidateForListing,
  readZeropsMembership,
  selectMateEnvironments,
  listedStopComing,
  mateArrivingUntil,
  mateDot,
  matePoseOf,
  mostUrgentStanding,
  projectNameInApp,
  stopServes,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type FlowPullRequest,
  type MateLineStanding,
  type GroupFlowPreview,
  type Moved,
  type GroupFlow,
  type GroupEnvironmentTier,
  type GroupFlowStop,
  type ListedStop,
  applicationEnvironments,
  type StopComing,
  type ZeropsEnvironmentRole,
  type ZeropsEnvironmentServices,
  type CanonicalGroup,
  type ZeropsGroupPendingMember,
  type ZeropsPublicRoute,
  type ReleaseFailure,
  mateWaitsOnOwner,
} from "@t3tools/client-runtime/zerops";
import { asksPerson } from "@t3tools/shared/threadStatus";
import { birthFaceOf } from "@t3tools/client-runtime/zerops/hq";
import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { shownHqMateIdentitiesAtom } from "@t3tools/client-runtime/data";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import { mateOwnerRecords } from "@t3tools/client-runtime/zerops/mateAccess";
import { deployActivatedAt } from "@t3tools/client-runtime/zerops/flow";
import type { KnownAffordance } from "@t3tools/client-runtime/zerops/knowledge";
import type { CandidatesNotice } from "@t3tools/client-runtime/zerops/projections";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  BellOffIcon,
  BoxIcon,
  CloudOffIcon,
  PauseIcon,
  PlusIcon,
  SquareIcon,
  SquareKanbanIcon,
} from "lucide-react";
import { Atom } from "effect/reactivity";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { changeStandingLine, mateLineWords } from "@t3tools/client-runtime/zerops";
import { formatShortTimestamp, formatUpcomingTimestamp } from "~/timestampFormat";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useChangedSinceShown } from "~/hooks/useChangedSinceShown";
import { SidebarBirthMenu, SidebarComingEnds, type SharedBirthRow } from "./SidebarComingEnds";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Spinner } from "../ui/spinner";
import { Button } from "../ui/button";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateAutomatedMark } from "./MateAutomatedMark";
import { MateDot } from "./MateDot";
import { MateOwnerMark } from "./MateOwnerMark";
import {
  activityMomentOf,
  mateAwake,
  mateBirthFace,
  type ZeropsAgentActivity,
} from "~/zerops/agentActivity";
import { useBuildsUnderWay } from "~/zerops/ZeropsAccountData";
import { type HqOutage } from "~/zerops/hqNavigation";
import type { MateComing, MenuTree } from "@t3tools/client-runtime/data";
import { mateFace } from "~/zerops/mateFace.logic";
import { useMateFaceWatch, useMateRestartSaid } from "~/zerops/useMateMoments";
import { useStopDeploymentsShown } from "~/zerops/projectFlows";
import { useReleaseOnViewer } from "~/zerops/useReleaseOnViewer";
import { useStopDeploymentDemand } from "~/zerops/accountForge";
import { findInventoryProjectRef, useInventoryRead } from "~/zerops/inventoryContext";
import { useNowMs } from "~/zerops/useNowMs";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import {
  useMateAwayNow,
  useMateOfflineSince,
  useMateLinkedInHq,
  useMateOverviewInHq,
  useMatesLinkedInHq,
} from "~/zerops/useMenuMateReadings";
import type { FixProblem } from "~/zerops/fixRequest";
import { usePendingSentAsk } from "~/zerops/sentAsk";
import { comingMember, memberKeyOf, menuComingAtom, menuTreeAtom } from "~/zerops/menuRows";
import { hqPlacementKnownAtom } from "~/zerops/platformProjects";
import { ListingNotice } from "./SidebarListingNotice";
import { MateUnit } from "./SidebarMateUnit";
import { MateSignInLine } from "./SidebarMateSignInLine";
import { MateComingLine } from "./SidebarMateComingLine";
import { useTagsRoom } from "./useTagsRoom";
import { flashOnce, focusOnceFree, revealLanding } from "./sidebarRevealLanding";
import {
  MateNameMarks,
  ProjectNameMarks,
  type ProjectReviewData,
  RowMarksScope,
} from "./SidebarRowMarks";
import { MateDeletingLine } from "./SidebarMateDeletingLine";
import { MateDraftWords } from "./SidebarMateDraftWords";
import { MateWorkingTime } from "./SidebarMateWorkingTime";
import { FACE_CUT, FACE_CUT_KID, FACE_PALE } from "./menuFace";
import { PlatformProjectRow } from "./SidebarPlatformProjectRow";
import { useRowDrag } from "./SidebarRowDrag";
import { useMateCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import {
  projectFolded,
  readCollapsedProjects,
  readOpenedProjects,
  withProjectFold,
  writeCollapsedProjects,
  writeOpenedProjects,
  type ProjectFolds,
} from "~/zerops/collapsedProjects";
import { menuComingMatesAtom, menuPersonFactsAtom } from "./SidebarRail";
import { useMenuFolds } from "~/zerops/menuFolds";
import {
  movedBefore,
  rememberProjectsOnScreen,
  useProjectOrder,
} from "~/zerops/projectOrderPreference";
import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";
import {
  useHqPersonNames,
  useHqProjectPerson,
  zeropsMateOwnerOf,
  useWaitsOnViewer,
  type ZeropsMateOwner,
} from "~/zerops/useZeropsMateOwners";
import { SidebarMateAge } from "./SidebarMateAge";
import {
  SidebarCrewMinis,
  useCrewRows,
  type CrewRowFacts,
  type SidebarCrewRead,
} from "./crew/SidebarCrewMinis";
import { ProjectSites, type ProjectSitesInput, type SitesMate } from "./SidebarProjectSites";
import {
  menuStandingItem,
  crewTaskReviewItem,
  type ProjectReviewItem,
} from "./SidebarProjectReview";
import { applicationChangeStandings, applicationWaitingCount } from "./SidebarProjectReview.logic";
import { SidebarSelectedBand, slideSelectedBandTo } from "./SidebarSelectedBand";
import { InlineButton } from "../ui/button";
import { Kbd } from "../ui/kbd";
import { MateFace } from "./primitives";
import { groupNameUnread } from "./ZeropsGroupTree.logic";
import { STOP_ARM_MS, stopArmStep, type StopArm, type StopArmEvent } from "./SidebarStopArm.logic";
import { useStopPress } from "~/zerops/conversationStop";
import { withStopPress } from "~/zerops/conversationStop.logic";
import {
  addressesPlace,
  menuEmptyOffer,
  projectHeadingMenu,
  sidebarMateKey,
  type HeadingMenuEntry,
  type MenuEmptyOffer,
} from "./SidebarZeropsTree.logic";
import {
  clusterFaces,
  groupHoldsCurrent,
  groupLead,
  groupMateOrder,
  groupRowPress,
  heldOrder,
  projectMateOffers,
  projectRowKey,
  projectRowKind,
  viewerMates,
} from "./SidebarProjectRow.logic";
import {
  MateMenu,
  MateRenameField,
  ProjectMenu,
  type MateRowActions,
  type MenuPoint,
} from "./SidebarMateMenu";
import { SidebarProjectFold, type ProjectFoldMotion } from "./SidebarProjectFold";
import { ProjectCluster, type ClusterFace } from "./SidebarProjectCluster";
import {
  landingAfterDraw,
  openMateReveal,
  opensOpenProject,
  type MateReveal,
  menuDrawsLoadingRows,
  slackAfterScroll,
  slackForFold,
  unfoldScroll,
  type PendingLanding,
} from "./SidebarProjects.logic";
import {
  buildingOf,
  chipDot,
  chipFace,
  drawnChip,
  outsideProductionMenu,
  productionMenu,
  projectChips,
  stageMenu,
  stageStopChip,
  STOP_DOT,
  stopServing,
  type ChipMenuModel,
  type ProductionChip,
  type ReleasesAnswer,
  type StopServing,
} from "./SidebarProductionChip.logic";
import {
  comingStopped,
  mateBornLine,
  mateLifeRowView,
  mateRowLife,
  mateRowMenu,
  mateCrewItem,
  mateDotLabel,
  WAITS_ON_MAKER_LINE,
  mateNotYours,
  mateOwnerView,
  mateRowAskLine,
  type MateDraftOf,
  mateRowDraftQuote,
  mateRowPropsEqual,
  mateRowReading,
  mateRowHeldLines,
  mateAsker,
  latestMateMerge,
  mateRowSecond,
  mateRowTime,
  mateAutomation,
  pendingBornLine,
  type MateRowAskLine,
  type MateRowReply,
  crewMayTakeLine,
  type MateRowSecond,
  type MateRowState,
  type MateRowView as MateRowReading,
  type MateRowSlot,
  ownerBadge,
  ownerMark,
  type BadgeSeat,
} from "./SidebarMateRow.logic";
import { environmentTitle } from "./place/place.logic";
import { useSidebarJump } from "./sidebarJump";
import { useSidebarReveal, type SidebarRevealTarget } from "~/zerops/sidebarReveal";
import {
  EMPTY_JUMP_INDEX,
  jumpMateOf,
  type JumpChange,
  type JumpMate,
  type JumpProject,
  type JumpStop,
  type SidebarJumpIndex,
} from "./JumpBox.logic";
import { keyboardTarget, movedAnnouncement, useProjectReorder } from "./SidebarProjectReorder";
import {
  groupFlowInputOf,
  groupMemberFactsOf,
  type GroupFlowReads,
} from "./projects/projectsView.logic";
import type { HeadingLineInput } from "./SidebarHeadingLine.logic";

const NO_ADMISSION = Atom.make<AgentAdmissionAttention | null>(null);

/** What the client holds per environment, when it holds anything. */
type RosterCandidate = CandidateRow & {
  readonly connection?: EnvironmentConnectionPresentation;
  readonly routes?: ReadonlyArray<ZeropsPublicRoute>;
  /** Public-access evidence of an address publication in progress; absent while unread. */
  readonly addressPending?: boolean | undefined;
  /** Ports its public address would open that are not on yet; absent while its services are unread. */
  readonly routeOffers?: ReadonlyArray<unknown>;
  readonly services?: ZeropsEnvironmentServices;
};

type Entry<T> = { readonly item: T; readonly role: ZeropsEnvironmentRole | undefined };

/** Whether this menu holds what a reveal asks to show: another menu's ask is not its to answer. */
function holdsRevealTarget(
  candidates: ReadonlyArray<RosterCandidate>,
  target: SidebarRevealTarget,
): boolean {
  if (target.kind === "mate") {
    return candidates.some((candidate) => candidate.project.id === target.projectId);
  }
  return candidates.some(
    (candidate) => readZeropsMembership(candidate.project).groupId === target.groupId,
  );
}

/**
 * The group of the project whose conversation is open, when it has one — a Mate still being made
 * by the application HQ holds its birth in, so a new Mate's group opens around it as the listed
 * one's does.
 */
function groupIdOf(
  candidates: ReadonlyArray<RosterCandidate>,
  projectId: string | null | undefined,
  menu: MenuTree,
): string | undefined {
  if (projectId === undefined || projectId === null) return undefined;
  const open = candidates.find((candidate) => candidate.project.id === projectId);
  if (open !== undefined) return readZeropsMembership(open.project).groupId;
  return menu.groups.find((group) =>
    group.members.some(
      (member) =>
        member.kind === "mate" && (member.projectId === projectId || member.key === projectId),
    ),
  )?.id;
}

/**
 * One project's flow as `groupFlowInputOf` reads it — the projects page's
 * own input — from what the menu holds. Only whether a release is offered
 * reaches this menu, not the gate's reason; `groupFlow` decides on the
 * former alone. The release on its way does, so production says it.
 */
function groupFlowReadsOf(flow: SidebarProjectFlow): GroupFlowReads {
  return {
    mateTier: flow.mateTier,
    environments: [...flow.environments.values()],
    pullRequests: flow.pullRequests,
    merged: flow.merged ?? [],
    outside: flow.outside,
    release: {
      gate: flow.releaseOffered ? { allowed: true } : { allowed: false, reason: "" },
      suggestion: flow.releaseTag ?? "",
      inFlight: flow.releaseInFlight,
      contents: flow.releaseContents ?? [],
      summary: flow.releaseSummary,
      untold: flow.releaseUntold ?? [],
    },
  };
}

/** No production service whose commit cannot be told. */
const NO_UNTOLD: ReadonlyArray<string> = [];
/** No Mate HQ is making here. */
const NO_COMING: ReadonlyArray<ZeropsGroupPendingMember> = [];

/**
 * One project's flow, as the menu needs it: the open pull requests, each
 * declared environment's row by its Zerops project, and what production runs
 * and has waiting — as HQ tells it to the person. Nothing here merges or
 * releases: that is the review's (R1).
 */
export interface SidebarProjectFlow {
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  readonly repos?: ReadonlyArray<import("@t3tools/shared/hqChanges").RepoListEntry> | undefined;
  readonly changeStandings?: ReadonlyArray<HqNavigationChange> | undefined;
  readonly environments: ReadonlyMap<string, EnvironmentRow>;
  readonly releaseOffered: boolean;
  /**
   * The pull requests that have landed on `main`, for `groupFlow`'s own next
   * step — a Mate nobody has spoken to still reads as fresh once something of
   * its has already merged. Absent where the caller has not wired it yet;
   * `groupFlow` then falls back to a merged *code* pull request as its only
   * proof that `main` has code.
   */
  readonly merged?: ReadonlyArray<FlowPullRequest> | undefined;
  /**
   * What a release would carry, per production service: how many changes wait
   * for production, the count the production chip wears.
   */
  readonly releaseSummary?:
    | {
        readonly total: number;
        readonly atLeast: boolean;
        readonly changeCount?: number | undefined;
      }
    | undefined;
  readonly releaseContents?: ReadonlyArray<Moved> | undefined;
  /** The Mate tier as `main` holds it, which pairs each Mate's previews (`servicePairs`). */
  readonly mateTier?: string | undefined;
  /** Its production deployed outside Mate, from its environment list (`ZeropsProjectFlow.outside`). */
  readonly outside?: HqOutsideEnvironment | undefined;
  /** Production's services whose commit cannot be told: nothing is said to wait on them. */
  readonly releaseUntold?: ReadonlyArray<string> | undefined;
  /**
   * Whether HQ answered the application's releases; absent reads as answered.
   * Until it does, production's chip says only what the platform says.
   */
  readonly releasesKnown?: boolean | undefined;
  /**
   * The newest release that did not go through, newer than the one production
   * runs (`releaseFailureOf`): the production chip turns amber, and its menu
   * says what failed, when and in whose words.
   */
  readonly releaseFailure?: ReleaseFailure | undefined;
  /** HQ's roll backs, by the tag each made: the release it goes back to (`rollbacksOf`). */
  readonly releaseRollbacks?: ReadonlyMap<string, string> | undefined;
  /**
   * Opens the stop's own page, in place of the thread.
   *
   * What is running, what is in it, what is not in it yet and where it is —
   * the questions a 256px row cannot answer. *History* used to be a link into
   * Gitea, and so did the version beside it; neither worked, because the app
   * held the only Gitea token and a person's browser had no session there, so
   * both arrived at a sign-in page (measured 2026-09-19).
   */
  readonly onOpenStop?: ((row: EnvironmentRow) => void) | undefined;
  /**
   * Opens a change's own page — what it carries, what is stopping it, and the
   * verb that moves it.
   *
   * `#4` used to be a link into Gitea, and Gitea was a sign-in page for
   * everybody: the app held the only token. "This links to gitea as well, no
   * built in interface for PR" (the owner, 2026-09-19).
   */
  readonly onOpenChange?:
    | ((change: { readonly repository: string; readonly number: number }) => void)
    | undefined;
  /** Whether the group's recipe is read, and the tiers it holds: the project menu's *Add* offers. */
  readonly recipeRead?: boolean | undefined;
  readonly recipeTiers?: ReadonlyArray<GroupEnvironmentTier> | undefined;
  /** The version a release would tag. */
  readonly releaseTag?: string | undefined;
  /** The release tag on its way to production (`releaseInFlight`), which the chip says. */
  readonly releaseInFlight?: string | undefined;
  readonly releaseProgress?: string | undefined;
}

export interface SidebarZeropsTreeProps<T extends RosterCandidate> {
  readonly candidates: ReadonlyArray<T>;
  readonly keyedReadings?: boolean;
  readonly onSelect: (candidate: T) => void;
  /**
   * Asks for a Mate in a project: the New Mate dialog opens over whatever is on screen
   * (`useAddMate`). Absent — a harness — the heading's + does nothing.
   */
  readonly onAddMate?: ((groupId: string) => void) | undefined;
  /** Asks for automated Mates in a project (`useAddAutomatedMates`); absent where HQ makes none. */
  readonly onAddAutomatedMates?: ((groupId: string) => void) | undefined;
  /** Opens the invitation with this project picked; absent for someone who may not invite. */
  readonly onInvite?: ((groupId: string) => void) | undefined;
  /** Opens the form that sets a stage or a production up; absent, its item opens the projects page. */
  readonly onSetUp?: ((groupId: string, tier: GroupEnvironmentTier) => void) | undefined;
  /**
   * A Mate in its first minutes (`mateComing`): still coming up, or never came. Its row says so
   * in the projects page's words, asleep, with no menu, and a press opens its own view. Absent,
   * a listed Mate is up as far as the tree knows.
   */
  readonly getComing?: ((candidate: T) => MateComing | undefined) | undefined;
  /**
   * Opens the view of a Mate being created that the listing does not hold yet — its row is its
   * birth's (`group.pending`) — by the project the platform made for it.
   */
  readonly onOpenComing?: ((projectId: string) => void) | undefined;
  /** Opens the projects screen. */
  readonly onBrowseProjects: () => void;
  /**
   * The organization's New project door, which the empty place offers (`menuEmptyOffer`). Absent —
   * a harness, the menu before admission — it offers none.
   */
  readonly newProjectDoor?: AddMateDoor | undefined;
  /** Asks for a New project, as the top row's + does. */
  readonly onNewProject?: (() => void) | undefined;
  /**
   * "Ask <your Mate> to fix it" (S6): writes the problem into the Mate's
   * composer, not sent (`useAskMateToFix`). Absent, the chip's menu offers no
   * fix.
   */
  readonly onAskToFix?: ((mateProjectId: string, problem: FixProblem) => void) | undefined;
  readonly activeProjectId?: string | null;
  /**
   * The route names a Mate whose row is not found yet (its listing still read): the open Mate is
   * unknown, not none. A reload's open Mate found late is still the one it opened on.
   */
  readonly activeProjectResolving?: boolean | undefined;
  /**
   * The open conversation as the route names it, whether or not its Mate is found: what a reload
   * opened on is scrolled to at once; one opened afterwards slides there, once (`openMateReveal`).
   */
  readonly activeConversation?: string | null | undefined;
  /**
   * What this agent is doing right now.
   *
   * Injected because the answer is a thread's status through the one resolver
   * (`agentActivity.ts`, R5) — this tree must not grow a second opinion about
   * whether an agent is working. Absent for an environment mate is not
   * connected to, because then nobody knows.
   */
  readonly getActivity?: (candidate: T) => ZeropsAgentActivity | undefined;
  /**
   * Its conversations have been read — its environment's shell arrived — so a Mate with none has
   * nothing asked yet. Absent, nobody knows, and its row says nothing of it.
   */
  readonly getConversationsRead?: ((candidate: T) => boolean) | undefined;
  /**
   * Whose this Mate is — the person its project names as `OWNER`, or who
   * signed its agent in, once the org's member list has been read. Absent,
   * the seat before the name is what the Mate's own records say
   * (`mateOwnerView`): a plain disc where they name somebody not named yet,
   * an empty seat where they name nobody — the name starts on one edge either
   * way.
   */
  readonly getOwner?: ((candidate: T) => ZeropsMateOwner | undefined) | undefined;
  /**
   * The project's flow, when the menu has read it (`useProjectFlows`).
   * Absent — no HQ open, nothing read yet — the menu keeps its
   * shape and simply carries none of what the flow says: no change row.
   */
  readonly getFlow?: ((groupId: string) => SidebarProjectFlow | undefined) | undefined;
  readonly className?: string;
  /**
   * The listing is known and complete, and every row's presence is read
   * (`candidatesComplete`). Until then the tree says its notice rather than
   * "none". A re-read is not that — the list already read stays up.
   */
  readonly complete: boolean;
  /**
   * What the tree says while the listing may not say "none" yet
   * (`candidatesNotice`, DESIGN §3.4) — in place of the empty state when it has
   * nothing to draw, under the rows when it holds some: a placeholder while it
   * is unread, the read's cause when it failed, "Still reading…" while a
   * project's presence is unread. Absent or `null`, it says nothing.
   */
  readonly notice?: CandidatesNotice | null;
  /**
   * The listing is still being read: with no row and no notice yet, the tree holds the rows' room
   * with a skeleton rather than drawing nothing.
   */
  readonly reading?: boolean;
  /**
   * The menu holds the rows in the loading rows' place until what waits on the viewer is read
   * with them, so the Waiting on you row and the rows come in one frame (`Sidebar`).
   */
  readonly hold?: boolean;
  /** The notice's one affordance, pressed. */
  readonly onNoticeAct?: ((affordance: KnownAffordance) => void) | undefined;
  /** Opens the group's own page, in place of the thread. */
  readonly onOpenGroup?: ((groupId: string) => void) | undefined;
  /** How clock times read — the paused Mate's "picks up at" — per the viewer's setting. */
  readonly timestampFormat?: TimestampFormat;
  /**
   * What each Mate's own menu can do (`useSidebarMateMenus`). Absent — a
   * harness, a test — the rows carry no menu.
   */
  readonly getMateActions?:
    | ((candidate: T, activity: ZeropsAgentActivity | undefined) => MateRowActions | undefined)
    | undefined;
  readonly getBirth?: ((birthId: string) => SharedBirthRow | undefined) | undefined;
  /**
   * Opens a Mate's conversation on its Crew tab, with the setup sheet over it
   * for *Set up a crew* — its menu's crew item (`mateCrewItem`). Absent, the
   * menu offers none.
   */
  readonly onOpenCrew?: ((candidate: T, setUp: boolean) => void) | undefined;
  /**
   * Whether the menu lists this Mate — the account menu's Mine / Everyone
   * (`shownInScope`). Absent, every Mate.
   */
  readonly shown?: ((candidate: T) => boolean) | undefined;
  /**
   * A project only Platform holds (`isPlatformProject`): never a Mate here, whatever runs in it.
   * Absent, none is.
   */
  readonly platformProject?: ((candidate: T) => boolean) | undefined;
  /** The Platform projects asked for: each drawn under the Mates, a plain row to Platform. */
  readonly showPlatformProjects?: boolean | undefined;
  /**
   * Shows or hides the Platform projects, from the line under the list that counts them or from
   * their section's label. Absent, neither is drawn.
   */
  readonly onShowPlatformProjects?: ((shown: boolean) => void) | undefined;
  /**
   * Lists every Mate again — the account menu's *Everyone* — from the line that says how many
   * *Mine* hides. Absent, the line is not drawn.
   */
  readonly onShowEveryone?: (() => void) | undefined;
  /**
   * A Mate's crew as a fixture draws it (a harness): its crew line, and
   * whether its menu offers *Set up a crew* or *Crew*. Absent, each Mate's
   * crew line and menu read its crew from HQ (`useMateCrew`).
   */
  readonly getCrew?: ((candidate: T) => SidebarCrewRead | undefined) | undefined;
}

/**
 * Memoised: the menu above it redraws on every event of a streaming Mate's chat, and its props —
 * the Mates, their activity, the verbs — stand while what they say does.
 */
/** Without a door the empty place offers no New project. */
const NO_DOOR: AddMateDoor = { kind: "none" };
/** A Mate without an app: one list, so its row keeps its identity across renders. */
const NO_APPS: ReadonlyArray<GroupFlowPreview> = [];
/** A project whose ··· has nothing of its own yet. */
const NO_MENU: ReadonlyArray<HeadingMenuEntry> = [];
/** A place's menu where the project has lost the place since its row was drawn. */
const NO_PLACES: ChipMenuModel = { stops: [] };

/**
 * One project as the menu plans it before drawing: the Mates it draws as rows, top to bottom (for
 * ⌥1–9), every Mate of its in its rows' order (for "the next one that waits"), whether it folds
 * (a group), and its rows.
 */
interface ProjectPlan {
  readonly drawn: ReadonlyArray<string>;
  readonly order: ReadonlyArray<string>;
  readonly folds: boolean;
  readonly render: () => ReactNode;
}

/** A project's verbs and readings as the newest draw made them. */
interface ProjectLatest {
  readonly out: () => void;
  readonly drag: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly menu: () => ReadonlyArray<HeadingMenuEntry>;
  readonly production: ((nowMs: number) => ChipMenuModel) | undefined;
  readonly stages: ((nowMs: number) => ChipMenuModel) | undefined;
  readonly openStop: (projectId: string) => (() => void) | undefined;
  /** The project's own page. */
  readonly openPage: () => void;
}

/** A project's verbs as its rows hold them: one function each, for as long as it is drawn. */
interface ProjectRefs {
  readonly out: () => void;
  readonly drag: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly menu: () => ReadonlyArray<HeadingMenuEntry>;
  readonly production: (nowMs: number) => ChipMenuModel;
  readonly stages: (nowMs: number) => ChipMenuModel;
  readonly openStop: (projectId: string) => (() => void) | undefined;
  /** The project's own page. */
  readonly openPage: () => void;
}

/** What a project's rows were last handed, kept while it reads the same. */
interface ProjectShared {
  /** Its Mates' Zerops projects, which the conversation's header finds its parts by. */
  readonly mateIds: ReadonlyArray<string>;
  readonly review: ProjectReviewData | undefined;
  readonly sitesRead:
    | {
        readonly projectName: string;
        readonly mates: ReadonlyArray<SitesMate>;
        readonly prodChip: ProductionChip | undefined;
        readonly stageChip: ProductionChip | undefined;
        readonly line: HeadingLineInput | undefined;
        readonly production: boolean;
        /** Production's address where it is deployed outside Mate and one was given. */
        readonly outsideAddress: string | null;
        readonly stages: boolean;
      }
    | undefined;
  readonly sites: ProjectSitesInput | undefined;
  readonly onAskToFix: ((mateProjectId: string, problem: FixProblem) => void) | undefined;
}

/**
 * The menu's empty place, once its list is complete: one quiet line on the menu's own left edge,
 * where every other row starts, and the organization's New project under it, as its door answers.
 */
function SidebarEmptyPlace({
  offer,
  onNewProject,
  className,
}: {
  readonly offer: MenuEmptyOffer;
  readonly onNewProject: (() => void) | undefined;
  readonly className: string | undefined;
}) {
  const whyId = useId();
  if (offer.kind === "nothing") return null;
  return (
    <div
      className={cn("flex flex-col items-start gap-1.5 px-2.5 py-2", className)}
      data-zerops-surface="sidebar-environments-empty"
    >
      <span className="text-caption text-sidebar-muted-foreground">No Mate yet</span>
      {offer.kind === "line" ? null : (
        <Button
          aria-describedby={offer.kind === "new-project-off" ? whyId : undefined}
          disabled={offer.kind === "new-project-off"}
          onClick={onNewProject}
          size="xs"
          variant="secondary"
        >
          <PlusIcon aria-hidden />
          New project
        </Button>
      )}
      {offer.kind === "new-project-off" ? (
        <p className="text-caption text-sidebar-muted-foreground" id={whyId}>
          {offer.why}
        </p>
      ) : null}
    </div>
  );
}

export const SidebarZeropsTree = memo(SidebarZeropsTreeView) as typeof SidebarZeropsTreeView;

function SidebarZeropsTreeView<T extends RosterCandidate>({
  candidates,
  onSelect,
  onAddMate,
  onAddAutomatedMates,
  onInvite,
  onSetUp,
  getComing,
  onOpenComing,
  onBrowseProjects,
  newProjectDoor = NO_DOOR,
  onNewProject,
  onAskToFix,
  onOpenGroup,
  activeProjectId,
  activeProjectResolving = false,
  activeConversation,
  getActivity,
  keyedReadings = false,
  getConversationsRead,
  getOwner,
  getFlow,
  complete,
  notice = null,
  reading = false,
  hold = false,
  onNoticeAct,
  className,
  timestampFormat = "locale",
  getMateActions,
  getBirth,
  onOpenCrew,
  shown,
  platformProject,
  showPlatformProjects = false,
  onShowPlatformProjects,
  onShowEveryone,
  getCrew,
}: SidebarZeropsTreeProps<T>) {
  // The menu's one tree of HQ's records (`menuTree`): its applications, their members, HQ's births.
  const menu = useAtomValue(menuTreeAtom);
  const structureView = useAtomValue(shownHqListNavigationAtom);
  const rowsOrgId = useAtomValue(hqNavigationAtom, (navigation) => navigation.orgId);
  const identities = useAtomValue(shownHqMateIdentitiesAtom);
  const accountOrgId = useAccountOrgId();
  // Whose each Mate is, as HQ says it (invariant 11).
  const personFacts = useAtomValue(menuPersonFactsAtom);
  // The rail counts the same pending members this draw places under each project.
  const comingByGroup: Record<string, ReadonlyArray<ZeropsGroupPendingMember>> = {};
  const lendComing = useAtomSet(menuComingMatesAtom);
  useLayoutEffect(() => {
    lendComing(comingByGroup);
  });
  useLayoutEffect(() => () => lendComing({}), [lendComing]);
  const viewer = useZeropsSessionOptional()?.user?.id;
  const person = useHqPersonNames(accountOrgId ?? undefined);
  // Whether a project's offered release is the person's move (`releaseWaitsOnViewer`).
  const releaseOnViewer = useReleaseOnViewer();
  // Every application the tree draws, in HQ's order, as the structure says it.
  const { structure } = structureView;
  const menuApps = menu.groups.map((group) => ({
    ...(structure?.apps.find((app) => app.id === group.id) ?? {
      id: group.id,
      name: group.name ?? "",
    }),
    createdAt: group.createdAt,
  }));
  const menuOrder = new Map(menu.groups.map((group, at) => [group.id, at]));
  // The Mates HQ is making that no row draws yet, each under its application, keyed by its birth.
  const comingIn = new Map(
    menu.groups.map((group) => [
      group.id,
      group.members.flatMap((member) =>
        member.kind === "mate" && member.placement === null
          ? [comingMember(member, group.name)]
          : [],
      ),
    ]),
  );
  const ungroupedComing = menu.ungrouped.flatMap((member) =>
    member.placement === null ? [comingMember(member, undefined)] : [],
  );
  const makingMates = useAtomValue(menuComingAtom);
  // A listed Mate's key is its member's in the tree (`menuMateKeys`): its birth's while HQ holds
  // one, else its project's — the key its row had while HQ was making it.
  const memberKeys = menuMateKeys(menu);
  const mateKeyOf = (item: T): string => memberKeys.get(item.project.id) ?? item.project.id;
  // Platform's own projects shown are rows to draw; hidden, a zcp container in one is no Mate. Which
  // project is one is the tree's word: HQ names it nowhere.
  const menuPlatform = new Set(menu.platform.map((project) => project.id));
  const platformOnly = (candidate: T) =>
    menuPlatform.has(candidate.project.id) && (platformProject?.(candidate) ?? false);
  const emptyReason =
    candidates.some((candidate) => candidate.project.hq !== undefined) ||
    (showPlatformProjects && candidates.some(platformOnly))
      ? undefined
      : mateEnvironmentsEmptyReason(candidates, platformOnly);
  const hqMates = useMatesLinkedInHq();
  // Which projects a build or deploy runs on now, as Zerops says: the headings' indicator.
  const building = useBuildsUnderWay(
    useMemo(() => candidates.map((candidate) => candidate.project.id), [candidates]),
  );
  // Collapsed projects survive a reload: a person who collapsed one had a
  // reason, and a menu that expands everything on every boot makes them do it
  // again (the owner, 2026-09-19). Per account, so it never leaves the device.
  // Past five projects each starts folded, its one line, until its person opens it
  // (`projectFolded`, the owner, 2026-10-11): what they opened or folded is kept.
  // The Platform projects' rows moving under their line, as a project's Mates under its row.
  const [platformMotion, setPlatformMotion] = useState<ProjectFoldMotion | undefined>(undefined);
  const [projectFolds, setProjectFolds] = useState<ProjectFolds>(() => ({
    closed: readCollapsedProjects(),
    opened: readOpenedProjects(),
  }));
  useEffect(() => {
    writeCollapsedProjects(projectFolds.closed);
    writeOpenedProjects(projectFolds.opened);
  }, [projectFolds]);
  // The closed menu's rail stands its groups as these do, and folds them through this
  // (`menuFolds.ts`): before the frame paints, so the rail never shows a fold the menu left.
  const foldFromRail = useCallback((groupId: string, open: boolean) => {
    setProjectFolds((current) => withProjectFold(current, groupId, !open));
  }, []);
  useLayoutEffect(() => {
    useMenuFolds.getState().lend(projectFolds, foldFromRail);
  }, [foldFromRail, projectFolds]);
  useLayoutEffect(() => () => useMenuFolds.getState().withdraw(), []);
  // Opening a Mate's conversation opens its project: the row lit as the one
  // open may not be hidden under a heading. Only when the open conversation
  // changes — a person may collapse the project again afterwards, and a menu
  // that forced it open on every render would not let them. Nothing seen yet
  // at mount: a reload on a Mate's conversation opens its project too, unless
  // the menu already drew it folded before the Mate was found
  // (`opensOpenProject`): then its row marks the conversation, and nothing
  // below it moves.
  const activeGroupId = groupIdOf(candidates, activeProjectId, menu);
  const [seenGroupId, setSeenGroupId] = useState<string | undefined>(undefined);
  // The projects the last paint drew folded, each with the conversation open then.
  const paintedFolded = useRef<ReadonlyMap<string, string | null>>(new Map());
  const drawingFolded = useRef(new Map<string, string | null>());
  useLayoutEffect(() => {
    paintedFolded.current = drawingFolded.current;
  });
  if (seenGroupId !== activeGroupId) {
    setSeenGroupId(activeGroupId);
    if (
      activeGroupId !== undefined &&
      opensOpenProject({
        groupId: activeGroupId,
        paintedFolded: paintedFolded.current.get(activeGroupId),
        conversation: activeConversation ?? null,
      })
    ) {
      setProjectFolds(withProjectFold(projectFolds, activeGroupId, false));
    }
  }
  drawingFolded.current = new Map();
  // Same preference the projects screen's sort control and the account menu
  // write (`projectOrderPreference.ts`) — read here too so the surfaces stay
  // in step without either one owning the other. In *Custom* the headings
  // take a grip, and every heading's menu moves its project up or down.
  const projectOrder = useProjectOrder();
  // Only the Mates HQ says wait on the viewer wait on them (`waitsOnViewer`).
  const waitsOnViewer = useWaitsOnViewer();
  // Every listed Mate's crew, read once for the whole menu (`useCrewRows`): its mini Mates, what
  // it needs of the viewer, and the work it has ready for their Land.
  const crewMates = useMemo(
    () =>
      candidates.filter(hasMate).map((item) => ({
        projectId: item.project.id,
        mine: waitsOnViewer(item.project.id),
        read: getCrew?.(item),
      })),
    [candidates, waitsOnViewer, getCrew],
  );
  const crewRows = useCrewRows(crewMates);
  // What each project's rows are handed (`ProjectRefs`): the same functions from draw to draw,
  // reading the newest draw's closures, and the same review and places while what they say holds.
  const projectLatest = useRef(new Map<string, ProjectLatest>()).current;
  const projectRefs = useRef(new Map<string, ProjectRefs>()).current;
  const projectShared = useRef(new Map<string, ProjectShared>()).current;
  // The header's Sites and Review open what a row's globe and Review tag open (`projectPartsShown`):
  // handed over before paint, so the header gains them in the frame the menu draws them.
  useLayoutEffect(() => {
    showProjectParts(projectShared.values());
  });
  const projectRefsOf = (id: string): ProjectRefs => {
    const kept = projectRefs.get(id);
    if (kept !== undefined) return kept;
    const latest = () => projectLatest.get(id);
    const made: ProjectRefs = {
      out: () => {
        latest()?.out();
      },
      drag: (event) => {
        latest()?.drag(event);
      },
      menu: () => latest()?.menu() ?? NO_MENU,
      production: (nowMs) => latest()?.production?.(nowMs) ?? NO_PLACES,
      stages: (nowMs) => latest()?.stages?.(nowMs) ?? NO_PLACES,
      openStop: (projectId) => latest()?.openStop(projectId),
      openPage: () => {
        latest()?.openPage();
      },
    };
    projectRefs.set(id, made);
    return made;
  };
  // Whether *Add stage* and *Put it live* stand in a project's menu (`applicationEnvironments`).
  const environmentFacts = useApplicationEnvironmentFacts();
  const orgOffer = useOrgOffers();
  const codeStandings = useCodeStandings();
  const navigate = useNavigate();
  const addMateGate = useNewMateGate();
  const addMateDoor = useAddMateDoor();
  const treeRef = useRef<HTMLElement>(null);
  // The menu's fill: rows that take the loading rows' place fade in where they stand, once
  // (`fadeFillOver`). Rows drawn by the first commit, or put back, are simply there.
  const stoodIn = useRef(false);
  useLayoutEffect(() => {
    const list = treeRef.current;
    if (list !== null && stoodIn.current) fadeFillOver(list);
    stoodIn.current = list === null;
  });
  const reorder = useProjectReorder(treeRef);
  // The open Mate stands in view in the menu: its row scrolled to the nearest
  // edge once it is drawn (a new Mate's row comes a moment after its view, so
  // every draw looks until it is there), once. A reload's own Mate is brought
  // there before the paint, or at once when found late; one opened afterwards
  // — Add landing on the new Mate, a link, a page — slides there
  // (`openMateReveal`). A project drawn folded stands in view by its heading,
  // which marks the conversation.
  const shownActiveRef = useRef<MateReveal | undefined>(undefined);
  useLayoutEffect(() => {
    const conversation = activeConversation ?? null;
    const next = openMateReveal({
      seen: shownActiveRef.current,
      conversation,
      open: activeProjectId ?? null,
      resolving: activeProjectResolving,
    });
    shownActiveRef.current = next.seen;
    if (next.reveal === undefined) return;
    const tree = treeRef.current;
    const row =
      tree?.querySelector<HTMLElement>(`[data-zerops-mate-row="${CSS.escape(next.reveal)}"]`) ??
      (activeGroupId !== undefined && paintedFolded.current.has(activeGroupId)
        ? tree?.querySelector<HTMLElement>(
            `[data-zerops-group="${CSS.escape(activeGroupId)}"] [data-zerops-row]`,
          )
        : null);
    if (row == null) return;
    shownActiveRef.current = { conversation, shown: next.reveal, owed: false, reload: false };
    const still = next.instant || prefersReducedMotion();
    row.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  });
  // What closes a stage's coming-up and first-deploy windows: the shared minute clock, so the
  // menu and the projects page close them together (no request of its own).
  const minuteMs = useNowMs();
  // The projects a heading's press set unfolding or folding, until they settle:
  // a folding project keeps its rows drawn until they have folded away.
  const [folds, setFolds] = useState<ReadonlyMap<string, ProjectFoldMotion>>(() => new Map());
  // The room a fold leaves at the list's end (`slackForFold`): scrolled to
  // the end, the rows folding away would slide everything down under the
  // view, the heading just pressed too. It stays until a scroll up no longer
  // needs it.
  const [slack, setSlack] = useState(0);
  const holdingSlack = slack > 0;
  useEffect(() => {
    if (!holdingSlack) return;
    const scroller = scrollingAncestor(treeRef.current);
    if (scroller === null) return;
    const onScroll = () => {
      setSlack((current) =>
        slackAfterScroll({
          scrollTop: scroller.scrollTop,
          clientHeight: scroller.clientHeight,
          scrollHeight: scroller.scrollHeight,
          slack: current,
        }),
      );
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [holdingSlack]);
  const settleFold = (groupId: string) => {
    setFolds((current) => {
      if (!current.has(groupId)) return current;
      const next = new Map(current);
      next.delete(groupId);
      return next;
    });
  };
  // Option held alone, outside a field: each Mate row's time slot shows its number, and ⌥1–9 opens
  // it. The numbers wait a moment, so Option pressed for a shortcut or a word jump never blinks
  // every time in the menu.
  const [altHeld, setAltHeld] = useState(false);
  const numbersShown = useHeldFor(altHeld, OPTION_NUMBERS_MS);
  // A surface's ask to show something (`sidebarReveal.ts`): the header's
  // waiting faces a Mate, the jump box a Mate, a project, a stop or a change.
  // Its project opens — and the quiet Mates or the list of changes it is
  // folded into — then, on the draw that sets off, the row takes the focus
  // and flashes once where it stands (`landingAfterDraw`). A stop is its
  // chip, on the heading folded or not: its project stays as it is.
  const revealing = useSidebarReveal((state) => state.revealing);
  const focusAfterDraw = useRef<PendingLanding<SidebarRevealTarget> | null>(null);
  // The Mates in the order drawn — collapsed projects included — for the
  // header's "next one that waits", and everything the jump box finds here;
  // written after each render, not during it.
  const mateOrder = useRef<ReadonlyArray<string>>([]);
  const jumpIndex = useRef<SidebarJumpIndex>(EMPTY_JUMP_INDEX);
  // While the pointer is over the list, a project's Mates keep the places they were drawn in
  // (`heldOrder`): a press lands on the row it was aimed at. The order they wait for is drawn once
  // the pointer leaves.
  const pointerOver = useRef(false);
  const drawnOrders = useRef(new Map<string, ReadonlyArray<string>>());
  const orderWaits = useRef(false);
  const [, drawWaitingOrder] = useState(0);
  // Over the list is what its own boxes hold. A row's menu or the Sites popover is the list's
  // own but drawn elsewhere: closed by a click outside, the list never hears the pointer leave.
  // So while held, and only then, the page's next pointerover outside the list lets go.
  const [holdOrder] = useState(() => {
    const release = () => {
      window.removeEventListener("pointerover", seen, true);
      if (!pointerOver.current) return;
      pointerOver.current = false;
      if (!orderWaits.current) return;
      orderWaits.current = false;
      drawWaitingOrder((draws) => draws + 1);
    };
    const seen = (event: Event) => {
      const tree = treeRef.current;
      if (tree !== null && event.target instanceof Node && tree.contains(event.target)) return;
      release();
    };
    return {
      hold: () => {
        if (pointerOver.current) return;
        pointerOver.current = true;
        window.addEventListener("pointerover", seen, { capture: true, passive: true });
      },
      release,
      stop: () => {
        window.removeEventListener("pointerover", seen, true);
      },
    };
  });
  useEffect(() => holdOrder.stop, [holdOrder]);
  const inPlace = <R extends { readonly key: string }>(
    list: string,
    rows: ReadonlyArray<R>,
  ): ReadonlyArray<R> => {
    const next = rows.map((row) => row.key);
    const shown = heldOrder(drawnOrders.current.get(list) ?? [], next, pointerOver.current);
    drawnOrders.current.set(list, shown);
    if (shown === next) return rows;
    orderWaits.current = true;
    return shown.flatMap((key) => rows.find((row) => row.key === key) ?? []);
  };
  useEffect(() => {
    useSidebarReveal.getState().setMateOrder(mateOrder.current);
    useSidebarJump.getState().publish(jumpIndex.current);
  });
  const [, setRevealDraw] = useState(0);
  useEffect(() => {
    if (revealing === null || !holdsRevealTarget(candidates, revealing.target)) return;
    const { target, seq } = revealing;
    useSidebarReveal.getState().answerReveal(seq);
    const groupId =
      target.kind === "mate" ? groupIdOf(candidates, target.projectId, menu) : target.groupId;
    if (groupId !== undefined) {
      setProjectFolds((current) => withProjectFold(current, groupId, false));
    }
    focusAfterDraw.current = { target, drawn: false };
    setRevealDraw((draws) => draws + 1);
  }, [menu, candidates, revealing]);
  useEffect(() => {
    const { land, next } = landingAfterDraw(focusAfterDraw.current);
    focusAfterDraw.current = next;
    if (land === undefined) return;
    const landing = revealLanding(treeRef.current, land);
    if (landing === null) {
      // The popover is closed: open the same review from the jump.
      if (land.kind !== "change") return;
      const flow = getFlow?.(land.groupId);
      const change = flow?.changeStandings?.find(
        (entry) => `${entry.repo}#${String(entry.number)}` === land.key,
      );
      if (change !== undefined && changeStandingLine(change)?.button !== undefined) {
        flow?.onOpenChange?.({ repository: change.repo, number: change.number });
      }
      return;
    }
    focusOnceFree(landing.focus, () => {
      landing.flash.scrollIntoView({ block: "nearest" });
      flashOnce(landing.flash);
    });
  });
  // The list's keys that belong to no one row: Option shows the numbers and
  // ⌥1–9 opens that Mate; j or k with nothing focused starts at the Mate in
  // view. Never while somebody types into a field.
  const mateRows = () =>
    Array.from(
      treeRef.current?.querySelectorAll<HTMLElement>('[data-zerops-surface="sidebar-mate"]') ?? [],
    );
  // ↓ j and ↑ k over every row drawn — projects' and the Mates' under them — the same object from
  // draw to draw: every memoised row is handed it.
  const [mateKeys] = useState<MateRowKeys>(() => ({
    move: (from, direction) => {
      const rows = Array.from(
        treeRef.current?.querySelectorAll<HTMLElement>("[data-zerops-row]") ?? [],
      );
      const next = rows[Math.max(0, Math.min(rows.length - 1, rows.indexOf(from) + direction))];
      if (next === undefined || next === from) return;
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
    },
  }));
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (event.key === "Alt") {
        if (!typedIntoField(event.target)) setAltHeld(true);
        return;
      }
      // Option with another key is that key's shortcut, not a look at the numbers.
      if (event.altKey) setAltHeld(false);
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        typedIntoField(event.target) ||
        // Waiting under the closed menu's rail, the rows are not the keyboard's.
        !sidebarMenuShown()
      ) {
        return;
      }
      if (event.altKey && /^Digit[1-9]$/u.test(event.code)) {
        const row = mateRows()[Number(event.code.slice(5)) - 1];
        if (row === undefined) return;
        event.preventDefault();
        row.click();
        return;
      }
      if (event.altKey || event.target !== document.body) return;
      if (event.key !== "j" && event.key !== "k") return;
      const rows = mateRows();
      const cursor = useSidebarReveal.getState().cursor ?? activeProjectId;
      const row =
        rows.find(
          (entry) =>
            entry.closest("[data-zerops-mate-row]")?.getAttribute("data-zerops-mate-row") ===
            cursor,
        ) ?? rows[0];
      if (row === undefined) return;
      event.preventDefault();
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.key === "Alt") setAltHeld(false);
    };
    const onBlur = () => {
      setAltHeld(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [activeProjectId]);
  // What each stop runs, read once per render and handed to `groupFlow`, so
  // the chip and the page never read two different answers for one project.
  const deployments = useStopDeploymentsShown();

  // Until the rows below are drawn, the jump box finds nothing here.
  jumpIndex.current = EMPTY_JUMP_INDEX;

  // A Mate HQ is making is one to draw, whatever the listing holds yet. An application of HQ's
  // alone is drawn only once the listing is complete: before, its Mates are still read, and a
  // reload would paint it as a bare row the Mates' rows then replace.
  const nothing = (complete && menuApps.length > 0) || makingMates ? undefined : emptyReason;

  // Nothing to draw, and the listing may not say "none" yet: its notice, at
  // the menu's own left edge, never an empty state it has not earned.
  if (menuDrawsLoadingRows({ candidates, coming: makingMates, complete, reading, notice })) {
    return <MenuSkeleton className={className} />;
  }
  if (nothing !== undefined && !complete) {
    if (notice !== null)
      return <ListingNotice className={className} notice={notice} onAct={onNoticeAct} />;
    return null;
  }
  // Its rows wait in the loading rows' place while the menu holds them (`hold`).
  if (hold) return <MenuSkeleton className={className} />;

  // A whole list that draws no Mate row: the next load's loading rows stand in for none.
  if (nothing !== undefined && rowsOrgId !== null) rememberMenuRows(rowsOrgId, 0);

  // A whole list that draws no Mate: what its place offers, or nothing (`menuEmptyOffer`).
  if (nothing !== undefined) {
    return (
      <SidebarEmptyPlace
        className={className}
        offer={menuEmptyOffer({ reason: nothing, state: menu.state, door: newProjectDoor })}
        onNewProject={onNewProject}
      />
    );
  }

  // One carrier per project — a project's Mate candidate wins over a bare one
  // — so every row agrees on which container is the environment's.
  const mates = selectMateEnvironments(candidates);
  const mateByProject = new Map(mates.map((mate) => [mate.project.id, mate]));
  const everyEnvironment = [
    ...candidates.filter((candidate) => !mateByProject.has(candidate.project.id)),
    ...mates,
  ];
  const built = buildCanonicalGroupTree(everyEnvironment, {
    apps: menuApps,
    rank: rankZeropsCandidateForListing,
    order: projectOrder.order,
    ...(projectOrder.customOrder === undefined ? {} : { customOrder: projectOrder.customOrder }),
  });
  // HQ's order of its applications (`menuTree`: newest first) under the person's own arrangement,
  // and under each the Mates HQ is making, from their births.
  const arranged = new Map(
    (projectOrder.order === "custom" ? (projectOrder.customOrder ?? []) : []).map((id, at) => [
      id,
      at,
    ]),
  );
  const hqPlace = (groupId: string) =>
    arranged.get(groupId) ?? arranged.size + (menuOrder.get(groupId) ?? menuOrder.size);
  const tree = {
    ...built,
    groups: built.groups
      .map((entry) => ({
        ...entry,
        group: { ...entry.group, pending: comingIn.get(entry.group.groupId) ?? NO_COMING },
      }))
      .sort((left, right) =>
        projectOrder.order === "name"
          ? 0
          : hqPlace(left.group.groupId) - hqPlace(right.group.groupId),
      ),
  };
  const byActivity = projectOrder.order === "activity";
  // A project stands at the latest work of the Mates it lists (Mine / Everyone): under *Mine* a
  // colleague's Mate, hidden, never moves it.
  const view = byActivity
    ? inActivityOrder(
        tree,
        activityRanking(tree, (item) =>
          shown?.(item) === false ? undefined : activityMomentOf(getActivity?.(item)),
        ),
      )
    : tree;
  // One list in the person's order, and none rests apart as an "other" (the owner, 2026-10-11, of
  // the "other projects" fold: "I'd get rid of" it). The overview's cards stand in the same order.
  // A project moves for its work only where the person chose *Last activity*, and not while the
  // pointer is over the list: there the projects hold still like a project's Mates (`inPlace`).
  const listedGroups = view.groups.map((entry) => ({
    ...entry,
    key: entry.group.groupId,
    environments: entry.environments.flatMap(({ item, role }) =>
      item === undefined ? [] : [{ item, role }],
    ),
  }));
  if (!byActivity) drawnOrders.current.delete(PROJECTS_LIST);
  const orderedGroups = byActivity ? inPlace(PROJECTS_LIST, listedGroups) : listedGroups;
  // Every project the order holds, drawn or not: what a move is written into,
  // and what choosing *Custom* elsewhere starts from.
  const onScreen = orderedGroups.map(({ group }) => group.groupId);
  rememberProjectsOnScreen(onScreen);
  const tints = assignCandidateMateTints(candidates);
  /** A Mate's face: its tint, and the shape its person picked or that tint's own. */
  const faceOf = (project: ZeropsCandidate["project"]) => {
    const identity = identities[project.id];
    if (identity !== undefined) return { tint: identity.tint, shape: identity.shape };
    // Before HQ records it: the face picked at its Add, as its open birth keeps it.
    const picked = birthFaceOf(structureView.structure, project.id);
    if (picked !== undefined) return picked;
    const tint = tints.get(project.id) ?? "slate";
    return { tint, shape: mateShapeOf(project, tint) };
  };

  // What the jump box finds, gathered as each project is read (`indexSection`):
  // data only, in the menu's own order — what the box does with a find is its
  // own.
  const jumpMates: JumpMate[] = [];
  const jumpProjects: JumpProject[] = [];
  const jumpChanges: JumpChange[] = [];
  const jumpStops: JumpStop[] = [];
  const indexSection = (input: {
    readonly id: string;
    readonly group: CanonicalGroup | undefined;
    readonly groupName: string | undefined;
    readonly mateEntries: ReadonlyArray<Entry<T>>;
    readonly changeItems: ReadonlyArray<ProjectReviewItem>;
    readonly changeCounts: ReadonlyMap<string, number>;
    /** Its production and stages, each as the chip and its menu say it. */
    readonly stops: ReadonlyArray<JumpStop>;
  }) => {
    const { id, group, groupName, mateEntries, changeItems, changeCounts } = input;
    if (group !== undefined) {
      jumpProjects.push({ groupId: id, name: group.name, mates: mateEntries.length });
    }
    for (const { item } of mateEntries) {
      const name = projectNameInApp(item.project);
      jumpMates.push(
        jumpMateOf({
          projectId: item.project.id,
          name,
          ...faceOf(item.project),
          projectName: groupName,
          environmentId: item.environmentId,
          owner: getOwner?.(item),
          connected: mateAwake(item, hqMates),
          activity: getActivity?.(item),
          reviewWaits: (changeCounts.get(item.project.id) ?? 0) > 0,
          mine: waitsOnViewer(item.project.id),
          pose: matePoseOf(item, minuteMs, mateRowLife(item.project, getComing?.(item))),
        }),
      );
    }
    for (const item of changeItems) {
      if (
        item.target.kind !== "change" ||
        item.mateProjectId === undefined ||
        item.standingLine?.button === undefined
      )
        continue;
      jumpChanges.push({
        key: item.key,
        groupId: id,
        repository: item.target.repository,
        number: item.target.number,
        projectName: groupName,
        label: item.label,
        mateProjectId: item.mateProjectId,
        whose: item.by?.name,
      });
    }
    jumpStops.push(...input.stops);
  };

  /**
   * A project as the menu's unit (the owner, 2026-10-12: "the unit would be project, but one mate =
   * project would look like a mate named with project and name and when more it would be project
   * and it would expand instead of going to detail"): one Mate is its row, "Project · Mate";
   * several are one row with their faces together, open under it once pressed; none, the project
   * alone. Its places, its changes and its release ride its row. Nothing when nobody lives in it.
   */
  const section = (
    id: string,
    entries: ReadonlyArray<Entry<T>>,
    flow: SidebarProjectFlow | undefined,
    groupName: string | undefined,
    // `undefined` for Mates in no project, each its own row.
    group: CanonicalGroup | undefined,
  ): ProjectPlan | null => {
    const everyMate = entries.filter(({ item }) => hasMate(item));
    // Whose Mates the viewer asked to see (Mine / Everyone).
    const mateEntries = everyMate.filter(({ item }) => shown?.(item) ?? true);
    // Its Mates being created — the viewer's own — after their listed ones: the listing holds none yet.
    const coming = (group === undefined ? ungroupedComing : group.pending).filter(
      (member) => member.kind === "mate",
    );
    if (group !== undefined && coming.length > 0) comingByGroup[id] = coming;
    const mateCount = mateEntries.length + coming.length;
    if (mateCount === 0 && (group === undefined || everyMate.length > 0)) return null;
    const others = entries.filter(({ item }) => !hasMate(item));
    // The one derivation the projects page draws from too (`groupFlow.ts`), fed through the page's
    // own input (`groupFlowInputOf`): read once here, so what this row says of the project's
    // changes and places can never disagree with what the page says of the same project.
    //
    // Read whether or not HQ is: what a stop runs, and whether it serves, is the platform's
    // answer, and the places say that much either way.
    const projectFlow: GroupFlow = groupFlow(
      groupFlowInputOf({
        groupId: id,
        // Whether a Mate's conversations arrived is not asked here: unknown
        // reads as not spoken to, as it always did in this menu.
        members: groupMemberFactsOf(
          entries,
          (item) => getActivity?.(item),
          () => false,
          waitsOnViewer,
        ),
        flow: flow === undefined ? undefined : groupFlowReadsOf(flow),
        deployments,
        pending: group?.pending ?? [],
      }),
    );
    // Production and its stages are the project's places: its globe opens them, with every
    // address its Mates have, and what goes wrong with them rises to its row (`ProjectSites`).
    const targetProjectId = (id: string) => {
      const row = flow?.environments.get(id);
      return row === undefined
        ? others.find(({ item }) => item.project.id === id)?.item.project.id
        : row.target.kind === "zerops"
          ? row.target.projectId
          : undefined;
    };
    const stopDeployments = (id: string) => {
      const projectId = targetProjectId(id);
      return projectId === undefined ? undefined : deployments?.get(projectId);
    };
    const stopItem = (projectId: string | undefined) =>
      projectId === undefined
        ? undefined
        : others.find(({ item }) => item.project.id === targetProjectId(projectId))?.item;
    const productionStop =
      "stop" in projectFlow.production ? projectFlow.production.stop : undefined;
    const productionItem = stopItem(productionStop?.id);
    const servingOf = (item: T | undefined): StopServing =>
      item === undefined
        ? { kind: "unknown" }
        : stopServing({
            projectStatus: item.project.status,
            services: item.services?.statuses,
            routes: item.routes ?? [],
          });
    const downOf = (serving: StopServing) => (serving.kind === "down" ? serving.services : []);
    // Until HQ's releases are read, a place is only what the platform alone says: partial.
    const releases: ReleasesAnswer =
      flow !== undefined && flow.releasesKnown !== false
        ? { kind: "answered", failure: flow.releaseFailure, rollbacks: flow.releaseRollbacks }
        : { kind: "waiting" };
    const stopName = (stop: GroupFlowStop) =>
      projectNameInApp(stopItem(stop.id)?.project) || stop.name;
    const stages = projectFlow.stages.map((stop) => ({
      name: stopName(stop),
      stop,
      serving: servingOf(stopItem(stop.id)),
    }));
    const productionServing = servingOf(productionItem);
    const chipsRead = projectChips({
      production: projectFlow.production,
      building:
        productionStop === undefined ? undefined : buildingOf(stopDeployments(productionStop.id)),
      waiting: projectFlow.main.notLive,
      waitingAtLeast: projectFlow.main.notLiveAtLeast,
      changeCount: projectFlow.main.changeCount,
      untold: flow?.releaseUntold ?? NO_UNTOLD,
      serving: productionServing,
      stages,
      stagesBeingCreated: projectFlow.creatingStages.length > 0,
      releases,
    });
    // Where each stop is and how its releases went is HQ's word, as last read (`hqLink`).
    const prodChip = group === undefined ? undefined : drawnChip(chipsRead.prod);
    const stageChipDrawn = group === undefined ? undefined : drawnChip(chipsRead.stage);
    // Each stage as a place of its own says it: its dot and words in the jump box, its section in
    // the globe's popover.
    const stageChips = stages.map(({ stop, serving }) =>
      drawnChip(stageStopChip({ stop, serving, releases })),
    );
    const stopDeployedAt = (projectId: string) => {
      const activated = deployActivatedAt(stopDeployments(projectId));
      return activated ?? stopItem(projectId)?.services?.deployedAt;
    };
    const openStop = (projectId: string) => {
      const declared = flow?.environments.get(projectId);
      return declared === undefined || flow?.onOpenStop === undefined
        ? undefined
        : () => {
            flow.onOpenStop?.(declared);
          };
    };
    const projectName = groupName ?? group?.name ?? "";
    // The jump box finds each place, by its name under its project and by the project's, with the
    // dot and words its section gives it: a find lands on the project's globe.
    const jumpStopsHere: ReadonlyArray<JumpStop> = [
      ...(stageChipDrawn === undefined
        ? []
        : stages.map(({ stop, name }, index) => {
            const own = stageChips[index];
            return {
              projectId: stop.id,
              groupId: id,
              title: environmentTitle("stage", name),
              projectName,
              line: stop.version?.label ?? "",
              dot: own === undefined ? STOP_DOT[stop.state] : chipDot(own),
              word:
                own === undefined
                  ? `Stage ${stop.version?.label ?? ""}`.trim()
                  : chipFace(own).words,
            };
          })),
      ...(productionStop === undefined || prodChip === undefined
        ? []
        : [
            {
              projectId: productionStop.id,
              groupId: id,
              title: environmentTitle("production", stopName(productionStop)),
              projectName,
              line: productionStop.version?.label ?? "",
              dot: chipDot(prodChip),
              word: chipFace(prodChip).words,
            },
          ]),
    ];
    // What its places are doing, as the globe's tag says it (D′): an environment coming up step by
    // step, what landed, a deploy under way — from what the platform says of it (`stopComing`).
    const listedOf = (stop: GroupFlowStop): ListedStop => {
      const item = stopItem(stop.id);
      return {
        stop,
        projectStatus: item?.project.status,
        services: item?.services?.statuses,
        building: buildingOf(stopDeployments(stop.id)) !== undefined,
        routes: item?.routes?.length ?? 0,
        addressPending: item?.addressPending,
      };
    };
    const comingOf = (tier: "stage" | "production", stop: GroupFlowStop): StopComing | undefined =>
      listedStopComing(tier, listedOf(stop));
    const PENDING: StopComing = { kind: "coming", step: "project" };
    const line: HeadingLineInput | undefined =
      group === undefined
        ? undefined
        : {
            production:
              projectFlow.production.kind === "absent" || projectFlow.production.kind === "outside"
                ? undefined
                : {
                    projectId: productionStop?.id,
                    chip: prodChip,
                    git: productionStop?.git,
                    coming:
                      projectFlow.production.kind === "creating"
                        ? PENDING
                        : productionStop === undefined
                          ? undefined
                          : productionStop.git === undefined
                            ? comingOf("production", productionStop)
                            : undefined,
                    building:
                      productionStop !== undefined &&
                      building.has(targetProjectId(productionStop.id) ?? ""),
                  },
            stages: [
              ...stages.map(({ name, stop }) => ({
                projectId: stop.id,
                name,
                git: stop.git,
                coming: stop.git === undefined ? comingOf("stage", stop) : undefined,
                serves: stopServes(listedOf(stop)),
                building: building.has(targetProjectId(stop.id) ?? ""),
              })),
              ...projectFlow.creatingStages.map((creation) => ({
                projectId: creation.projectId,
                name: creation.name,
                coming: PENDING,
                serves: false,
                building: false,
              })),
            ],
          };
    // Its Mates in the order its open rows stand (`groupMateOrder`): the viewer's first, then
    // colleagues', each in the order made — never by what they did.
    const members = everyMate.map(({ item }) => ({
      projectId: item.project.id,
      owner: getOwner?.(item),
      createdAt: item.project.created,
      name: projectNameInApp(item.project),
      item,
    }));
    const mine = new Set(viewerMates(members, personFacts, []));
    const everyOrdered = groupMateOrder(
      members.map((member) => ({ ...member, mine: mine.has(member.projectId) })),
    );
    const shownIds = new Set(mateEntries.map(({ item }) => item.project.id));
    const ordered = everyOrdered.filter(({ projectId }) => shownIds.has(projectId));
    const kind = projectRowKind({ mates: mateCount });
    // A group's fold, from its row's press, its keys or its menu: its Mates unfold under it or
    // fold away.
    const toggle = (opening: boolean) => {
      if (!opening) {
        const scroller = scrollingAncestor(treeRef.current);
        const rows = treeRef.current?.querySelector<HTMLElement>(
          `[data-zerops-group="${CSS.escape(id)}"] [data-zerops-surface="sidebar-project-rows"]`,
        );
        if (scroller !== null && rows !== null && rows !== undefined) {
          setSlack(
            slackForFold(
              {
                scrollTop: scroller.scrollTop,
                clientHeight: scroller.clientHeight,
                scrollHeight: scroller.scrollHeight,
                slack,
              },
              rows.getBoundingClientRect().height,
            ),
          );
        }
      }
      setProjectFolds((folded) => withProjectFold(folded, id, !opening));
      setFolds((moving) => new Map(moving).set(id, opening ? "opening" : "closing"));
    };
    // The project's own verbs, on its row's ··· — first in a single Mate's, read as it draws. A
    // group's Fold or Unfold folds alone: it opens no Mate, as the row's press may.
    const projectMenu = () =>
      group === undefined
        ? NO_MENU
        : projectMenuOf(
            group,
            kind === "group"
              ? {
                  open: !collapsed.has(id),
                  toggle: () => {
                    toggle(collapsed.has(id));
                  },
                }
              : undefined,
            addressesPlace({
              production: productionItem?.project.id,
              stages: stages.map(({ stop }) => targetProjectId(stop.id)),
              mates: ordered.map(({ item }) => item.project.id),
            }),
            kind === "bare",
          );
    const demand =
      group === undefined
        ? null
        : [
            ...stages.map(({ stop }) => stop.id),
            ...(productionStop === undefined ? [] : [productionStop.id]),
          ].map((projectId) => <StopDemand key={projectId} projectId={projectId} />);
    const shownMates = new Map(ordered.map(({ item, projectId }) => [projectId, item]));
    const allMateIds = new Set(everyMate.map(({ item }) => item.project.id));
    const standings = applicationChangeStandings(flow?.changeStandings) ?? [];
    const changesByMate = new Map<string, HqNavigationChange[]>();
    for (const standing of standings) {
      const projectId = standing.mateProjectId;
      if (!shownMates.has(projectId)) continue;
      const mateChanges = changesByMate.get(projectId);
      if (mateChanges === undefined) changesByMate.set(projectId, [standing]);
      else mateChanges.push(standing);
    }
    const changes = standings.filter(
      (change) =>
        change.mateProjectId == null ||
        !allMateIds.has(change.mateProjectId) ||
        shownMates.has(change.mateProjectId),
    );
    const waiting = group === undefined ? undefined : applicationWaitingCount(standings);
    const waitingLine = waiting === undefined ? undefined : `${String(waiting)} waiting for you`;
    const changeCounts = new Map<string, number>();
    const changeItems = changes.flatMap((change) => {
      const projectId = change.mateProjectId;
      const mate = projectId == null ? undefined : shownMates.get(projectId);
      const owner = mate === undefined ? undefined : getOwner?.(mate);
      const colleague = owner?.isViewer === false ? owner : undefined;
      const by =
        mate === undefined
          ? undefined
          : {
              name: projectNameInApp(mate.project),
              ...faceOf(mate.project),
              ownerName: colleague?.called,
              owner: colleague === undefined ? undefined : ownerMark(colleague),
            };
      const item = menuStandingItem({
        change,
        among: changes,
        groupId: id,
        by,
        reader: {
          mateName: by?.name ?? "Mate",
          ownerName: owner?.called,
          userId: viewer,
          person,
          clock: (at) => formatShortTimestamp(at, timestampFormat),
        },
      });
      if (item === undefined) return [];
      if (projectId != null && item.asks)
        changeCounts.set(projectId, (changeCounts.get(projectId) ?? 0) + 1);
      return [item];
    });
    const inReview = (item: T) => changeCounts.get(item.project.id) ?? 0;
    const reviewWaits = (item: T) => inReview(item) > 0;
    indexSection({
      id,
      group,
      groupName,
      mateEntries,
      changeItems,
      changeCounts,
      stops: jumpStopsHere,
    });
    const reviewItems: ReadonlyArray<ProjectReviewItem> = [
      ...changeItems,
      ...ordered.flatMap(({ item, projectId, mine: own }) =>
        (crewRows.get(projectId)?.reviews ?? []).map((review) =>
          crewTaskReviewItem({
            environmentId: review.target.environmentId,
            taskId: review.target.taskId,
            title: review.title,
            by: {
              name: review.crewmate.name,
              tint: review.crewmate.tint,
              shape: review.crewmate.shape,
              crewOf: projectNameInApp(item.project),
            },
            asks: own,
            mateProjectId: projectId,
          }),
        ),
      ),
    ];
    // Its places — production, its stages, and every address each of its Mates has — behind the
    // globe; what goes wrong with them, or comes up, as the tag beside its changes (`ProjectSites`).
    // Deployed outside Mate, at an address somebody gave: that address is production's.
    const outsideAddress =
      projectFlow.production.kind === "outside" ? projectFlow.production.address : null;
    const production =
      prodChip === undefined
        ? outsideAddress === null
          ? undefined
          : () => outsideProductionMenu(outsideAddress)
        : (nowMs: number) =>
            productionMenu({
              chip: prodChip,
              projectId: productionItem?.project.id,
              environmentId: productionStop?.id,
              git:
                productionStop?.git === undefined
                  ? undefined
                  : {
                      delivery: productionStop.git,
                      environment: (() => {
                        const row = flow?.environments.get(productionStop.id);
                        return row?.target.kind === "git"
                          ? { target: row.target, tier: row.tier }
                          : undefined;
                      })(),
                      repos: flow?.repos,
                    },
              failure: releases.kind === "answered" ? releases.failure : undefined,
              down: downOf(productionServing),
              routes: productionItem?.routes ?? [],
              nowMs,
            });
    const stagesMenu =
      stages.length === 0 && projectFlow.creatingStages.length === 0
        ? undefined
        : (nowMs: number) =>
            stageMenu({
              stages: stages.map(({ name, stop, serving }, index) => ({
                projectId: stop.id,
                name,
                stop,
                git:
                  stop.git === undefined
                    ? undefined
                    : {
                        delivery: stop.git,
                        environment: (() => {
                          const row = flow?.environments.get(stop.id);
                          return row?.target.kind === "git"
                            ? { target: row.target, tier: row.tier }
                            : undefined;
                        })(),
                        repos: flow?.repos,
                      },
                chip: stageChips[index],
                deployedAt: stopDeployedAt(stop.id),
                down: downOf(serving),
                routes: stopItem(stop.id)?.routes ?? [],
                service: stopItem(stop.id)?.services?.statuses.find(({ runtime }) => runtime)
                  ?.hostname,
              })),
              creating: projectFlow.creatingStages.map((creation) => ({
                projectId: creation.projectId,
                name: creation.name,
              })),
              nowMs,
            });
    const dragOf =
      group === undefined || projectOrder.order !== "custom"
        ? undefined
        : (event: ReactPointerEvent<HTMLElement>) => {
            reorder.startDrag({ groupId: id, name: group.name }, event, (groupId, before) => {
              moveProject(groupId, before, group.name);
            });
          };
    // What the project's rows are handed: the same functions from draw to draw, reading this
    // draw's closures, and the same review and places while what they say holds — a memoised
    // row redraws for its own news alone.
    const refs = projectRefsOf(id);
    projectLatest.set(id, {
      out: () => {
        focusProjectRow(id);
      },
      drag: (event) => {
        dragOf?.(event);
      },
      menu: projectMenu,
      production,
      stages: stagesMenu,
      openStop,
      openPage: () => {
        (onOpenGroup === undefined ? onBrowseProjects : () => onOpenGroup(id))();
      },
    });
    const held = projectShared.get(id);
    const review: ProjectReviewData | undefined =
      group === undefined
        ? undefined
        : shareEqual(held?.review, {
            groupId: id,
            projectName,
            items: reviewItems,
            progress: flow?.releaseProgress,
            release:
              flow?.releaseOffered === true
                ? {
                    waiting: projectFlow.main.notLive,
                    atLeast: projectFlow.main.notLiveAtLeast,
                    changeCount: projectFlow.main.changeCount,
                    // Offered, and somebody else's to make: its mark asks the person nothing.
                    ...(releaseOnViewer(id) ? {} : { quiet: true as const }),
                  }
                : undefined,
          });
    const sitesRead =
      group === undefined
        ? undefined
        : shareEqual(held?.sitesRead, {
            projectName,
            mates: everyOrdered.map(({ item, name }) => ({
              candidate: item,
              ...faceOf(item.project),
              mine: personFacts[item.project.id]?.mine,
              threadKey: getActivity?.(item)?.threadKey,
              name,
              owner: getOwner?.(item),
            })),
            prodChip,
            stageChip: stageChipDrawn,
            line,
            production: production !== undefined,
            outsideAddress,
            stages: stagesMenu !== undefined,
          });
    const sites: ProjectSitesInput | undefined =
      sitesRead === undefined
        ? undefined
        : held?.sites !== undefined &&
            held.sitesRead === sitesRead &&
            held.onAskToFix === onAskToFix
          ? held.sites
          : {
              groupId: id,
              projectName: sitesRead.projectName,
              production: sitesRead.production ? refs.production : undefined,
              stages: sitesRead.stages ? refs.stages : undefined,
              mates: sitesRead.mates,
              prodChip: sitesRead.prodChip,
              stageChip: sitesRead.stageChip,
              line: sitesRead.line,
              onAskToFix,
              onOpenStop: refs.openStop,
              onOpenPage: refs.openPage,
            };
    const mateIds = everyOrdered.map(({ item }) => item.project.id);
    projectShared.set(id, {
      mateIds: shareEqual(held?.mateIds, mateIds) ?? mateIds,
      review,
      sitesRead,
      sites,
      onAskToFix,
    });
    // One Mate's row, as its project's (solo), under its open group (kid), or in no project.
    const standingOf = (projectId: string) =>
      mostUrgentStanding(changesByMate.get(projectId) ?? []);
    const mateRow = (item: T, at: "solo" | "kid" | "alone") => {
      const active = item.project.id === activeProjectId;
      const apps =
        projectFlow.mates.find((mate) => mate.projectId === item.project.id)?.previews ?? NO_APPS;
      const number = numbers.get(item.project.id);
      const change = standingOf(item.project.id);
      return (
        // Keyed as the tree's member (`menuTree`): by the birth HQ made it from, else its project —
        // the key its row had while HQ was making it, so the row stays one row through the hello.
        // Never its candidate's key, which moves between the project and the project's container
        // as the listing's services are read, and a key that moves rebuilds every row at once.
        <MateUnit
          active={active}
          key={mateKeyOf(item)}
          kid={at === "kid"}
          projectId={item.project.id}
        >
          <MateRow
            keyedReadings={keyedReadings}
            actions={getMateActions?.(item, getActivity?.(item))}
            active={active}
            activity={keyedReadings ? undefined : getActivity?.(item)}
            up={mateAwake(item, hqMates)}
            apps={apps}
            candidate={item}
            change={change}
            landed={latestMateMerge(flow?.merged, item.project.id)}
            changePerson={change?.key === "waits-for-person" ? person(change.userId) : undefined}
            coming={getComing?.(item)}
            conversationsRead={getConversationsRead?.(item) === true}
            crew={getCrew?.(item)}
            crewFacts={crewRows.get(item.project.id)}
            onOpenCrew={onOpenCrew}
            keys={mateKeys}
            kid={at === "kid"}
            number={number !== undefined && number <= 9 ? number : undefined}
            numbers={numbersShown}
            onDragStart={at === "solo" && dragOf !== undefined ? refs.drag : undefined}
            onOut={at === "kid" ? refs.out : undefined}
            onSelect={onSelect}
            owner={keyedReadings ? undefined : getOwner?.(item)}
            project={at === "solo" ? projectName : undefined}
            projectMenu={at === "solo" ? refs.menu : undefined}
            review={at === "solo" ? review : undefined}
            reviewWaits={reviewWaits(item)}
            inReview={inReview(item)}
            sites={at === "solo" ? sites : undefined}
            timestampFormat={timestampFormat}
            waitingLine={at === "solo" ? waitingLine : undefined}
            {...faceOf(item.project)}
          />
        </MateUnit>
      );
    };
    const comingRow = (member: ZeropsGroupPendingMember, at: "solo" | "kid" | "alone") => {
      const active = member.projectId === activeProjectId;
      return (
        // Keyed by its birth: the row stays the same row while its project's id replaces the
        // birth's own, and once its Mate's row stands in its place.
        <MateUnit
          active={active}
          key={memberKeyOf(member)}
          kid={at === "kid"}
          projectId={member.projectId}
        >
          <ComingMateRow
            active={active}
            shared={member.intent === undefined ? undefined : getBirth?.(member.intent)}
            coming={member}
            kid={at === "kid"}
            name={member.name}
            onOpen={onOpenComing}
            project={at === "solo" ? projectName : undefined}
            waitingLine={at === "solo" ? waitingLine : undefined}
          />
        </MateUnit>
      );
    };
    // Every Mate of its, as "the next one that waits" walks them: in its rows' order, the ones
    // being created after its listed ones, as its rows draw them.
    const order = [
      ...ordered.map((entry) => entry.projectId),
      ...coming.map((member) => member.projectId),
    ];

    if (group === undefined) {
      // Mates in no project: each its own row, its name alone, numbered and walked as drawn; those
      // HQ is making after them.
      const rows = inPlace(id, [
        ...ordered.map(({ item }) => ({
          key: mateKeyOf(item),
          mate: item.project.id as string | undefined,
          draw: () => mateRow(item, "alone"),
        })),
        ...coming.map((member) => ({
          key: memberKeyOf(member),
          mate: undefined,
          draw: () => comingRow(member, "alone"),
        })),
      ]);
      const drawnOrder = rows.flatMap((row) => (row.mate === undefined ? [] : [row.mate]));
      return {
        drawn: drawnOrder,
        order: drawnOrder,
        folds: false,
        render: () => <>{rows.map((row) => row.draw())}</>,
      };
    }
    if (kind === "solo") {
      const only = ordered[0];
      return {
        drawn: only === undefined ? [] : [only.projectId],
        order,
        folds: false,
        render: () => (
          <RowMarksScope
            mates={only === undefined ? NO_ROW_MATES : [only.projectId]}
            review={review}
          >
            {demand}
            {only === undefined
              ? coming[0] === undefined
                ? null
                : comingRow(coming[0], "solo")
              : mateRow(only.item, "solo")}
          </RowMarksScope>
        ),
      };
    }
    if (kind === "bare") {
      return {
        drawn: [],
        order,
        folds: false,
        render: () => (
          <RowMarksScope mates={NO_ROW_MATES} review={review}>
            {demand}
            <ProjectBareRow
              groupId={id}
              keys={mateKeys}
              line={waitingLine ?? codeStandingLine(codeStandings(id).standing)?.words}
              menu={projectMenu()}
              name={projectName}
              onDragStart={dragOf}
              onOpen={() => {
                if (codeStandings(id).offers.review)
                  void navigate({
                    to: "/projects/$projectKey/delete",
                    params: { projectKey: id },
                    search: {},
                  });
                else (onOpenGroup === undefined ? onBrowseProjects : () => onOpenGroup(id))();
              }}
              review={review}
              sites={sites}
            />
          </RowMarksScope>
        ),
      };
    }
    // A group: its row, then its Mates under it while it stands open.
    const open = !collapsed.has(id);
    const fold = folds.get(id);
    if (!open) drawingFolded.current.set(id, activeConversation ?? null);
    const readings = ordered.map(({ item }) => {
      const live = getActivity?.(item);
      const asks = live !== undefined && asksPerson(live.kind) && waitsOnViewer(item.project.id);
      return {
        projectId: item.project.id,
        // Its own question, or its crew's — never work waiting to land, which Review holds.
        asksViewer: asks || crewRows.get(item.project.id)?.need?.kind === "ask",
        at: live?.at,
        working: live?.kind === "working",
        runSince: live?.runSince,
        // An automated Mate waiting for a task never outranks another Mate's news.
        waitsForTask:
          live?.kind !== "working" && mateAutomation(item.project.hq?.mate)?.task === null,
      };
    });
    const { lead, asks } = groupLead(readings);
    const leadEntry = ordered.find((entry) => entry.projectId === lead);
    const leadStanding = leadEntry === undefined ? undefined : standingOf(leadEntry.projectId);
    const cluster = clusterFaces(
      [...ordered.map((entry) => entry.projectId), ...coming.map((member) => member.projectId)],
      lead,
    );
    const birthNeedsAttention = (member: ZeropsGroupPendingMember) =>
      comingStopped(member, member.intent === undefined ? undefined : getBirth?.(member.intent));
    const faces: ReadonlyArray<ClusterFace> = cluster.shown.flatMap((projectId) => {
      const entry = ordered.find((candidate) => candidate.projectId === projectId);
      if (entry === undefined) {
        const member = coming.find((candidate) => candidate.projectId === projectId);
        if (member === undefined) return [];
        const tint = member.face?.tint ?? "slate";
        return [
          {
            projectId,
            name: member.name,
            tint,
            shape: member.face?.shape ?? mateShapeOf(undefined, tint),
            state: mateBirthFace(birthNeedsAttention(member)),
            known: true,
            badge: null,
          },
        ];
      }
      const { item } = entry;
      const live = getActivity?.(item);
      const comingNow = getComing?.(item);
      const life = mateRowLife(item.project, comingNow);
      const read = mateRowReading({
        name: entry.name,
        connected: mateAwake(item, hqMates),
        activity: live,
        reviewWaits: reviewWaits(item),
        mine: waitsOnViewer(item.project.id),
        pose: matePoseOf(item, minuteMs, life),
        free: mateAutomation(item.project.hq?.mate)?.task === null,
      });
      const view = mateLifeRowView(read, life, comingNow);
      const owner = getOwner?.(item);
      return [
        {
          projectId,
          name: entry.name,
          ...faceOf(item.project),
          state: view.face,
          known: live !== undefined && live.remembered !== true,
          badge:
            owner === undefined || owner.isViewer
              ? null
              : ownerBadge({ kind: "person", mark: ownerMark(owner) }, false),
        },
      ];
    });
    const current = groupHoldsCurrent({
      open,
      mates: [...ordered.map((entry) => entry.projectId), ...coming.map((m) => m.projectId)],
      active: activeProjectId ?? undefined,
    });
    if (current) bandKey = `group:${id}`;
    const row = (
      <ProjectGroupRow
        asksMore={Math.max(0, asks.length - 1)}
        current={current}
        faces={faces}
        groupId={id}
        keyedReadings={keyedReadings}
        keys={mateKeys}
        lead={
          leadEntry === undefined
            ? undefined
            : {
                candidate: leadEntry.item,
                activity: keyedReadings ? undefined : getActivity?.(leadEntry.item),
                up: mateAwake(leadEntry.item, hqMates),
                coming: getComing?.(leadEntry.item),
                conversationsRead: getConversationsRead?.(leadEntry.item) === true,
                owner: keyedReadings ? undefined : getOwner?.(leadEntry.item),
                reviewWaits: reviewWaits(leadEntry.item),
                change: leadStanding,
                landed: latestMateMerge(flow?.merged, leadEntry.projectId),
                changePerson:
                  leadStanding?.key === "waits-for-person"
                    ? person(leadStanding.userId)
                    : undefined,
                tint: faceOf(leadEntry.item.project).tint,
                asks: asks.length > 0,
                crew: crewRows.get(leadEntry.projectId),
              }
        }
        mates={mateCount}
        menu={projectMenu()}
        more={cluster.more}
        name={projectName}
        pendingNeedsAttention={leadEntry === undefined && coming.some(birthNeedsAttention)}
        onDragStart={dragOf}
        onInto={() => {
          treeRef.current
            ?.querySelector<HTMLElement>(
              `[data-zerops-group="${CSS.escape(id)}"] [data-zerops-kids] [data-zerops-row]`,
            )
            ?.focus();
        }}
        onPress={() => {
          const press = groupRowPress({
            open,
            mine: viewerMates(ordered, personFacts, coming),
            current,
          });
          toggle(press.open);
          if (press.select === undefined) return;
          const chosen = ordered.find((entry) => entry.projectId === press.select);
          if (chosen === undefined) return;
          slideSelectedBandTo(chosen.projectId);
          onSelect(chosen.item);
        }}
        onToggle={() => {
          toggle(!open);
        }}
        open={open}
        review={review}
        sites={sites}
        timestampFormat={timestampFormat}
        waitingLine={waitingLine}
      />
    );
    // Folded, the group is its row alone; a fold under way keeps its Mates drawn until they have
    // folded away. A fragment either way, so the row keeps its node — and the focus of the press
    // that folded it.
    const kidsDrawn = open || fold === "closing";
    // The viewer's Mates first, those they are making after their listed ones and before
    // colleagues': a Mate made here is the viewer's from its press, so its row stands where its
    // listed row will, and never leaps over the others. Held in place only while open: a folded
    // project's rows are on no screen, and it opens in its order now.
    const kidRows = [
      ...ordered
        .filter((entry) => entry.mine)
        .map(({ item }) => ({
          key: mateKeyOf(item),
          mate: item.project.id as string | undefined,
          draw: () => mateRow(item, "kid"),
        })),
      ...coming.map((member) => ({
        key: memberKeyOf(member),
        mate: undefined,
        draw: () => comingRow(member, "kid"),
      })),
      ...ordered
        .filter((entry) => !entry.mine)
        .map(({ item }) => ({
          key: mateKeyOf(item),
          mate: item.project.id as string | undefined,
          draw: () => mateRow(item, "kid"),
        })),
    ];
    if (!open) drawnOrders.current.delete(id);
    const kids = open ? inPlace(id, kidRows) : kidRows;
    // Numbered (⌥1–9) and walked ("the next one that waits") in the order drawn.
    const drawnOrder = kids.flatMap((row) => (row.mate === undefined ? [] : [row.mate]));
    return {
      drawn: open ? drawnOrder : [],
      order: drawnOrder,
      folds: true,
      render: () =>
        !kidsDrawn ? (
          <RowMarksScope mates={NO_ROW_MATES} review={review}>
            {demand}
            {row}
          </RowMarksScope>
        ) : (
          <RowMarksScope
            mates={open ? ordered.map((entry) => entry.projectId) : NO_ROW_MATES}
            review={review}
          >
            {demand}
            {row}
            <SidebarProjectFold
              motion={fold}
              onOpened={bringUnfoldedIntoView}
              onSettled={() => {
                settleFold(id);
              }}
              open={open}
            >
              {kids.map((row) => row.draw())}
            </SidebarProjectFold>
          </RowMarksScope>
        ),
    };
  };

  /**
   * A project's ···: its own verbs — fold, add a Mate, open it, its addresses (at `place`, its
   * production or first place), move it, set a place up; `withoutMate`, Start a Mate and, to whoever
   * may delete it, its Delete (app-lifecycle.md).
   */
  const projectMenuOf = (
    group: CanonicalGroup,
    fold: { readonly open: boolean; readonly toggle: () => void } | undefined,
    place: string | undefined,
    withoutMate = false,
  ): ReadonlyArray<HeadingMenuEntry> => {
    const flow = getFlow?.(group.groupId);
    const environments = applicationEnvironments(
      environmentFacts(
        group.groupId,
        flow === undefined
          ? undefined
          : {
              environments: [...flow.environments.values()],
              recipeRead: flow.recipeRead === true,
              recipeTiers: flow.recipeTiers ?? [],
              merged: flow.merged ?? [],
              pullRequests: flow.pullRequests,
              outside: flow.outside,
            },
      ),
    );
    const door = addMateDoor(group.groupId);
    const mateOffers = projectMateOffers({
      door,
      automatedMates: onAddAutomatedMates !== undefined,
    });
    return projectHeadingMenu({
      collapsed: fold?.open === false,
      onToggle: fold?.toggle,
      startMate: withoutMate,
      onDelete: projectDeleteOffered({
        withoutMate,
        mayDelete: orgOffer("delete_app").kind === "allowed",
      })
        ? {
            name: group.name,
            act: () => {
              void navigate({
                to: "/projects/$projectKey/delete",
                params: { projectKey: group.groupId },
                search: {},
              });
            },
          }
        : undefined,
      // Offered, or — refused to a person who works with a Mate here — drawn disabled with whom
      // to ask; a person who only reads sees none (`addMateDoor`).
      onAddMate: mateOffers.newMate
        ? () => {
            onAddMate?.(group.groupId);
          }
        : undefined,
      onAddAutomatedMates:
        mateOffers.automatedMates && onAddAutomatedMates !== undefined
          ? () => {
              onAddAutomatedMates(group.groupId);
            }
          : undefined,
      addMateWhy:
        door.kind === "off"
          ? door.why
          : addMateGate({
              group,
              environments:
                orderedGroups.find((entry) => entry.group.groupId === group.groupId)
                  ?.environments ?? [],
            }),
      onOpen:
        onOpenGroup === undefined
          ? onBrowseProjects
          : () => {
              onOpenGroup(group.groupId);
            },
      onBoard: () => {
        void navigate({ to: "/group/$groupId/board", params: { groupId: group.groupId } });
      },
      onAddresses:
        place === undefined || accountOrgId === null
          ? undefined
          : () => {
              useAddressesSheet
                .getState()
                .open({ orgId: accountOrgId, projectId: place, groupId: group.groupId });
            },
      onInvite:
        onInvite === undefined
          ? undefined
          : () => {
              onInvite(group.groupId);
            },
      reorder: {
        canMoveUp: neighbours(group.groupId).indexOf(group.groupId) > 0,
        canMoveDown: neighbours(group.groupId).at(-1) !== group.groupId,
        onMove: (direction) => {
          moveByKey(group.groupId, group.name, direction);
        },
      },
      setUp: (["stage", "production"] as const)
        .filter((tier) => environments.addable[tier])
        .map((tier) => ({
          label: environmentDoorLabel(tier, tier === "stage" ? "Stage" : "Production"),
          act:
            onSetUp === undefined
              ? onBrowseProjects
              : () => {
                  onSetUp(group.groupId, tier);
                },
        })),
      onBrowseProjects,
    });
  };

  /** A project's own row takes the focus: its group's, or its one Mate's. */
  const focusProjectRow = (groupId: string) => {
    treeRef.current
      ?.querySelector<HTMLElement>(`[data-zerops-group="${CSS.escape(groupId)}"] [data-zerops-row]`)
      ?.focus();
  };

  // HQ applications remain visible when they hold only stage/production placements.
  // The viewer's Mate filter still hides applications whose Mates are all filtered out.
  const groups = orderedGroups.filter(
    ({ group, environments }) =>
      !environments.some(({ item }) => hasMate(item)) ||
      environments.some(({ item }) => hasMate(item) && (shown?.(item) ?? true)) ||
      group.pending.some((member) => member.kind === "mate"),
  );
  // A group of Mates is one row until its person opens it (`projectFolded`): what they opened or
  // folded is kept.
  const collapsed: ReadonlySet<string> = new Set(
    groups
      .map(({ group }) => group.groupId)
      .filter((groupId) => projectFolded(projectFolds, groupId)),
  );
  const ungrouped = view.ungrouped.map((item) => ({ item, role: undefined }));
  const ungroupedMates = ungrouped.some(({ item }) => hasMate(item) && (shown?.(item) ?? true));

  // The projects drawn, in order: a move by keyboard or by drag names its
  // place by these neighbours, and the order it writes still holds the rest.
  const drawn = new Set(groups.map(({ group }) => group.groupId));
  const neighbours = (_id: string) => onScreen.filter((entry) => drawn.has(entry));
  const moveProject = (groupId: string, before: string | null, name: string) => {
    if (before !== null && !onScreen.includes(before)) return;
    const next = movedBefore(onScreen, groupId, before);
    projectOrder.choose("custom", next);
    reorder.announce(movedAnnouncement(name, next.indexOf(groupId) + 1, next.length));
  };
  const moveByKey = (groupId: string, name: string, direction: "up" | "down") => {
    const before = keyboardTarget(neighbours(groupId), groupId, direction);
    if (before === undefined) return;
    moveProject(groupId, before, name);
    // The project moves in the DOM, and a moved node can drop its focus.
    requestAnimationFrame(() => {
      focusProjectRow(groupId);
    });
  };

  // The open conversation's row wears the band — or, folded around it, its group's row.
  let bandKey: string | null | undefined = activeProjectId;
  // Every project planned first — which of its Mates it draws as rows, and in what order — so the
  // Mates drawn are numbered top to bottom (⌥1–9) before any row is drawn.
  const numbers = new Map<string, number>();
  const plans = groups.map(({ group, environments }) => ({
    group,
    plan: section(
      group.groupId,
      environments,
      getFlow?.(group.groupId),
      groupNameUnread(group) ? undefined : group.name,
      group,
    ),
  }));
  const ungroupedPlan =
    ungroupedMates || ungroupedComing.some((member) => member.kind === "mate")
      ? section("ungrouped", ungrouped, undefined, undefined, undefined)
      : null;
  for (const plan of [...plans.map((entry) => entry.plan), ungroupedPlan]) {
    for (const projectId of plan?.drawn ?? []) numbers.set(projectId, numbers.size + 1);
  }
  mateOrder.current = [
    ...plans.flatMap((entry) => entry.plan?.order ?? []),
    ...(ungroupedPlan?.order ?? []),
  ];
  // What no project drawn here holds any more lets go of what its rows were handed.
  for (const id of [...projectShared.keys()]) {
    if (drawn.has(id)) continue;
    projectShared.delete(id);
    projectLatest.delete(id);
    projectRefs.delete(id);
  }
  // What the next load's loading rows stand in for, once the list is whole.
  // Under the organization whose rows these are (HQ's own word of it, `structureView`).
  if (complete && rowsOrgId !== null)
    rememberMenuRows(
      rowsOrgId,
      plans.filter((entry) => entry.plan !== null).length + (ungroupedPlan?.drawn.length ?? 0),
    );
  const groupSections = plans.map(({ group, plan }) => (
    <section
      className={cn(
        "flex flex-col gap-1.5 transition-opacity",
        reorder.dragging === group.groupId && "opacity-40",
      )}
      data-zerops-group={group.groupId}
      key={group.groupId}
    >
      {plan?.render()}
    </section>
  ));
  // Under *Mine*, how many Mates the list leaves out.
  const hiddenMates =
    shown === undefined
      ? 0
      : candidates.filter((item) => hasMate(item) && !platformOnly(item) && !shown(item)).length;
  const ungroupedSection =
    ungroupedPlan === null ? null : (
      <section className="flex flex-col gap-1.5" data-zerops-ungrouped="true">
        {/* Nothing groups these: a quiet word sets them apart where there are projects above. */}
        {groups.length > 0 ? (
          <span className={QUIET_LINE} data-zerops-surface="sidebar-ungrouped-label">
            Ungrouped
          </span>
        ) : null}
        {ungroupedPlan.render()}
      </section>
    );
  // Under the Mates: what only Platform holds, on one quiet line that never moves, its rows opening
  // under it once the person asks for them.
  const platformRows = [
    ...new Map(view.ungrouped.filter(platformOnly).map((item) => [item.project.id, item])),
  ];
  const platformSection =
    platformRows.length === 0 ||
    (onShowPlatformProjects === undefined && !showPlatformProjects) ? null : (
      <section className="flex flex-col" data-zerops-platform-projects="true">
        <span
          className={`${QUIET_LINE} flex items-center gap-1.5`}
          data-zerops-surface="sidebar-platform-label"
        >
          <span className="truncate">{`${String(platformRows.length)} Platform ${platformRows.length === 1 ? "project" : "projects"}`}</span>
          {onShowPlatformProjects === undefined ? null : (
            <>
              <span aria-hidden="true">·</span>
              <InlineButton
                aria-expanded={showPlatformProjects}
                tone="muted"
                data-zerops-surface="sidebar-platform-projects-toggle"
                onClick={() => {
                  setPlatformMotion(showPlatformProjects ? "closing" : "opening");
                  onShowPlatformProjects(!showPlatformProjects);
                }}
              >
                {showPlatformProjects ? "Hide" : "Show"}
              </InlineButton>
            </>
          )}
        </span>
        {showPlatformProjects || platformMotion === "closing" ? (
          <SidebarProjectFold
            motion={platformMotion}
            onOpened={bringUnfoldedIntoView}
            onSettled={() => {
              setPlatformMotion(undefined);
            }}
            open={showPlatformProjects}
          >
            {platformRows.map(([projectId, item]) => (
              <PlatformProjectRow
                key={projectId}
                name={projectNameInApp(item.project)}
                projectId={projectId}
              />
            ))}
          </SidebarProjectFold>
        ) : null}
      </section>
    );
  jumpIndex.current = {
    mates: jumpMates,
    projects: jumpProjects,
    changes: jumpChanges,
    stops: jumpStops,
  };

  return (
    <nav
      aria-label="Mates"
      // The list stands 16 px under the logo row: the row and the projects
      // are two groups, and the first project's name reads as the start of
      // another, 43 px under the mark's foot (the owner, 2026-09-29: "first
      // project is too close to logo"). Its own stacking context, so the
      // selected band stands behind every row.
      className={cn("relative isolate flex flex-col gap-1.5 pt-4", className)}
      data-zerops-surface="sidebar-environments"
      onPointerEnter={holdOrder.hold}
      onPointerLeave={holdOrder.release}
      ref={treeRef}
    >
      {structureView.updateRequired ? (
        <div className="px-4 pb-3 text-caption text-sidebar-muted-foreground" role="status">
          HQ needs an update to show all navigation facts.
        </div>
      ) : null}
      <KeptGitQuestions />
      <SidebarSelectedBand current={bandKey} />
      {/* Every project, one list: none folds behind "N other projects" (the owner, 2026-10-11). */}
      {groupSections}
      {ungroupedSection}
      {/* What the list leaves out, each on the same quiet line under it, set apart from the
          Mates as one group: the Mates *Mine* hides, then the projects only Platform holds. */}
      {(hiddenMates === 0 || onShowEveryone === undefined) && platformSection === null ? null : (
        <div className="mt-3 flex flex-col" data-zerops-surface="sidebar-left-out">
          {hiddenMates === 0 || onShowEveryone === undefined ? null : (
            <span
              className={`${QUIET_LINE} flex items-center gap-1.5`}
              data-zerops-surface="sidebar-hidden-mates"
            >
              <span className="truncate">{`${String(hiddenMates)} ${hiddenMates === 1 ? "Mate" : "Mates"} hidden`}</span>
              <span aria-hidden="true">·</span>
              <InlineButton
                data-zerops-surface="sidebar-show-everyone"
                onClick={onShowEveryone}
                tone="muted"
              >
                Show everyone
              </InlineButton>
            </span>
          )}
          {platformSection}
        </div>
      )}

      {/* Rows already held, and the listing not all read: they may not be all
          the Mates there are, so the notice stays under them (§3.4). */}
      {notice === null ? null : (
        <ListingNotice className="mt-6" notice={notice} onAct={onNoticeAct} />
      )}
      {slack === 0 ? null : (
        <div
          aria-hidden="true"
          className="shrink-0"
          data-zerops-surface="sidebar-fold-slack"
          style={{ height: slack }}
        />
      )}
      {reorder.overlay}
    </nav>
  );
}

/**
 * What the account says (`accountFootLine`) — its lapse, or its inventory's lasting trouble — as
 * one quiet line pinned at the menu's foot: what is true and what happens, with its actions. The
 * rows above keep what they have; nothing is covered or frozen.
 */
export function SidebarAccountLine({
  sentence,
  title,
  actions,
}: {
  readonly sentence: string;
  /** What isn't answering, named under the sentence. */
  readonly title?: string | null | undefined;
  readonly actions: ReadonlyArray<{
    readonly label: string;
    readonly run: () => void;
    readonly busy?: boolean;
  }>;
}) {
  return (
    <div
      className="flex h-10 shrink-0 items-center gap-1 ps-4 pe-2 py-1 text-caption text-sidebar-muted-foreground"
      data-zerops-surface="sidebar-account-line"
      role="status"
    >
      <span className="me-1 flex min-w-0 flex-col">
        <span className="truncate">{sentence}</span>
        {/* What isn't answering, named where a screenshot of the report carries it. */}
        {title == null ? null : <span className="truncate opacity-75">{title}</span>}
      </span>
      {actions.map(({ label, run, busy = false }) => (
        <Button disabled={busy} key={label} onClick={run} size="xs" variant="sidebar">
          {label}
        </Button>
      ))}
    </div>
  );
}

/**
 * What scrolls the menu: the sidebar's viewport, or the page where nothing
 * inside does. Nothing where the menu is not drawn (a test's renderer).
 */
function scrollingAncestor(element: HTMLElement | null): HTMLElement | null {
  if (element === null) return null;
  for (let node = element.parentElement; node !== null; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
  }
  const page = element.ownerDocument.scrollingElement;
  return page instanceof HTMLElement ? page : null;
}

/**
 * A group, or the Platform projects, just opened at the list's end lands its rows below the view:
 * scrolled up to them, as the menu scrolls elsewhere (smooth, unless motion is reduced); where they
 * already stand in view the list stays (`unfoldScroll`).
 */
function bringUnfoldedIntoView(rows: HTMLElement): void {
  const scroller = scrollingAncestor(rows);
  const group = rows.closest("[data-zerops-group], [data-zerops-platform-projects]");
  if (scroller === null || group === null) return;
  const by = unfoldScroll({
    view: scroller.getBoundingClientRect(),
    unit: { top: group.getBoundingClientRect().top, bottom: rows.getBoundingClientRect().bottom },
  });
  if (by === 0) return;
  const still = prefersReducedMotion();
  scroller.scrollBy({ top: by, behavior: still ? "auto" : "smooth" });
}

/** The listing's notice (`candidatesNotice`) with its one affordance, at the menu's left edge. */
/**
 * HQ not answering (SPEC §6.2.3): the structure under it is the last one read. A status, not an
 * alert — the Mates' conversations go on without HQ.
 */
/**
 * How current the menu is while HQ is not answering it (`hqOutage`, SPEC §6.2.3), in the header
 * row: a spinner while HQ's first read catches up; a spinner and its words while HQ is slow on a
 * connection that holds, with nothing to try again; in words once HQ has been away past its budget
 * ("HQ has been restarting since … — showing what it last said") or it never answered ("HQ unavailable") —
 * the whole line in its tooltip, and *Try again* on a press where it is offered. Never a line above
 * the list: the owner, 2026-10-05, of one that pushed the menu down and back on every reconnect.
 */
export function SidebarHqStatus({
  kind,
  line,
  onAgain,
  compact = false,
}: {
  readonly kind: HqOutage["kind"];
  readonly line: string;
  readonly onAgain?: (() => void) | undefined;
  /** Beside the Chief Mate's row the bar has room for a square, not words: a sign, its words in
   *  its tooltip (the owner, 2026-10-12, of the line drawn over the Chief's mark). */
  readonly compact?: boolean;
}) {
  // Catching up or slow, HQ is working: its spinner turns.
  const working = kind === "syncing" || kind === "slow";
  const spinner = <Spinner aria-hidden="true" size="xs" tone="muted" />;
  if (compact && kind !== "syncing") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            onAgain === undefined ? (
              <span
                className="grid size-8 flex-none place-items-center text-muted-foreground"
                data-zerops-surface="sidebar-hq-outage"
                role="status"
              />
            ) : (
              <Button
                data-zerops-surface="sidebar-hq-outage"
                onClick={onAgain}
                size="icon-md"
                variant="sidebar"
              />
            )
          }
        >
          {kind === "slow" ? spinner : <CloudOffIcon aria-hidden="true" className="size-4" />}
          <span className="sr-only">{onAgain === undefined ? line : `${line} Try again.`}</span>
        </TooltipTrigger>
        <TooltipPopup variant="rich" side="bottom">
          {onAgain === undefined ? line : `${line} Press to try again.`}
        </TooltipPopup>
      </Tooltip>
    );
  }
  // Words give way to the header's other members and wrap; the spinner keeps its size.
  const fit = kind === "syncing" ? "shrink-0" : "min-w-0";
  const words = (
    <>
      {working ? spinner : null}
      {kind === "syncing" ? null : (
        <span
          aria-hidden="true"
          className="line-clamp-2 text-left text-caption leading-tight text-sidebar-muted-foreground"
        >
          {line}
        </span>
      )}
      <span className="sr-only">{onAgain === undefined ? line : `${line} Try again.`}</span>
    </>
  );
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <Tooltip>
        {onAgain === undefined ? (
          <TooltipTrigger
            render={
              <span
                className={cn("inline-flex items-center gap-1.5", fit)}
                data-zerops-surface="sidebar-hq-outage"
                role="status"
              />
            }
          >
            {words}
          </TooltipTrigger>
        ) : (
          <TooltipTrigger
            render={
              <Button
                className={kind === "syncing" ? "flex shrink-0" : "flex min-w-0"}
                data-zerops-surface="sidebar-hq-outage"
                onClick={onAgain}
                variant="bare"
              />
            }
          >
            <span className={cn("inline-flex items-center gap-1.5", fit)}>{words}</span>
          </TooltipTrigger>
        )}
        <TooltipPopup variant="rich" side="bottom">
          {onAgain === undefined ? line : `${line} Press to try again.`}
        </TooltipPopup>
      </Tooltip>
    </span>
  );
}

/**
 * Rows the menu does not know yet, each in a Mate's row geometry: as many as the last visit drew
 * (`readMenuRowsMemory`), no more than a screen holds, so the rows that replace them take their
 * places; one where nothing is remembered. They do not move: a stand-in that sweeps would run for
 * as long as HQ is slow. The boot frame (index.html) paints the same rows in the same place.
 */
function MenuSkeleton({ className }: { readonly className?: string | undefined }) {
  const orgId = useZeropsSessionOptional()?.activeOrganization?.id;
  const [rows] = useState(() => loadingMenuRows(orgId));
  return (
    <div
      aria-hidden="true"
      className={className}
      data-zerops-surface="sidebar-environments-skeleton"
    >
      {Array.from({ length: rows }, (_, at) => (
        <div key={at}>
          <span className="bg-sidebar-row-hover" />
          <span className="bg-sidebar-row-hover" />
          <span className="bg-sidebar-row-hover" />
        </div>
      ))}
    </div>
  );
}

/** A Mate's row and the gap under it, and what stands above and below the list (sidebarGeometry.css). */
/** How long Option is held alone before the Mate rows' times give way to their numbers. */
const OPTION_NUMBERS_MS = 300;

/** The projects' own list among the ones `inPlace` holds, beside each project's Mates by its group id. */
const PROJECTS_LIST = "projects";

const MENU_ROW_PITCH_PX = 72;
const MENU_CHROME_PX = 151;

/**
 * As many loading rows as the menu drew last in the organization, no more than a screen holds;
 * none where nothing is remembered: an organization seen for the first time (a new account's
 * first sign-in) may have no Mate, and a row stood in for none is taken back.
 */
function loadingMenuRows(orgId: string | undefined): number {
  const remembered = (orgId === undefined ? null : readMenuRowsMemory(orgId)) ?? 0;
  if (typeof window === "undefined") return remembered;
  return Math.min(
    remembered,
    Math.max(1, Math.ceil((window.innerHeight - MENU_CHROME_PX) / MENU_ROW_PITCH_PX)),
  );
}

/** The rows drawn last, by organization, so a render that draws the same writes nothing. */
const menuRowsRemembered = new Map<string, number>();

function rememberMenuRows(orgId: string, count: number): void {
  if (menuRowsRemembered.get(orgId) === count) return;
  menuRowsRemembered.set(orgId, count);
  writeMenuRowsMemory(orgId, count);
}

/** A stop's deployment demand, held for as long as its project's row is drawn. */
function StopDemand({ projectId }: { readonly projectId: string }) {
  const inventory = useInventoryRead();
  useStopDeploymentDemand(
    inventory === null ? null : findInventoryProjectRef(inventory, projectId),
  );
  return null;
}

/** Who leads a group, as its row reads them: whose time, whose line. */
interface GroupLeadInput<T extends RosterCandidate> {
  readonly candidate: T;
  readonly activity: ZeropsAgentActivity | undefined;
  readonly up: boolean;
  readonly coming: MateComing | undefined;
  readonly conversationsRead: boolean;
  readonly owner: ZeropsMateOwner | undefined;
  readonly reviewWaits: boolean;
  readonly change: MateLineStanding | undefined;
  readonly landed?: FlowPullRequest | undefined;
  readonly changePerson: string | undefined;
  readonly tint: MateTintId;
  /** It asks the viewer something they can answer: the line says the ask. */
  readonly asks: boolean;
  /** Its crew, where it has one: what the crew needs of the viewer leads where it asks nothing. */
  readonly crew?: CrewRowFacts | undefined;
}

/** A group's own first-line words and second line: its name, its lead's time, its lead's words. */
function GroupRowWords<T extends RosterCandidate>({
  name,
  mates,
  lead,
  mark,
  render,
  asksMore,
  timestampFormat,
  waitingLine,
}: {
  /** Its Mates' faces together, on the row's mark. */
  readonly mark: ReactNode;
  /** The row's button, with its presses and keys. */
  readonly render: ReactElement;
  readonly name: string;
  /** How many Mates it holds: said after its name to whoever cannot see the faces. */
  readonly mates: number;
  readonly lead: GroupLeadInput<T>;
  /** Asks of the viewer behind the lead's: " · 1 more". */
  readonly asksMore: number;
  readonly timestampFormat: TimestampFormat;
  readonly waitingLine: string | undefined;
}) {
  const state = useMateRowState({
    candidate: lead.candidate,
    activity: lead.activity,
    up: lead.up,
    coming: lead.coming,
    conversationsRead: lead.conversationsRead,
    owner: lead.owner,
    timestampFormat,
    reviewWaits: lead.reviewWaits,
    change: lead.change,
    landed: lead.landed,
  });
  // What its crew needs of the viewer, where the lead itself asks them nothing.
  const crewNeed = state.asksViewer ? undefined : lead.crew?.need;
  // Whose words the line says, as a group chat's preview leads a message with its sender: an ask
  // of the viewer, its crew's need, the person's own words to it, or its own.
  const prefix = state.asksViewer
    ? `${state.name} asks: `
    : crewNeed !== undefined
      ? `${state.name}'s crew: `
      : state.second.kind === "ask"
        ? `${state.name} · `
        : `${state.name}: `;
  const asking = state.asksViewer || crewNeed !== undefined;
  return (
    <Row
      lead={mark}
      pressable="band"
      render={render}
      size="lg"
      title={
        <span data-zerops-surface="sidebar-project-name">
          {name}
          <span className="sr-only">{`, ${String(mates)} Mates`}</span>
        </span>
      }
      badges={<ProjectNameMarks />}
      meta={
        <span
          className="relative flex h-5.5 min-w-16 items-center justify-end transition-opacity group-any-hover/mate:opacity-0 group-has-[:focus-visible]/mate:opacity-0 group-has-[[data-popup-open]]/mate:opacity-0 in-data-tags:opacity-100! pointer-coarse:min-w-0"
          data-menu-time-box=""
        >
          <span className="flex items-center" data-menu-time="">
            <MateSlot
              at={state.time.at}
              slot={state.time.slot}
              unseen={state.view.unseen}
              timestampFormat={timestampFormat}
              tint={lead.tint}
            />
          </span>
        </span>
      }
      line={
        waitingLine ??
        (state.second.kind === "none" && crewNeed === undefined ? (
          // Its lead's conversations still being read: the line's place held, as a Mate's own row
          // holds it (`mateRowHeldLines`), so the rows under a project never move when it is read
          // (a row with no line is 63 px, with one 66).
          state.heldLines === 0 ? undefined : (
            <span aria-hidden="true" className="block text-body leading-5.5 h-5.5" />
          )
        ) : (
          <span
            className="text-body leading-5.5 flex min-w-0"
            data-zerops-surface="sidebar-project-line"
          >
            <span
              className={cn(
                "shrink-0 whitespace-pre text-sidebar-foreground",
                !asking && "font-medium",
              )}
              data-zerops-surface="sidebar-project-lead"
            >
              {prefix}
            </span>
            <span className="min-w-0 flex-1">
              {crewNeed === undefined ? (
                <MateSecondLine
                  askChanged={state.askChanged}
                  askLine={state.askLine}
                  draftOf={state.draftOf}
                  known={state.known}
                  second={state.second}
                  standingLine={
                    state.second.kind === "change"
                      ? mateLineWords(state.second.standing, lead.changePerson)
                      : undefined
                  }
                  view={state.view}
                />
              ) : (
                <span className="block text-body leading-5.5 truncate text-sidebar-foreground">
                  {crewNeed.words}
                </span>
              )}
            </span>
            {asksMore > 0 ? (
              <span className="shrink-0 whitespace-pre text-muted-foreground">{` · ${String(asksMore)} more`}</span>
            ) : null}
          </span>
        ))
      }
    />
  );
}

/** A group's lead read by its own key (`keyedReadings`): its words without the tree redrawing. */
function KeyedGroupRowWords<T extends RosterCandidate>(
  props: Parameters<typeof GroupRowWords<T>>[0],
) {
  const { lead } = props;
  const activity = useProjectMateActivity(lead.candidate.project.id);
  const person = useHqProjectPerson(lead.candidate.project.id);
  const viewer = useZeropsSessionOptional()?.user?.id;
  const linked = useMateLinkedInHq(lead.candidate.project.id);
  return (
    <GroupRowWords
      {...props}
      lead={{
        ...lead,
        activity,
        up: lead.up || linked,
        owner: zeropsMateOwnerOf(person?.owner, viewer),
      }}
    />
  );
}

/**
 * A project of several Mates (the owner, 2026-10-12: "when more it would be project and it would
 * expand instead of going to detail (or expanding and going to detail if only one of the mates is
 * yours)"): one row — its Mates' faces together, the project's name, its tags, and its lead's line
 * — whose press opens its Mates under it, and the viewer's one Mate with them where exactly one is
 * theirs; another press folds them, the conversation staying open. Folded around the open
 * conversation it wears the list's band. Its verbs — the globe, the project's ··· — take the
 * time's place under the pointer, as a Mate's do.
 */
function ProjectGroupRow<T extends RosterCandidate>({
  groupId,
  name,
  open,
  current,
  faces,
  more,
  mates,
  pendingNeedsAttention,
  lead,
  asksMore,
  keyedReadings,
  timestampFormat,
  waitingLine,
  review,
  sites,
  menu,
  keys,
  onPress,
  onToggle,
  onInto,
  onDragStart,
}: {
  readonly groupId: string;
  readonly name: string;
  readonly open: boolean;
  /** Folded around the open conversation: the list's band stands on it. */
  readonly current: boolean;
  readonly faces: ReadonlyArray<ClusterFace>;
  readonly more: number;
  /** How many Mates it holds, for its name in words. */
  readonly mates: number;
  readonly pendingNeedsAttention: boolean;
  /** Its lead, where one of its Mates is listed; none while all of them are still being made. */
  readonly lead: GroupLeadInput<T> | undefined;
  readonly asksMore: number;
  readonly keyedReadings: boolean;
  readonly timestampFormat: TimestampFormat;
  readonly waitingLine: string | undefined;
  readonly review: ProjectReviewData | undefined;
  readonly sites: ProjectSitesInput | undefined;
  readonly menu: ReadonlyArray<HeadingMenuEntry>;
  readonly keys: MateRowKeys;
  /** A press: opens it — and the viewer's one Mate in it — or folds it (`groupRowPress`). */
  readonly onPress: () => void;
  /** → and ←: open or fold it alone; a key walking the list never opens a conversation. */
  readonly onToggle: () => void;
  /** → on its open row: its first Mate takes the focus. */
  readonly onInto: () => void;
  readonly onDragStart?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAt, setMenuAt] = useState<MenuPoint | undefined>(undefined);
  const rowBox = useRef<HTMLDivElement>(null);
  const tagsBox = useRef<HTMLSpanElement>(null);
  const hasTags = sites !== undefined;
  useTagsRoom(rowBox, tagsBox, hasTags);
  const drag = useRowDrag(onDragStart);
  const longPress = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean }>({
    timer: null,
    fired: false,
  });
  const cancelLongPress = () => {
    if (longPress.current.timer !== null) clearTimeout(longPress.current.timer);
    longPress.current.timer = null;
  };
  const openMenu = (at?: MenuPoint) => {
    setMenuAt(at);
    setMenuOpen(true);
  };
  const body = (tags: ReactNode, globe: ReactNode) => (
    <MateUnit active={current} projectId={`group:${groupId}`}>
      <div
        className={ROW_BOX}
        data-menu-row-box=""
        data-zerops-project-row={groupId}
        data-zerops-surface="sidebar-project-row"
        onContextMenu={(event) => {
          event.preventDefault();
          if (longPress.current.fired) return;
          openMenu({ x: event.clientX, y: event.clientY });
        }}
        onPointerCancel={cancelLongPress}
        onPointerDown={(event) => {
          drag.handlers.onPointerDown?.(event);
          if (event.pointerType !== "touch") return;
          longPress.current.fired = false;
          cancelLongPress();
          longPress.current.timer = setTimeout(() => {
            longPress.current.fired = true;
            openMenu();
          }, 480);
        }}
        onPointerLeave={cancelLongPress}
        onPointerMove={(event) => {
          drag.handlers.onPointerMove?.(event);
          if (event.pointerType === "touch" && event.movementY !== 0) cancelLongPress();
        }}
        onPointerUp={() => {
          drag.handlers.onPointerUp?.();
          cancelLongPress();
        }}
        ref={rowBox}
      >
        {(() => {
          const button = {
            "aria-current": current ? ("true" as const) : undefined,
            "aria-expanded": open,
            "data-zerops-row": "",
            "data-zerops-surface": "sidebar-project",
            onClick: () => {
              if (drag.swallowClick()) return;
              if (longPress.current.fired) {
                longPress.current.fired = false;
                return;
              }
              onPress();
            },
            onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
              const step = projectRowKey({
                key: event.key,
                modified: event.metaKey || event.ctrlKey || event.altKey,
                kind: "group",
                open,
              });
              if (step === "next" || step === "previous") {
                event.preventDefault();
                keys.move(event.currentTarget, step === "next" ? 1 : -1);
                return;
              }
              if (step === "open" || step === "fold") {
                event.preventDefault();
                onToggle();
                return;
              }
              if (step === "into") {
                event.preventDefault();
                onInto();
                return;
              }
              if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                event.preventDefault();
                openMenu();
              }
            },
            type: "button" as const,
          };
          const cluster = <ProjectCluster faces={faces} more={more} />;
          return lead === undefined ? (
            <Row
              line={
                waitingLine ??
                `${String(mates)} Mates${pendingNeedsAttention ? " · setup needs attention" : " coming up"}`
              }
              lead={cluster}
              meta={<span className="min-w-16" />}
              pressable="band"
              render={<button {...button} />}
              size="lg"
              badges={<ProjectNameMarks />}
              title={<span data-zerops-surface="sidebar-project-name">{name}</span>}
            />
          ) : keyedReadings ? (
            <KeyedGroupRowWords
              asksMore={asksMore}
              key={lead.candidate.project.id}
              lead={lead}
              mark={cluster}
              mates={mates}
              name={name}
              render={<button {...button} />}
              timestampFormat={timestampFormat}
              waitingLine={waitingLine}
            />
          ) : (
            <GroupRowWords
              asksMore={asksMore}
              key={lead.candidate.project.id}
              lead={lead}
              mark={cluster}
              mates={mates}
              name={name}
              render={<button {...button} />}
              timestampFormat={timestampFormat}
              waitingLine={waitingLine}
            />
          );
        })()}
        {hasTags ? (
          <span className={ROW_TAGS} data-row-control="" ref={tagsBox}>
            {tags}
          </span>
        ) : null}
        <span
          className={ROW_VERBS}
          data-row-control=""
          data-row-verbs=""
          data-zerops-surface="sidebar-project-actions"
        >
          {globe}
          <ProjectMenu
            at={menuAt}
            entries={menu}
            name={name}
            onOpenChange={(next) => {
              setMenuOpen(next);
              if (!next) setMenuAt(undefined);
            }}
            open={menuOpen}
          />
        </span>
      </div>
    </MateUnit>
  );
  return withProjectParts(review, sites, body);
}

/**
 * A project with no Mate in it, with a stage, production or hidden environment: the project's mark
 * where a face would be, its name, and its standing; a press opens the project. Its tags and
 * verbs are any project's, with Start a Mate and its Delete (app-lifecycle.md).
 */
function ProjectBareRow({
  groupId,
  name,
  line,
  review,
  sites,
  menu,
  keys,
  onOpen,
  onDragStart,
}: {
  readonly groupId: string;
  readonly name: string;
  readonly line: string | undefined;
  readonly review: ProjectReviewData | undefined;
  readonly sites: ProjectSitesInput | undefined;
  readonly menu: ReadonlyArray<HeadingMenuEntry>;
  readonly keys: MateRowKeys;
  readonly onOpen: () => void;
  readonly onDragStart?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAt, setMenuAt] = useState<MenuPoint | undefined>(undefined);
  const rowBox = useRef<HTMLDivElement>(null);
  const tagsBox = useRef<HTMLSpanElement>(null);
  const hasTags = sites !== undefined;
  useTagsRoom(rowBox, tagsBox, hasTags);
  const drag = useRowDrag(onDragStart);
  const body = (tags: ReactNode, globe: ReactNode) => (
    <MateUnit active={false} projectId={`group:${groupId}`}>
      <div
        className={ROW_BOX}
        data-menu-row-box=""
        data-zerops-project-row={groupId}
        data-zerops-surface="sidebar-project-row"
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuAt({ x: event.clientX, y: event.clientY });
          setMenuOpen(true);
        }}
        onPointerDown={drag.handlers.onPointerDown}
        onPointerMove={drag.handlers.onPointerMove}
        onPointerUp={drag.handlers.onPointerUp}
        ref={rowBox}
      >
        <Row
          lead={
            <LogoTile ground="menu">
              <BoxIcon />
            </LogoTile>
          }
          line={line}
          meta={<span className="min-w-16" />}
          pressable="band"
          render={
            <button
              data-zerops-row=""
              data-zerops-surface="sidebar-project"
              onClick={() => {
                if (drag.swallowClick()) return;
                onOpen();
              }}
              onKeyDown={(event) => {
                const step = projectRowKey({
                  key: event.key,
                  modified: event.metaKey || event.ctrlKey || event.altKey,
                  kind: "bare",
                  open: false,
                });
                if (step === "next" || step === "previous") {
                  event.preventDefault();
                  keys.move(event.currentTarget, step === "next" ? 1 : -1);
                }
              }}
              type="button"
            />
          }
          size="lg"
          badges={<ProjectNameMarks />}
          title={<span data-zerops-surface="sidebar-project-name">{name}</span>}
        />
        {hasTags ? (
          <span className={ROW_TAGS} data-row-control="" ref={tagsBox}>
            {tags}
          </span>
        ) : null}
        <span
          className={ROW_VERBS}
          data-row-control=""
          data-row-verbs=""
          data-zerops-surface="sidebar-project-actions"
        >
          {globe}
          <ProjectMenu
            at={menuAt}
            entries={menu}
            name={name}
            onOpenChange={(next) => {
              setMenuOpen(next);
              if (!next) setMenuAt(undefined);
            }}
            open={menuOpen}
          />
        </span>
      </div>
    </MateUnit>
  );
  return withProjectParts(review, sites, body);
}

/** One place in a project's run of Mates: a Mate, one being created, or the quiet ones' fold. */
type MateSlot<T> =
  | { readonly kind: "mate"; readonly item: T }
  | { readonly kind: "coming"; readonly member: ZeropsGroupPendingMember };

/** The list's keys a row hands back to the tree: j and k move between the Mates. */
interface MateRowKeys {
  readonly move: (from: HTMLElement, direction: 1 | -1) => void;
}

/** A key typed into a field is the field's, whatever the list would make of it. */
function typedIntoField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

import { mateHasNoContainer } from "@t3tools/client-runtime/zerops/candidates";
import { NO_CONTAINER_LINE, NOT_IN_HQ_LINE } from "./ZeropsProjectRow.logic";
import {
  mateArrivalOf,
  mateState,
  mateStopStanding,
} from "@t3tools/client-runtime/zerops/mateState";
import { sidebarMenuShown } from "./SidebarStage";

/** Memoised (`mateRowPropsEqual`): only the rows whose own props changed redraw with the tree. */
function MateRowRead<T extends RosterCandidate>(
  props: Parameters<typeof MateRowView<T>>[0] & { readonly keyedReadings?: boolean },
) {
  return props.keyedReadings ? <KeyedMateRow {...props} /> : <MateRowView {...props} />;
}
const MateRow = memo(MateRowRead, mateRowPropsEqual) as typeof MateRowRead;
function KeyedMateRow<T extends RosterCandidate>(props: Parameters<typeof MateRowView<T>>[0]) {
  const activity = useProjectMateActivity(props.candidate.project.id);
  const person = useHqProjectPerson(props.candidate.project.id);
  const viewer = useZeropsSessionOptional()?.user?.id;
  const linked = useMateLinkedInHq(props.candidate.project.id);
  return (
    <MateRowView
      {...props}
      activity={activity}
      up={props.up || linked}
      owner={zeropsMateOwnerOf(person?.owner, viewer)}
    />
  );
}

/**
 * A Mate drawn outside the list — the person's Chief, the menu's top row (`SidebarChiefRow`) — read
 * as its row in the list would read it (`useMateRowState`), and its one line drawn the same way.
 */
export function MenuMateLine<T extends RosterCandidate>({
  candidate,
  coming,
  conversationsRead,
  timestampFormat,
  children,
}: {
  readonly candidate: T;
  readonly coming: MateComing | undefined;
  readonly conversationsRead: boolean;
  readonly timestampFormat: TimestampFormat;
  /** Draws what its reading says: the face's state, and its line where the caller keeps it. */
  readonly children: (read: {
    readonly face: MateMarkState;
    /** A result not seen (`MateRowView.unseen`). */
    readonly unseen: boolean;
    readonly state: MateRowState;
    readonly second: MateRowSecond;
    readonly line: ReactNode;
  }) => ReactNode;
}) {
  const activity = useProjectMateActivity(candidate.project.id);
  const person = useHqProjectPerson(candidate.project.id);
  const viewer = useZeropsSessionOptional()?.user?.id;
  const linked = useMateLinkedInHq(candidate.project.id);
  const hqMates = useMatesLinkedInHq();
  const { view, second, askLine, draftOf, askChanged, known } = useMateRowState({
    candidate,
    activity,
    up: mateAwake(candidate, hqMates) || linked,
    coming,
    conversationsRead,
    owner: zeropsMateOwnerOf(person?.owner, viewer),
    timestampFormat,
    reviewWaits: false,
  });
  return children({
    face: view.face,
    unseen: view.unseen,
    state: view.state,
    second,
    line: (
      <MateSecondLine
        askChanged={askChanged}
        askLine={askLine}
        draftOf={draftOf}
        known={known}
        second={second}
        view={view}
      />
    ),
  });
}

/**
 * What a Mate's row reads of its Mate — its face, its line, its slot, whose it is — from the one
 * reading of it (`mateRowReading`): its own row reads it, and so does its group's row while it
 * leads the group, so the two never say two different things of one Mate.
 */
function useMateRowState<T extends RosterCandidate>({
  candidate,
  activity,
  up,
  coming,
  conversationsRead,
  owner,
  timestampFormat,
  reviewWaits,
  inReview,
  change,
  landed,
}: {
  readonly candidate: T;
  readonly activity: ZeropsAgentActivity | undefined;
  readonly up: boolean;
  readonly coming: MateComing | undefined;
  readonly conversationsRead: boolean;
  readonly owner: ZeropsMateOwner | undefined;
  readonly timestampFormat: TimestampFormat;
  readonly reviewWaits: boolean;
  /** How many of its changes wait for review (`mateReviewCount`). */
  readonly inReview?: number | undefined;
  readonly change?: MateLineStanding | undefined;
  readonly landed?: FlowPullRequest | undefined;
}) {
  const tags = readZeropsMembership(candidate.project);
  const name = projectNameInApp(candidate.project);
  // Its state (`mateState`): on its way off Zerops, as HQ's navigation shows its deletion to every
  // device (`mateDeletionOf`), it says so in its last line, offers no menu and does not open, until
  // HQ releases it; a failed one says so there; outside HQ it says so. The row reads only its
  // state: its verbs are its menu's.
  const viewer = useZeropsSessionOptional()?.user?.id;
  const deletion = mateDeletionOfProject(candidate.project);
  const overviewInHq = useMateOverviewInHq(candidate.project.id);
  const placedKnown = useAtomValue(hqPlacementKnownAtom);
  const { deleting, outsideHq } = mateState({
    candidate,
    level: undefined,
    arrival: mateArrivalOf(coming),
    deletionGoing: mateGoing(deletion),
    placementKnown: placedKnown,
    viewer: null,
  });
  // What the row says in its state (`mateRowView`, M7): the face, the right of
  // the name, what was asked and the third line — the face and the words from
  // the one reading of it (`mateRowReading`): what it is on, or was last on,
  // read through its socket, or until the socket opens what this browser
  // remembers the row saying. A Mate still coming up says only that
  // (`mateLifeRowView`), and one on its way off Zerops only that.
  const hqPeople = useHqProjectPerson(candidate.project.id);
  const nowMs = useNowMs();
  const offlineSince = useMateOfflineSince(candidate.project.id, candidate.key);
  const awayNowMs = useMateAwayNow(offlineSince);
  // Waking while it comes up and arrives (`mateFaceFor`).
  const life = mateRowLife(candidate.project, coming);
  const pose = matePoseOf(candidate, nowMs, life);
  // A Stop pressed in this tab reads as stopping at once, before the Mate's row says so.
  const stopPress = useStopPress(activity?.threadKey);
  // Its face's watch (`mateFace`, below), and its update restarting it, which its line says.
  const restartSaid = useMateRestartSaid(candidate.key);
  const watch = useMateFaceWatch({
    environmentId: candidate.environmentId ?? null,
    projectId: candidate.project.id,
    arriving: mateArrivingUntil(candidate) !== undefined,
    connected: candidate.group === "connected",
  });
  const read = mateRowReading({
    name,
    connected: up,
    offlineSince,
    nowMs: awayNowMs,
    timestampFormat,
    activity: withStopPress(activity, stopPress),
    reviewWaits,
    mine: hqPeople?.waitsOnViewer === true,
    pose,
    updating: watch.updating,
    free: mateAutomation(candidate.project.hq?.mate)?.task === null,
  });
  const view = mateLifeRowView(read, life, coming);
  const retainedReply =
    view.reply?.kind === "words" && view.reply.lastKnown === true ? view.reply : undefined;
  // Whose seat it is, and whether anybody has signed its agent in — read off
  // its own records, so from the first paint (`mateOwnerView`).
  const admissionOrgId = useAccountOrgId();
  const admission = useProjection(
    mateAdmissionSummary,
    admissionOrgId === null
      ? null
      : {
          orgId: admissionOrgId,
          projectId: candidate.project.id,
          viewerSubject: viewer,
          mateName: name,
        },
    NO_ADMISSION,
  );
  const records = mateOwnerRecords(candidate.project, hqPeople?.owned);
  const signers = hqPeople?.everSignedIn;
  const seated = mateOwnerView({
    owner,
    records,
    admission,
    asked: view.ask !== undefined,
    hqSigners:
      signers === undefined ? undefined : Object.keys(signers).length > 0 ? "some" : "none",
    overview: overviewInHq,
    ownerUserId: hqPeople?.owner?.userId,
    standUpBy: tags.standUp?.by,
    madeBy: tags.madeBy,
    viewer,
    // It waits on the viewer once its page can show the sign-in: its link made.
    linked: candidate.group === "connected",
  });
  // A Mate with no container the listing has read — none in its project, or its services not
  // read yet — has nothing to sign in, and says nothing of it: no sign-in line, no empty seat.
  const containerless = candidate.service === undefined;
  // The sign-in line stands where nothing else is said of a Mate that is up: to the person who
  // added it, that it waits on them — with the amber dot of what needs them.
  const signIn =
    outsideHq || deleting || view.coming !== undefined || containerless
      ? undefined
      : seated.signInLine;
  // "Nothing asked yet" waits until the sign-in line is an answer: its HQ facts and viewer read,
  // and the services that decide its container (the projection's `presence`).
  const answered = conversationsRead && seated.settled && candidate.presence !== "unknown";
  const status = deleting || view.coming !== undefined ? null : mateStatus(activity, admission);
  const dot =
    (status?.severity === "attention" &&
    (status.kind === "limit" ||
      (status.kind === "sign-in" ? seated.waitsOnViewer : hqPeople?.waitsOnViewer === true))
      ? "attention"
      : view.dot) ?? (signIn !== undefined && seated.waitsOnViewer ? "attention" : undefined);
  // What its face's corner wears (`ownerBadge`), and whether its face is paler: not the viewer's.
  const badge =
    outsideHq || (containerless && seated.seat.kind === "nobody")
      ? null
      : ownerBadge(seated.seat, owner?.isViewer === true);
  const notYours = mateNotYours({
    seat: seated.seat,
    isViewer: owner?.isViewer === true,
    mine: hqPeople?.mine,
  });
  // Its face — the one its chat's top bar wears (`mateFace`): the state its reading wears, the
  // events it greets, its restart.
  const face = mateFace({
    connected: up,
    activity,
    reviewWaits,
    mine: hqPeople?.waitsOnViewer === true,
    pose,
    restarting: watch.restarting,
    watched: watch.watched,
    free: mateAutomation(candidate.project.hq?.mate)?.task === null,
  });
  const { known } = face;
  // What the person is about to send it, waiting in its composer: the row's second line says it,
  // read from this browser whether or not its socket is open (`mateRowDraft`).
  const draftOf = useMemo<MateDraftOf>(
    () => ({
      environmentId: candidate.environmentId,
      threadId: activity?.threadId,
      threadKey: activity?.threadKey,
    }),
    [activity?.threadId, activity?.threadKey, candidate.environmentId],
  );
  // The row is drawn again when a draft starts or ends. Its words, a key at a time, are its draft
  // line's own to read (`MateDraftWords`): typing into the open Mate draws that line and no row.
  const drafting = useComposerDraftStore(
    (state) => mateRowDraftQuote(state, draftOf) !== undefined,
  );
  // What this browser just sent it, until its conversation says it (`mateRowSentAsk`).
  const sentAsk = usePendingSentAsk(candidate.environmentId);
  // The person's line (`mateRowAskLine`): what they asked, or are about to, or that nothing was.
  const askLine = mateRowAskLine({
    view,
    signIn:
      signIn === undefined ? undefined : { text: signIn, waitsOnViewer: seated.waitsOnViewer },
    draft: undefined,
    drafting,
    sent:
      sentAsk !== undefined && (activity === undefined || activity.threadId === sentAsk.threadId)
        ? sentAsk.text
        : undefined,
    deleting,
    read: answered,
    asker: mateAsker(owner),
  });
  const asks = activity !== undefined && asksPerson(activity.kind);
  // A colleague's Mate waiting on its person says whom it waits on, never their question. A Mate
  // nobody owns yet waits on nobody in particular: its question stands.
  const waitsOn = mateWaitsOnOwner({
    waitsOnViewer: hqPeople?.waitsOnViewer,
    owner,
    kind: activity?.kind,
  });
  // What is read of the organization's key: an automated Mate at rest may wait for it.
  const automatedKey = useAutomatedKey();
  const automated = mateAutomation(candidate.project.hq?.mate, automatedKey, inReview);
  // The one line under the name (round 5, `mateRowSecond`).
  const second = mateRowSecond({
    view,
    askLine,
    deletion,
    move: { standing: projectMoveOf(candidate.project), name: candidate.project.name },
    restart: mateRestartOf(candidate.project),
    projectChange: mateProjectChangeOf(candidate.project.hq?.operation),
    handOver: mateHandOverOf(candidate.project),
    restarting: restartSaid,
    stop: mateStopStanding(candidate),
    outsideHq,
    noContainer: mateHasNoContainer(candidate),
    mine: hqPeople?.waitsOnViewer,
    waitsOn,
    startQuestion: activity?.asksFor === "start",
    asks,
    change: watch.updating || status?.kind === "limit" ? undefined : change,
    landed,
    activityAt: activity?.at,
    automated,
  });
  // Its time slot: a free automated Mate's, when its last task ended (`mateRowTime`).
  const time = mateRowTime({ view, at: activity?.at, automated });
  const heldLines = mateRowHeldLines({ second, read: answered });
  // A new ask rises into the row's second line as the person sets it; the
  // ask this browser remembered gives way to the one read without a rise.
  const askChanged = useChangedSinceShown(view.ask, known);
  return {
    name,
    deletion,
    deleting,
    outsideHq,
    view,
    retainedReply,
    status,
    dot,
    badge,
    notYours,
    face,
    known,
    askLine,
    draftOf,
    second,
    time,
    heldLines,
    askChanged,
    /**
     * It asks the viewer something they can answer, as HQ says it waits on them: never a colleague's
     * Mate waiting on its person, nor one HQ has not said of yet.
     */
    asksViewer: asks && hqPeople?.waitsOnViewer === true,
  };
}

/** A Mate named as its project: "Project · Mate" would say one name twice, so it says it once. */
function sameName(project: string, mate: string): boolean {
  return project.trim().toLocaleLowerCase() === mate.trim().toLocaleLowerCase();
}

function MateRowView<T extends RosterCandidate>({
  candidate,
  tint,
  shape,
  active,
  activity,
  up,
  coming,
  conversationsRead = false,
  onSelect,
  owner,
  timestampFormat,
  actions: offered,
  crew,
  onOpenCrew,
  apps = NO_APPS,
  keys,
  number,
  numbers = false,
  reviewWaits = false,
  inReview,
  change,
  landed,
  changePerson,
  waitingLine,
  project,
  kid = false,
  review,
  sites,
  projectMenu: groupMenu,
  crewFacts,
  onOut,
  onDragStart,
}: {
  readonly candidate: T;
  readonly tint: MateTintId;
  /** The shape its person picked, else its tint's own (`mateShapeOf`). */
  readonly shape: MateShapeId;
  readonly active: boolean;
  readonly activity: ZeropsAgentActivity | undefined;
  /** It is up, its face awake (`mateAwake`): its container runs, or its link to HQ is open. */
  readonly up: boolean;
  /** Still coming up, or never came (`mateComing`): its one line says so. */
  readonly coming?: MateComing | undefined;
  /** Its conversations are read: none there says nothing was asked (`mateRowAskLine`). */
  readonly conversationsRead?: boolean;
  readonly onSelect: (candidate: T) => void;
  readonly owner: ZeropsMateOwner | undefined;
  readonly timestampFormat: TimestampFormat;
  /** Its menu's verbs; absent, the row carries no menu (a harness, a test). */
  readonly actions?: MateRowActions | undefined;
  /** Its crew as a fixture draws it (a harness); absent, its feed once connected. */
  readonly crew?: SidebarCrewRead | undefined;
  /** Opens it on its Crew tab; absent, its menu offers no crew. */
  readonly onOpenCrew?: ((candidate: T, setUp: boolean) => void) | undefined;
  /** Its apps — each pair's stage route, by its service's name — where it has them. */
  readonly apps?: ReadonlyArray<GroupFlowPreview> | undefined;
  /** j and k, handed back to the tree. */
  readonly keys?: MateRowKeys | undefined;
  /** Its place among the drawn Mates, 1–9, for ⌥ and its number. */
  readonly number?: number | undefined;
  /** Option is held: the time slot shows the number instead. */
  readonly numbers?: boolean;
  /** Its own change waits on the person's review according to HQ: it wears needs-you. */
  readonly reviewWaits?: boolean;
  /** How many of its changes wait so (`mateReviewCount`): its line says how many, past one. */
  readonly inReview?: number | undefined;
  readonly change?: MateLineStanding | undefined;
  readonly landed?: FlowPullRequest | undefined;
  readonly changePerson?: string | undefined;
  readonly waitingLine?: string | undefined;
  /**
   * The project it is the one Mate of: its row is the project's, "Project · Mate" (the owner,
   * 2026-10-12: "one mate = project would look like a mate named with project and name").
   */
  readonly project?: string | undefined;
  /** It stands under its project's row, the group open: indented, its face smaller. */
  readonly kid?: boolean;
  /** Its project's changes and release (`ProjectReviewTags`), where it is the project's row. */
  readonly review?: ProjectReviewData | undefined;
  /** Its project's places (`ProjectSites`: the globe, the places' tag), where it is the project's row. */
  readonly sites?: ProjectSitesInput | undefined;
  /** Its project's own items, read as its ··· draws, first in it, a line apart from its own. */
  readonly projectMenu?: (() => ReadonlyArray<HeadingMenuEntry>) | undefined;
  /**
   * Its crew (`useCrewRows`): mini Mates after its name, what it needs of the viewer on its line,
   * its state in its row's name. The same object while nothing of it changed.
   */
  readonly crewFacts?: CrewRowFacts | undefined;
  /** ← on a Mate under its project's row: back to that row. */
  readonly onOut?: (() => void) | undefined;
  /** In the *Custom* order its project's row is pulled to move the project. */
  readonly onDragStart?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined;
}) {
  const {
    name,
    deletion,
    deleting,
    outsideHq,
    view,
    retainedReply,
    status,
    dot: conversationDot,
    badge,
    notYours,
    face,
    known,
    askLine,
    draftOf,
    second,
    time,
    heldLines,
    askChanged,
    asksViewer,
  } = useMateRowState({
    candidate,
    activity,
    up,
    coming,
    conversationsRead,
    owner,
    timestampFormat,
    reviewWaits,
    inReview,
    change,
    landed,
  });
  const projectMenu = offered?.setupOnly === true ? undefined : groupMenu;
  // One waiting for its maker's Continue offers that, to its maker (`actionsFor`).
  const actions: MateRowActions | undefined = mateRowMenu({
    deleting: deletion.kind === "deleting",
    actions: offered,
  });
  const warmIntent = useWarmIntent(activity?.threadKey);
  // Its menu's door to its crew (`mateCrewItem`): crew mode off, on with no crew yet, or a crew
  // applied, as HQ holds it of any Mate — or a fixture's.
  const liveCrewStatus = useMateCrew(
    onOpenCrew !== undefined && crew === undefined ? candidate.project.id : null,
  ).status;
  const crewStatus = crew === undefined ? liveCrewStatus : crew.status;
  // Setting a crew up is the viewer's only on a login they may run (D6): read where it is offered.
  const setUpAccess = useCrewAccess(
    onOpenCrew !== undefined &&
      crew === undefined &&
      crewStatus === "none" &&
      owner?.isViewer === true &&
      candidate.group === "connected"
      ? (candidate.environmentId ?? null)
      : null,
    null,
  );
  const crewItem =
    onOpenCrew === undefined
      ? null
      : mateCrewItem({ status: crewStatus, owner, mayChange: setUpAccess.crew === null });
  const unread = activity?.unread === true;
  const standingLine =
    second.kind === "change" ? mateLineWords(second.standing, changePerson) : undefined;
  const dotStanding = second.dotStanding;
  const standingDot = dotStanding === undefined ? undefined : mateDot(dotStanding, unread);
  const dot = dotStanding === undefined ? conversationDot : standingDot;
  const dotLabel =
    dot === undefined ? undefined : status?.kind === "limit" ? "Provider limit" : mateDotLabel(dot);
  // Stopping from the row is two presses (`stopArmStep`): the ■ or x arms it, a second press
  // within 3 s stops; leaving, Esc, blur, the time or the run ending by itself let it go.
  const [stopArm, setStopArm] = useState<StopArm>(null);
  if (stopArm !== null && actions?.stop === undefined) {
    setStopArm(stopArmStep(stopArm, { kind: "run-ended" }).state);
  }
  const armed = stopArm !== null;
  const stepStop = (event: StopArmEvent) => {
    const next = stopArmStep(stopArm, event);
    setStopArm(next.state);
    if (next.stop) actions?.stop?.();
  };
  useEffect(() => {
    if (stopArm === null) return;
    const timer = setTimeout(
      () => {
        setStopArm((current) => stopArmStep(current, { kind: "tick", at: Date.now() }).state);
      },
      STOP_ARM_MS - (Date.now() - stopArm.armedAt),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [stopArm]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAt, setMenuAt] = useState<MenuPoint | undefined>(undefined);
  const [renaming, setRenaming] = useState(false);
  const rowButton = useRef<HTMLButtonElement>(null);
  const rowBox = useRef<HTMLDivElement>(null);
  const tagsBox = useRef<HTMLSpanElement>(null);
  useTagsRoom(rowBox, tagsBox, review !== undefined || sites !== undefined);
  const drag = useRowDrag(onDragStart);
  const crewNeed = crewFacts?.need;
  const crewWords = crewFacts?.words;
  const openMenu = (at?: MenuPoint) => {
    setMenuAt(at);
    setMenuOpen(true);
  };
  // A finger held on the row opens its menu, as a right-click does: a phone
  // has neither that nor a hover to show the menu's trigger. The click that
  // ends the hold is the menu's, not an open.
  const longPress = useRef<{ timer: ReturnType<typeof setTimeout> | null; fired: boolean }>({
    timer: null,
    fired: false,
  });
  const cancelLongPress = () => {
    if (longPress.current.timer !== null) clearTimeout(longPress.current.timer);
    longPress.current.timer = null;
  };
  // Its crew's ask, or its work ready to land, stands on its line where the Mate's own line says
  // nothing more urgent — words or a step of its own, the person's ask, or nothing — and never a
  // line more: the held room the Mate's words keep gives way to it.
  const crewLine =
    crewNeed !== undefined && !asksViewer && crewMayTakeLine(second, view)
      ? crewNeed.words
      : undefined;
  // The project's verbs ride the Mate's own menu, or a menu of their own where the Mate offers none.
  const menuShown = actions !== undefined || projectMenu !== undefined;

  const body = (tags: ReactNode, globe: ReactNode) => (
    // The row is the container, not the button: the menu's trigger sits in
    // the row beside the button, never inside it. Both are lit as the row's
    // unit (`MateUnit`), wherever on it the pointer is.
    <div
      className={ROW_BOX}
      data-menu-row-box=""
      data-zerops-mate-row={candidate.project.id}
      data-zerops-surface="sidebar-mate-row"
      onContextMenu={
        !menuShown
          ? undefined
          : (event) => {
              event.preventDefault();
              if (longPress.current.fired) return;
              openMenu({ x: event.clientX, y: event.clientY });
            }
      }
      onPointerCancel={cancelLongPress}
      onPointerDown={(event) => {
        drag.handlers.onPointerDown?.(event);
        if (!menuShown || event.pointerType !== "touch") return;
        longPress.current.fired = false;
        cancelLongPress();
        longPress.current.timer = setTimeout(() => {
          longPress.current.fired = true;
          openMenu();
        }, 480);
      }}
      onBlur={(event) => {
        if (armed && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
          stepStop({ kind: "blur" });
        }
      }}
      onKeyDown={(event) => {
        // Esc lets an armed stop go wherever in the row the focus stands: its main button or
        // the Stop? itself.
        if (armed && event.key === "Escape") {
          event.preventDefault();
          stepStop({ kind: "escape" });
        }
      }}
      onPointerLeave={(event) => {
        cancelLongPress();
        // Only a mouse leaves: a tap fires pointerleave before its click, and a second tap on
        // Stop? must still stop.
        if (armed && event.pointerType === "mouse") stepStop({ kind: "leave" });
      }}
      onPointerMove={(event) => {
        drag.handlers.onPointerMove?.(event);
        if (event.pointerType === "touch" && event.movementY !== 0) cancelLongPress();
      }}
      onPointerUp={() => {
        drag.handlers.onPointerUp?.();
        cancelLongPress();
      }}
      ref={rowBox}
    >
      <Row
        // The kit's row at the menu's size: the face, then the words. The face stands at the top,
        // on the name's line, whatever number of lines follow it. It paints nothing of its own:
        // its unit is lit, under the pointer or by the list's one band, which slides to it
        // (`SidebarSelectedBand`).
        pressable="band"
        size="lg"
        render={<button ref={rowButton} type="button" />}
        aria-current={active ? "true" : undefined}
        aria-label={
          dotLabel === undefined && standingLine === undefined && waitingLine === undefined
            ? undefined
            : [
                project === undefined || sameName(project, name) ? name : `${project} · ${name}`,
                standingLine,
                dotStanding === undefined || dot === "unread" ? dotLabel : undefined,
                waitingLine,
                crewWords,
              ]
                .filter((words) => words !== undefined)
                .join(", ")
        }
        aria-disabled={deleting || outsideHq || undefined}
        data-zerops-row=""
        data-zerops-surface="sidebar-mate"
        // Resting on it, focusing or touching it warms its conversation, so
        // a press finds its rows already placed (`KeptTimelines`).
        {...warmIntent}
        onClick={() => {
          if (drag.swallowClick()) return;
          if (longPress.current.fired) {
            longPress.current.fired = false;
            return;
          }
          if (deleting || outsideHq) return;
          // The band leaves for this row in the press's own frame (`slideSelectedBandTo`).
          slideSelectedBandTo(candidate.project.id);
          onSelect(candidate);
        }}
        onKeyDown={(event) => {
          // Esc while armed is the row's own (`onKeyDown` on the row, above).
          if (armed && event.key === "Escape") return;
          const modified = event.metaKey || event.ctrlKey || event.altKey;
          // The list's keys: ↓ or j and ↑ or k move, ← steps out to the project's row.
          const step = projectRowKey({
            key: event.key,
            modified,
            kind: kid ? "kid" : "solo",
            open: false,
          });
          if (step === "next" || step === "previous") {
            event.preventDefault();
            keys?.move(event.currentTarget, step === "next" ? 1 : -1);
            return;
          }
          if (step === "out" && onOut !== undefined) {
            event.preventDefault();
            onOut();
            return;
          }
          // x arms a working Mate's stop and x again stops it, e marks it read or unread.
          const action = sidebarMateKey({ key: event.key, modified });
          if (action === "stop" && actions?.stop !== undefined) {
            event.preventDefault();
            stepStop({ kind: "press", at: Date.now() });
            return;
          }
          if (action === "unread" && actions?.toggleUnread !== undefined) {
            event.preventDefault();
            actions.toggleUnread();
            return;
          }
          // The keyboard's right-click: the menu key, or Shift+F10.
          if (!menuShown) return;
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            event.preventDefault();
            openMenu();
          }
        }}
        onFocus={(event) => {
          // The eye is on this Mate now: "the next one that waits" starts here.
          useSidebarReveal.getState().setCursor(candidate.project.id);
          warmIntent.onFocus(event);
        }}
        lead={
          <span className="relative flex size-9 items-center justify-center">
            {/* The Mate wears the card's face, and a colleague's Mate its
                owner's picture on the face's corner, cut out of it, over a paler
                face (the owner, 2026-09-30: a face before the name read as the
                name's; "the not yours should have the avatar bigger"). Your own
                carry nothing; nobody's shows the empty seat there. Nothing
                rings it — the step it is on is its row's line. Under its
                project's row it stands a size smaller. */}
            <span
              className={cn(
                "relative flex",
                badge !== null && (kid ? FACE_CUT_KID : FACE_CUT),
                notYours && FACE_PALE,
              )}
            >
              {/* Until its socket answers the face stands in idle or asleep, the
                  row's words as this browser remembered them: a Mate found
                  waiting then is not arriving at it. */}
              <MateFace
                className={kid ? "size-7" : "size-9"}
                cues={face.cues}
                greets
                known={known}
                restarting={face.restarting}
                shape={shape}
                size={kid ? 24 : 32}
                state={view.face}
                tint={tint}
              />
            </span>
            {badge === null ? null : <MateOwnerMark seat={badge} />}
          </span>
        }
        // The name 15/21 — 600 while a result is unseen — its marks after it, which give way
        // before it does (`Row`'s badges), the time and dot at its end, and one line under it.
        strong={view.strongName}
        title={
          <span
            className={cn("flex min-w-0", renaming && "invisible")}
            data-zerops-surface="sidebar-mate-name"
          >
            {project === undefined || sameName(project, name) ? (
              <span className="min-w-0 truncate">{name}</span>
            ) : (
              // The project's name holds; the Mate's gives way first. The space before the dot is
              // a fixed one: a flex item drops a leading space.
              <>
                <span className="min-w-0 truncate">{project}</span>
                {/* What waits for production after the project's name, the Mate's changes
                  after the Mate's (the owner, 2026-10-12). */}
                {kid ? null : <ProjectNameMarks />}
                <span className={MATE_NAME_AFTER}>{`\u00a0· ${name}`}</span>
              </>
            )}
          </span>
        }
        badges={
          renaming ? undefined : (
            <>
              {waitingLine === undefined ? null : <Text variant="meta">{waitingLine}</Text>}
              {kid || (project !== undefined && !sameName(project, name)) ? null : (
                <ProjectNameMarks />
              )}
              {candidate.project.hq?.mate?.automated === true ? <MateAutomatedMark /> : null}
              <MateNameMarks mateProjectId={candidate.project.id} />
              {crewFacts === undefined ? null : <SidebarCrewMinis facts={crewFacts} />}
              {actions?.muted === true ? (
                <BellOffIcon
                  aria-label="Notifications muted"
                  className="size-3 shrink-0 text-sidebar-muted-foreground/70"
                  data-zerops-surface="sidebar-mate-muted"
                  role="img"
                />
              ) : null}
            </>
          )
        }
        // A slot that is always there: the time, which gives way to the row's verbs on hover and
        // focus without anything moving. A project's row holds three verbs there, a Mate under one
        // two.
        meta={
          <span
            className={cn(
              // The room the row's verbs take on hover; under a finger they stand on the line
              // below, and the name has it.
              // Beside a places' tag the time stays where it is, under the pointer too: the verbs
              // come in before the tag.
              "relative flex h-5.5 shrink-0 items-center justify-end in-data-tags:opacity-100! pointer-coarse:min-w-0",
              project === undefined ? "min-w-11" : "min-w-16",
              menuShown &&
                "transition-opacity group-any-hover/mate:opacity-0 group-has-[:focus-visible]/mate:opacity-0 group-has-[[data-popup-open]]/mate:opacity-0",
              armed && "opacity-0",
            )}
            data-menu-time-box=""
          >
            <span
              className={cn(
                "relative flex items-center",
                numbers && number !== undefined && "opacity-0",
              )}
              data-menu-time=""
            >
              {standingDot === undefined ? null : (
                <MateDot place="before" surface="sidebar-mate-standing-dot" tone={standingDot} />
              )}
              <MateSlot
                at={time.at}
                slot={time.slot}
                unseen={dotStanding === undefined && view.unseen}
                timestampFormat={timestampFormat}
                tint={tint}
              />
            </span>
            {numbers && number !== undefined ? (
              <Kbd className="absolute end-0 top-0.5" data-zerops-surface="sidebar-mate-number">
                {String(number)}
              </Kbd>
            ) : null}
          </span>
        }
        line={
          <>
            {/* One line under the name: the Mate's answer alone (the owner, 2026-10-12: "just go
                with answer"), else what was asked of it while it has no words yet — or what its
                crew needs of the viewer, where it asks them nothing itself. */}
            {heldLines === 0 || crewLine !== undefined ? null : (
              // As tall as the line it holds the place of (14/22): two pixels short, every row
              // below grew by them when its Mate's words were read, a moment after the menu filled.
              <span aria-hidden="true" className="block text-body leading-5.5 h-5.5" />
            )}
            {crewLine === undefined ? (
              <MateSecondLine
                askChanged={askChanged}
                askLine={askLine}
                draftOf={draftOf}
                known={known}
                second={second}
                standingLine={standingLine}
                view={view}
              />
            ) : (
              <span
                className="block text-body leading-5.5 truncate text-sidebar-foreground"
                data-zerops-surface="sidebar-mate-crew-need"
              >
                {crewLine}
              </span>
            )}
          </>
        }
      />
      {tags === undefined ? null : (
        <span className={ROW_TAGS} data-row-control="" ref={tagsBox}>
          {tags}
        </span>
      )}
      {outsideHq || retainedReply === undefined ? null : (
        <span className="absolute end-2 bottom-2.5 text-caption">
          <InlineButton
            render={
              <a href={zeropsProjectUrl(candidate.project.id)} rel="noreferrer" target="_blank" />
            }
            tone="muted"
          >
            Open in Platform
          </InlineButton>
        </span>
      )}
      {!menuShown && globe === undefined ? null : (
        <span
          className={cn(ROW_VERBS, armed && "opacity-100")}
          data-row-control=""
          data-row-verbs=""
          data-zerops-surface="sidebar-mate-actions"
        >
          {actions?.stop === undefined ? null : (
            // While it works, the time's slot is also its stop: armed by a first press, a red
            // "Stop?" stands where the ■ stood, and only it stops (`stopArmStep`).
            <Tooltip>
              <TooltipTrigger
                render={
                  // Armed, its confirm in red words where the ■ stood.
                  <Button
                    aria-label={armed ? `Confirm stop ${name}` : `Stop ${name}`}
                    data-armed={armed ? "" : undefined}
                    data-zerops-surface="sidebar-mate-stop"
                    onClick={() => {
                      stepStop({ kind: "press", at: Date.now() });
                    }}
                    size={armed ? "xs" : "icon-sm"}
                    variant={armed ? "destructive-ghost" : "sidebar"}
                  />
                }
              >
                {armed ? (
                  // "Stop?" crossfades in where the ■ stood.
                  <span className="motion-safe:animate-arrive">Stop?</span>
                ) : (
                  <SquareIcon aria-hidden="true" className="size-2.5 fill-current" />
                )}
              </TooltipTrigger>
              <TooltipPopup side="right">
                {armed ? "Press again to stop" : "Stop the run"}
              </TooltipPopup>
            </Tooltip>
          )}
          {globe}
          {actions === undefined ? (
            projectMenu === undefined ? null : (
              <ProjectMenu
                at={menuAt}
                entries={projectMenu()}
                name={project ?? name}
                onOpenChange={(next) => {
                  setMenuOpen(next);
                  if (!next) setMenuAt(undefined);
                }}
                open={menuOpen}
              />
            )
          ) : (
            <MateMenu
              actions={actions}
              apps={apps}
              at={menuAt}
              crew={
                crewItem === null || onOpenCrew === undefined
                  ? undefined
                  : {
                      label: crewItem.label,
                      onSelect: () => {
                        setMenuOpen(false);
                        onOpenCrew(candidate, crewItem.setUp);
                      },
                    }
              }
              name={name}
              onOpenChange={(next) => {
                setMenuOpen(next);
                if (!next) setMenuAt(undefined);
              }}
              onOpenMate={() => {
                setMenuOpen(false);
                onSelect(candidate);
              }}
              onRename={() => {
                setMenuOpen(false);
                setRenaming(true);
              }}
              open={menuOpen}
              project={
                project === undefined || projectMenu === undefined
                  ? undefined
                  : { name: project, entries: projectMenu() }
              }
              shortcuts
              unread={unread}
            />
          )}
        </span>
      )}
      {renaming && actions?.rename !== undefined ? (
        <MateRenameField
          onDone={() => {
            setRenaming(false);
            rowButton.current?.focus();
          }}
          rename={actions.rename}
        />
      ) : null}
    </div>
  );
  return withProjectParts(review, sites, body);
}

/**
 * A project's row with its project's parts: its Review and Release tags, and its places — the
 * places' tag among the tags, the globe among its verbs (`ProjectSites`), one popover behind both.
 * A Mate under its group's row has none of them.
 */
function withProjectParts(
  review: ProjectReviewData | undefined,
  sites: ProjectSitesInput | undefined,
  body: (tags: ReactNode, globe: ReactNode) => ReactNode,
): ReactNode {
  if (review === undefined && sites === undefined) return body(undefined, undefined);
  return sites === undefined ? (
    body(undefined, undefined)
  ) : (
    <ProjectSites {...sites}>{({ tag, globe }) => body(tag, globe)}</ProjectSites>
  );
}

const NO_ROW_MATES: ReadonlyArray<string> = [];

/** The one line under a Mate's name, as `mateRowSecond` chose it. */
function MateSecondLine({
  second,
  view,
  askLine,
  draftOf,
  askChanged,
  known,
  standingLine,
}: {
  readonly second: MateRowSecond;
  readonly view: MateRowReading;
  readonly askLine: MateRowAskLine;
  /** Whose draft the line quotes while it says one. */
  readonly draftOf: MateDraftOf;
  readonly askChanged: boolean;
  readonly known: boolean;
  readonly standingLine?: string | undefined;
}) {
  switch (second.kind) {
    case "coming":
      return view.coming === undefined ? null : <MateComingLine line={mateBornLine(view.coming)} />;
    case "deleting":
      return <MateDeletingLine text={second.text} waitsOn={second.waitsOn} />;
    case "deletion-failed":
      return <MateDeletingLine failed text={second.text} />;
    case "moving":
    case "moved":
    case "restarting":
    case "mate-changing":
    case "handing-over":
    case "stop":
      return (
        <span
          className="block text-body leading-5.5 truncate text-muted-foreground"
          data-zerops-surface="sidebar-mate-moving"
        >
          {second.text}
        </span>
      );
    case "move-failed":
    case "restart-failed":
    case "mate-change-failed":
    case "handover-failed":
      return (
        <span
          className="block text-body leading-5.5 truncate text-status-failed-text"
          data-zerops-surface="sidebar-mate-move-failed"
        >
          {second.text}
        </span>
      );
    case "outside":
      return (
        <span className="block text-body leading-5.5 truncate text-muted-foreground">
          {NOT_IN_HQ_LINE}
        </span>
      );
    case "no-container":
      return (
        <span
          className="block text-body leading-5.5 truncate text-muted-foreground"
          data-zerops-surface="sidebar-mate-no-container"
        >
          {NO_CONTAINER_LINE}
        </span>
      );
    case "sign-in":
      return askLine?.kind === "sign-in" ? (
        <MateSignInLine waitsOnViewer={askLine.waitsOnViewer} words={askLine.text} />
      ) : null;
    case "reply":
      return view.reply === undefined ? null : (
        <MateReply
          known={known}
          task={second.task}
          reply={
            view.reply.kind === "words" && second.tone !== undefined
              ? { ...view.reply, tone: second.tone }
              : view.reply
          }
        />
      );
    case "waits-on":
      return (
        <span
          className="block text-body leading-5.5 truncate text-muted-foreground"
          data-zerops-surface="sidebar-mate-waits-on"
        >
          {second.text}
        </span>
      );
    case "landed":
      return (
        <Text variant="description" className="block" truncate>
          {second.text}
        </Text>
      );
    case "paused":
      return (
        <span
          className="block text-body leading-5.5 truncate text-muted-foreground"
          data-zerops-surface="sidebar-mate-paused-line"
        >
          {/* the time slot says when it picks up; this line says why, once */}
          At its usage limit
        </span>
      );
    case "task":
      return (
        <span
          className={cn(
            "block text-body leading-5.5 truncate",
            second.on ? "text-sidebar-foreground" : "text-muted-foreground",
          )}
          data-zerops-surface="sidebar-mate-task"
        >
          {second.text}
        </span>
      );
    case "change":
      return (
        <span
          className={cn(
            "block text-body leading-5.5 truncate",
            second.standing.asks ? "text-sidebar-foreground" : "text-muted-foreground",
          )}
          data-zerops-surface="sidebar-mate-change"
        >
          {standingLine ?? mateLineWords(second.standing)}
        </span>
      );
    case "ask":
      // No words of its own yet: what was asked of it — the dots after it while its words are on
      // their way, until a step is relayed — its draft, or that nothing was.
      if (askLine === undefined || askLine.kind === "sign-in") return null;
      if (second.pending && askLine.kind === "ask")
        return (
          <span className="flex min-w-0 items-center gap-2">
            <MateAskLine draftOf={draftOf} line={askLine} rises={askChanged} />
            <MateReplyPending />
          </span>
        );
      return <MateAskLine draftOf={draftOf} line={askLine} rises={askChanged} />;
    case "none":
      return null;
  }
}

/**
 * The row's right edge: when the Mate last did something, as a messenger
 * dates its rows — or, while it works, its work left running in the
 * background included, the run's clock counting up in ink (S3: blue is for
 * what clicks, and a running clock is not that); or, paused at a usage
 * limit, when it picks up again. Nothing at all for a Mate nobody has
 * spoken to yet.
 */
function MateSlot({
  slot,
  at,
  unseen,
  timestampFormat,
  tint,
}: {
  readonly slot: MateRowSlot;
  /** When it last did something, for the age. */
  readonly at: string | undefined;
  /** A result not seen (`MateRowView.unseen`): the unread dot hangs before the age. */
  readonly unseen: boolean;
  readonly timestampFormat: TimestampFormat;
  /** Its Mate's colour: the working clock wears it. */
  readonly tint: MateTintId;
}) {
  // A run ending hands its clock over to the age in place, and a run starting the age to its
  // clock: the newcomer fades in (220 ms). What the row opened onto is simply there.
  const [shown, setShown] = useState(slot.kind);
  const [handedOver, setHandedOver] = useState(false);
  if (shown !== slot.kind) {
    setShown(slot.kind);
    setHandedOver(
      (shown === "clock" && slot.kind === "age") || (shown === "age" && slot.kind === "clock"),
    );
  }
  const fadeIn = handedOver ? "animate-zerops-appear motion-reduce:animate-none" : undefined;
  switch (slot.kind) {
    case "none":
      return null;
    case "clock":
      return <MateWorkingTime className={fadeIn} since={slot.since} tint={tint} />;
    case "paused": {
      const upcoming = formatUpcomingTimestamp(slot.until, timestampFormat);
      return (
        <Tooltip>
          <TooltipTrigger
            render={<span className={TIME_CLASS} data-zerops-surface="sidebar-mate-time" />}
          >
            <span
              className="inline-flex items-center gap-1"
              data-zerops-surface="sidebar-mate-paused"
            >
              <PauseIcon aria-hidden="true" className="size-2.5" />
              {upcoming}
            </span>
            <span className="sr-only">{`Paused at a usage limit, available again ${upcoming}`}</span>
          </TooltipTrigger>
          <TooltipPopup side="right">{`Usage limit · available again ${upcoming}`}</TooltipPopup>
        </Tooltip>
      );
    }
    case "age":
      return (
        <SidebarMateAge at={at} className={cn("relative", TIME_CLASS, fadeIn)} unseen={unseen} />
      );
  }
}

/**
 * A row's box (`useTagsRoom` measures it): the container its tags read, the room its places' tag
 * and time take at the end of the name's line (`data-tags`, `--menu-tags-w`, `--menu-time-w`),
 * which the name gives up — under the pointer the verbs' room too, never under them. Under a
 * finger nothing hovers, so the row's verbs stand at rest at the end of the line under the name,
 * which stops short of its ··· (and of a working Mate's ■ before it); a row of one line has its
 * ··· where its time would stand.
 */
const ROW_BOX =
  "relative @container/menu-row data-tags:[&_[data-slot=row-meta]]:min-w-[calc(var(--menu-time-w,0px)+var(--menu-tags-w,0px))] data-tags:[&_[data-slot=row-meta]]:justify-end pointer-fine:data-tags:hover:[&_[data-slot=row-meta]]:min-w-[calc(var(--menu-time-w,0px)+var(--menu-tags-w,0px)+4px+var(--spacing)*16)] pointer-fine:data-tags:has-focus-visible:[&_[data-slot=row-meta]]:min-w-[calc(var(--menu-time-w,0px)+var(--menu-tags-w,0px)+4px+var(--spacing)*16)] pointer-fine:data-tags:has-data-popup-open:[&_[data-slot=row-meta]]:min-w-[calc(var(--menu-time-w,0px)+var(--menu-tags-w,0px)+4px+var(--spacing)*16)] pointer-coarse:[&_[data-slot=row-line]>*]:pe-8 pointer-coarse:has-[>[data-row-verbs]>[data-zerops-surface=sidebar-mate-stop]]:[&_[data-slot=row-line]>*]:pe-15 pointer-coarse:[&:not(:has([data-slot=row-line]>*))_[data-menu-time-box]]:opacity-0!";

/**
 * A project's places' tag — there only while a place is not calm — at the end of the name's line,
 * just before the time, beside the row's own button and never in it (the owner, 2026-10-16: at
 * the start of the second line a busy stage's chip pushed the Mate's words aside, and back). Only
 * its doors take a press; the rest of it is its row's.
 */
const ROW_TAGS =
  "pointer-events-none absolute top-2.75 end-[calc(10px+var(--menu-time-w,0px))] z-1 flex h-5.5 items-center gap-2 [&_:is(button,a,[role=button])]:pointer-events-auto";

/**
 * A row's verbs at its end, in the time's place under the pointer and on focus; beside a places'
 * tag they come in before it. Under a finger they stand at rest on the line under the name.
 */
/**
 * A row's verbs. Under a fine pointer they stand centred on the row, its whole height, side by side
 * and 8 px further in from its end, over its time and words on the row's own ground
 * (`--menu-ground`: at rest, hovered, or the band's), so the words under them are covered; they
 * fade in from it over 32 px on their start side, and the name and its line run out under a soft
 * edge instead of being cut.
 */
const ROW_VERBS =
  "absolute top-2 end-2 flex h-7 items-center opacity-0 transition-opacity group-any-hover/mate:opacity-100 group-has-[:focus-visible]/mate:opacity-100 has-[[data-popup-open]]:opacity-100 in-data-tags:end-[calc(10px+var(--menu-time-w,0px)+var(--menu-tags-w,0px)+4px)] pointer-fine:inset-y-0 pointer-fine:z-2 pointer-fine:h-auto pointer-fine:bg-(--menu-ground,var(--color-sidebar)) pointer-fine:pe-2 pointer-fine:before:pointer-events-none pointer-fine:before:absolute pointer-fine:before:inset-y-0 pointer-fine:before:end-full pointer-fine:before:w-8 pointer-fine:before:bg-linear-to-l pointer-fine:before:from-(--menu-ground,var(--color-sidebar)) pointer-fine:before:to-transparent pointer-fine:rtl:before:bg-linear-to-r pointer-coarse:top-auto pointer-coarse:bottom-2 pointer-coarse:opacity-100 pointer-coarse:in-data-tags:end-2";

/** A quiet line in the list: the word above Mates in no project, and what the list leaves out. */
const QUIET_LINE = "px-2 pt-3.5 pb-1 text-caption font-medium text-sidebar-muted-foreground";

/** "Project · Mate": the Mate's name after the project's, muted, gives way first. */
const MATE_NAME_AFTER =
  "min-w-0 flex-[0_1000_auto] truncate font-normal text-sidebar-muted-foreground";

const TIME_CLASS = "shrink-0 text-caption text-muted-foreground tabular-nums";

/** The third line's inks: the answer in the third ink, unread in the second ink, a question in ink, an error red. */
const REPLY_TONE_CLASS: Record<"muted" | "ink-2" | "ink" | "failed" | "attention", string> = {
  muted: "text-muted-foreground/91",
  "ink-2": "text-sidebar-foreground/76",
  ink: "text-sidebar-foreground",
  failed: "text-status-failed-text",
  attention: "text-status-attention-text",
};

/**
 * The row's second line, the person's (`mateRowAskLine`): what they last asked, led by whose words
 * they are (`mateAsker`), rising in as they set it; or what they are about to send, led by
 * *Draft:* the way a messenger leads an unsent message — the ask kept under it in the same cell,
 * so clearing the draft replays no rise; or, its conversation read and nobody having asked it
 * anything, that fact in the muted ink.
 */
function MateAskLine({
  line,
  draftOf,
  rises,
}: {
  readonly line: Exclude<MateRowAskLine, { readonly kind: "sign-in" } | undefined>;
  readonly draftOf: MateDraftOf;
  /** The ask is new since the row was shown: it rises in. */
  readonly rises: boolean;
}) {
  if (line.kind === "nothing-asked") {
    return (
      <span
        className="truncate block text-body leading-5.5 text-muted-foreground/91"
        data-zerops-surface="sidebar-mate-nothing-asked"
      >
        {NOTHING_ASKED_YET}
      </span>
    );
  }
  const ask = line.kind === "ask" ? line.text : line.ask;
  const by = line.kind === "ask" ? line.by : undefined;
  const task = line.kind === "ask" && line.task === true;
  const drafting = line.kind === "draft";
  return (
    <span className="grid min-w-0 text-body leading-5.5">
      {ask === undefined ? null : (
        <span
          aria-hidden={drafting ? true : undefined}
          className={cn(
            "text-sidebar-foreground/76 col-start-1 row-start-1 truncate",
            drafting && "invisible",
            rises && "animate-words-in motion-reduce:animate-none",
          )}
          key={ask}
        >
          {/* Whose words they are, as a messenger leads a message of yours with "You:". */}
          {by === undefined ? null : (
            <span data-zerops-surface="sidebar-mate-asker">{`${by}:`}</span>
          )}
          {by === undefined ? null : " "}
          {/* A task's brief: the Board's mark, as its heading in the conversation wears it. */}
          {task ? (
            <SquareKanbanIcon
              aria-label="Board task"
              className="me-1.5 inline size-[1em] align-[-0.125em] text-muted-foreground"
              data-zerops-surface="sidebar-mate-task-mark"
              role="img"
            />
          ) : null}
          <span data-zerops-surface={drafting ? undefined : "sidebar-mate-subject"}>{ask}</span>
        </span>
      )}
      {drafting ? (
        <span
          className="col-start-1 row-start-1 truncate text-muted-foreground/91"
          data-zerops-surface="sidebar-mate-draft"
        >
          <span className="font-medium text-sidebar-foreground">Draft:</span>{" "}
          <MateDraftWords of={draftOf} />
        </span>
      ) : null}
    </span>
  );
}

const NOTHING_ASKED_YET = "Nothing asked yet";

/**
 * The row's third line, the Mate's (`mateRowView`): its last words in its state's ink — the
 * question it waits on, the error it stopped on — or, while it works, the step it is on, its
 * command in mono under a sweep of light (D5); or the dots holding the line while words are
 * still to come. An unsent draft never stands here: it is the person's, on the line above.
 */
function MateReply({
  reply,
  known,
  task,
}: {
  readonly reply: NonNullable<MateRowReply>;
  /** The task an automated Mate works on, named before its step. */
  readonly task?: string | undefined;
  /** The words are the Mate's as read, not what this browser remembered them saying. */
  readonly known: boolean;
}) {
  // The Mate's newest words rise into their line when they arrive, as its
  // status line's do in the chat; what the menu opened onto is simply there,
  // and remembered words give way to the read ones without a rise.
  const words = reply.kind === "words" ? reply.text : reply.kind === "live" ? reply.words : null;
  const wordsChanged = useChangedSinceShown(words, known);
  if (reply.kind === "pending") return <MateReplyPending />;
  // Remembered as holding words to come: its place kept, empty — words on their way are only
  // true now, and an asleep face over them said the opposite.
  if (reply.kind === "held") {
    return (
      <span
        aria-hidden="true"
        className="block text-body leading-5.5 h-5.5"
        data-zerops-surface="sidebar-mate-held"
      />
    );
  }
  if (reply.kind === "live") {
    return (
      // The line rises as a new step arrives, and the sweep runs over its
      // words inside it: two animations, two elements — on one, the sweep's
      // took the rise's place and a new step never rose.
      // The task's title gives way, never the step: an ellipsis drawn over the sweeping step
      // read as a smear ("Thinki…" under the sweep). The step stands whole after the title.
      <span
        className={cn(
          "flex min-w-0 overflow-hidden text-body leading-5.5 whitespace-pre text-muted-foreground/91",
          wordsChanged && "animate-words-in motion-reduce:animate-none",
        )}
        data-zerops-surface="sidebar-mate-live-step"
        key={`live:${reply.words}`}
      >
        {task === undefined ? null : (
          <span
            className="min-w-0 truncate text-sidebar-foreground"
            data-zerops-surface="sidebar-mate-live-task"
          >
            {task}
          </span>
        )}
        <span className="shrink-0">
          {task === undefined ? null : " · "}
          <RunShimmer inline sweeps>
            {reply.words}
          </RunShimmer>
        </span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "truncate block text-body leading-5.5",
        reply.lastKnown === true && "pe-24",
        REPLY_TONE_CLASS[reply.tone],
        wordsChanged && "animate-words-in motion-reduce:animate-none",
      )}
      data-zerops-reply-tone={reply.tone}
      data-zerops-surface="sidebar-mate-snippet"
      key={`words:${reply.text}`}
    >
      {reply.text}
    </span>
  );
}

/**
 * The last line while the Mate's words are still to come — sent, or being
 * worked on: the messenger's "is typing", held still (R6). The row keeps its
 * height from the message sent to the first words back, where it used to lose
 * its last line and grow it again, moving every row under it twice (Nova,
 * 2026-09-28: 76 → 58 → 76 px, the first dip in the second before the run
 * started).
 */
export function MateReplyPending() {
  return (
    <span className="flex h-5.5 items-center gap-1" data-zerops-surface="sidebar-mate-pending">
      <span aria-hidden="true" className="size-1 rounded-full bg-sidebar-muted-foreground/45" />
      <span aria-hidden="true" className="size-1 rounded-full bg-sidebar-muted-foreground/45" />
      <span aria-hidden="true" className="size-1 rounded-full bg-sidebar-muted-foreground/45" />
      <span className="sr-only">Working on a reply</span>
    </span>
  );
}

/**
 * A Mate being created that the listing does not hold yet, drawn from its
 * birth as the row it will be: its face waking, as every Mate's is while it
 * comes up (`mateBirthFace`) — asleep once its birth stopped — in the colours its person picked (slate where it picked none); the
 * empty seat before its name — nobody has signed its agent in yet — and how far
 * its birth has got in the projects page's words. A press opens its own view,
 * where it comes up; its listed row stands in its place with the same face,
 * seat and words.
 */
function ComingMateRow({
  name,
  coming,
  active,
  onOpen,
  project,
  kid = false,
  shared,
  waitingLine,
}: {
  readonly name: string;
  readonly coming: ZeropsGroupPendingMember;
  readonly active: boolean;
  readonly onOpen: ((projectId: string) => void) | undefined;
  /** The project it is the one Mate of: its row is the project's, "Project · Mate". */
  readonly project?: string | undefined;
  /** It stands under its project's row, the group open. */
  readonly kid?: boolean;
  readonly shared?: SharedBirthRow | undefined;
  readonly waitingLine?: string | undefined;
}) {
  const tint = coming.face?.tint ?? "slate";
  const row = (
    <Row
      aria-current={active ? "true" : undefined}
      badges={waitingLine === undefined ? undefined : <Text variant="meta">{waitingLine}</Text>}
      data-zerops-mate-row={coming.projectId}
      data-zerops-row=""
      data-zerops-surface="sidebar-mate-coming"
      lead={
        <span className="relative flex size-9 items-center justify-center">
          <span className={cn("relative flex", kid ? FACE_CUT_KID : FACE_CUT, FACE_PALE)}>
            <MateFace
              className={kid ? "size-7" : "size-9"}
              shape={coming.face?.shape ?? mateShapeOf(undefined, tint)}
              size={kid ? 24 : 32}
              state={mateBirthFace(comingStopped(coming, shared))}
              tint={tint}
            />
          </span>
          {COMING_SEAT === null ? null : <MateOwnerMark seat={COMING_SEAT} />}
        </span>
      }
      line={
        <MateComingLine
          line={
            shared?.waitsOnMaker === true
              ? WAITS_ON_MAKER_LINE
              : shared?.attention === true
                ? { words: shared.line, since: undefined, tone: "attention" }
                : pendingBornLine(coming)
          }
        />
      }
      onClick={() => {
        onOpen?.(coming.projectId);
      }}
      pressable="band"
      render={<button type="button" />}
      size="lg"
      title={
        <span className="flex min-w-0">
          {project === undefined || sameName(project, name) ? (
            <span className="min-w-0 truncate">{name}</span>
          ) : (
            <>
              <span className="min-w-0 truncate">{project}</span>
              <span className={MATE_NAME_AFTER}>{`\u00a0· ${name}`}</span>
            </>
          )}
        </span>
      }
    />
  );
  // A creation that stopped before Zerops took it: its ⋯ ends it, or starts it over.
  return shared === undefined ? (
    <SidebarComingEnds birthId={coming.projectId} name={name}>
      {row}
    </SidebarComingEnds>
  ) : (
    <SidebarBirthMenu entries={shared.entries} name={name}>
      {row}
    </SidebarBirthMenu>
  );
}

/** Nobody has signed a Mate's agent in while it is being made: the empty seat, in words. */
const COMING_SEAT: BadgeSeat | null = ownerBadge(
  mateOwnerView({
    owner: undefined,
    records: { named: false, signedIn: false },
    asked: true,
    hqSigners: "none",
    overview: "live",
  }).seat,
  false,
);
