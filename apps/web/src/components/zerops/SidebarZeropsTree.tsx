import { useNowMs } from "~/zerops/useNowMs";
import { oneOrMany } from "@t3tools/shared/listWords";
import { Atom } from "effect/reactivity";
import {
  type ApplicationFlow,
  UNREAD_APPLICATION_FLOW,
  type NeedsYouItem,
} from "@t3tools/client-runtime/data";
import { rowAppId, rowFace, rowName } from "~/zerops/mateRowFallback";
import type { CanonicalProjectFlow } from "@t3tools/client-runtime/data";
import type { PlaceLineRead } from "@t3tools/client-runtime/data/projections/place";
import type { ProjectSitesRead, SitesWork } from "@t3tools/client-runtime/data/projections/project";
import { mateWorkMarks, type MateWorkMark } from "@t3tools/client-runtime/data/projections/work";
import { KeptGitQuestions } from "./KeptGitQuestions";
import { chipWords, menuMateKeys, shownHqListNavigationAtom } from "@t3tools/client-runtime/data";
import { useCodeStandings } from "../../zerops/useCodeStandings";
import type { AddMateDoor } from "../../zerops/addMateDoor";
import { useNavigate } from "@tanstack/react-router";
import { codeStandingLine } from "@t3tools/client-runtime/zerops";
import { readMenuRowsMemory, writeMenuRowsMemory } from "~/zerops/mateIdentityMemory";
import { useHeldFor } from "~/zerops/useHeldFor";
import { useRowApplication } from "~/zerops/nearApplications";
import { type MateScope, projectShownInScope, useMineMates } from "~/zerops/mateScope";
import { hqNavigationAtom } from "~/state/zerops";
import { fadeFillOver } from "~/lib/loadFills";
import { afterPaint } from "~/lib/afterPaint";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { useAccountOrgId } from "../../zerops/ZeropsAccountData";
import { useProjection } from "../../zerops/accountData";
import {
  orgMateOrder,
  orgMateRows,
  type MateRowFacts,
} from "@t3tools/client-runtime/data/projections/mate";
import { useWarmIntent } from "../../zerops/warmTimeline";
import {
  activityPlaces,
  activityRanking,
  buildCanonicalGroupTree,
  groupFlow,
  inActivityOrder,
  rankZeropsCandidateForListing,
  selectMateEnvironments,
  mateDot,
  currentWorkLine,
  changeUsesClock,
  projectNameInApp,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type MateLineStanding,
  type GroupFlow,
  type GroupFlowStop,
  type ZeropsEnvironmentRole,
  type CanonicalGroup,
  type ZeropsGroupPendingMember,
} from "@t3tools/client-runtime/zerops";
import { clusterFaces, groupLead, leadReading } from "@t3tools/client-runtime/zerops/groupLead";
import { birthFaceOf, hqDisagreesOn } from "@t3tools/client-runtime/zerops/hq";
import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { shownHqMateIdentitiesAtom } from "@t3tools/client-runtime/data";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import type { KnownAffordance } from "@t3tools/client-runtime/zerops/knowledge";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  MATE_SHAPE_OF_TINT,
  type MateMarkState,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";
import { BellOffIcon, BoxIcon, FolderIcon, SquareIcon, UsersIcon } from "lucide-react";
import { SidebarLeftOutRow } from "./SidebarProjectsRow";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import {
  memo,
  useCallback,
  useEffect,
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
import type { SharedBirthRow } from "./SidebarComingEnds";
import type { SidebarMateActions } from "./mateActions/useSidebarMateActions";
import { SidebarRowMenus } from "./SidebarRowMenus";
import type { ZeropsMenuEntry } from "./ZeropsProjectMenu";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { WorkCount } from "../ui/stops";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { automationRowKey, automationRowOf, SidebarAutomationRow } from "./SidebarAutomationRow";
import {
  comingAutomationMate,
  listedAutomationMate,
  type AutomationRowMate,
} from "./automation/automationRow.logic";
import { MateServicesNotBuiltMark } from "./MateServicesNotBuilt";
import { MateDot } from "./MateDot";
import { MateOwnerMark } from "./MateOwnerMark";
import { mateBirthFace, type ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import type { MateComing, MenuTree } from "@t3tools/client-runtime/data";
import { useNeedsYou, useNeedsYouByMate } from "~/zerops/useNeedsYou";
import {
  comingMember,
  memberKeyOf,
  menuDraw,
  menuTreeAtom,
  type MenuDraw,
} from "~/zerops/menuRows";
import { ListingNotice } from "./SidebarListingNotice";
import { MateUnit } from "./SidebarMateUnit";
import { MateSignInLine } from "./SidebarMateSignInLine";
import { MateComingLine } from "./SidebarMateComingLine";
import { useTagsRoom } from "./useTagsRoom";
import { flashOnce, focusOnceFree, revealedMateRow } from "./sidebarRevealLanding";
import {
  ProjectNameMarks,
  ProjectReleasePress,
  type ProjectReviewData,
  RowMarksScope,
} from "./SidebarRowMarks";
import { MateDeletingLine } from "./SidebarMateDeletingLine";
import { FACE_CUT, FACE_CUT_KID, FACE_GREY, FACE_OFF } from "./menuFace";
import { PlatformProjectRow } from "./SidebarPlatformProjectRow";
import { useRowDrag } from "./SidebarRowDrag";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { projectFolded } from "~/zerops/collapsedProjects";
import { menuComingMatesAtom } from "./SidebarRail";
import { useMenuFolds } from "~/zerops/menuFolds";
import {
  movedBefore,
  rememberMenuProjectOrder,
  useProjectOrder,
} from "~/zerops/projectOrderPreference";
import {
  useHqPersonNames,
  useHqProjectPerson,
  zeropsMateOwnerOf,
  type ZeropsMateOwner,
} from "~/zerops/useZeropsMateOwners";
import { SidebarCrewFar, SidebarCrewMinis, useCrewRows } from "./crew/SidebarCrewMinis";
import { ProjectSites, type ProjectSitesInput } from "./SidebarProjectSites";
import { applicationChangeStandings, type ReleaseWaiting } from "./SidebarProjectReview.logic";
import { SidebarSelectedBand, slideSelectedBandTo } from "./SidebarSelectedBand";
import { Kbd } from "../ui/kbd";
import { MateFace } from "./primitives";
import { groupNameUnread } from "./ZeropsGroupTree.logic";
import { STOP_ARM_MS, stopArmStep, type StopArm, type StopArmEvent } from "./SidebarStopArm.logic";
import {
  menuEmptyOffer,
  rowMarks,
  sidebarMateKey,
  type StoppedCreation,
} from "./SidebarZeropsTree.logic";
import {
  groupHoldsCurrent,
  groupMateOrder,
  groupRowPress,
  heldOrder,
  projectKeyMove,
  projectMove,
  projectRowKey,
  projectRowKind,
  sameName,
  viewerMates,
  type OrderMove,
} from "./SidebarProjectRow.logic";
import { SidebarProjectFold, type ProjectFoldMotion } from "./SidebarProjectFold";
import { ProjectCluster, type ClusterFace } from "./SidebarProjectCluster";
import {
  landingAfterDraw,
  openMateReveal,
  opensOpenProject,
  type MateReveal,
  slackAfterScroll,
  slackForFold,
  unfoldScroll,
  type PendingLanding,
} from "./SidebarProjects.logic";
import { chipDot, STOP_DOT } from "./SidebarProductionChip.logic";
import {
  comingStopped,
  mateBornLine,
  mateRowDotLabel,
  type MateDraftOf,
  mateRowPropsEqual,
  projectRowPropsEqual,
  mateAutomation,
  type MateRowAskLine,
  type MateRowSecond,
  type MateRowSlot,
  type MateRowState,
  type MateRowView as MateRowReading,
  ownerBadge,
  ownerMark,
} from "./SidebarMateRow.logic";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { useSidebarJump } from "./sidebarJump";
import { useMateFaceLine, useMateFaceViews } from "./mateFaceLine";
import { mateRunOf } from "./mateFaceLine.logic";
import { useSidebarReveal } from "~/zerops/sidebarReveal";
import {
  EMPTY_JUMP_INDEX,
  jumpMateOf,
  type JumpMate,
  type JumpProject,
  type JumpStop,
  type SidebarMenuIndex,
} from "./JumpBox.logic";
import { movedAnnouncement, useProjectReorder } from "./SidebarProjectReorder";
import { groupFlowInputOf, groupMemberFactsOf } from "./projects/projectsView.logic";
import { mateKeyRefusedLine } from "@t3tools/client-runtime/zerops/candidates";
import { MATE_MOVED_AWAY_LINE } from "@t3tools/client-runtime/zerops/movedAway";
import { NOT_IN_HQ_LINE } from "./ZeropsProjectRow.logic";
import { SeenRow } from "./SeenRow";
import { sidebarMenuShown } from "./SidebarStage";
import { type MateRowKeys, typedIntoField } from "./sidebarRowKeys";
import { SidebarEmptyPlace } from "./SidebarEmptyPlace";
import { SidebarComingMateRow } from "./SidebarComingMate";
import {
  SoloMateName,
  MateSettingsMark,
  ProjectPageMark,
  ROW_BOX,
  ROW_LINE_END,
  ROW_TAGS,
  TITLE_END,
  TagsRoom,
  controlsCount,
  OffMarkUnderControls,
  rowBoxStyle,
} from "./MateRowBox";
import { MateSlot } from "./MateSlot";
import { LINE_LEAD, MateAskLine, MateReply } from "./MateReply";

/** What the client holds per environment, when it holds anything. */
type RosterCandidate = CandidateRow & {
  readonly connection?: EnvironmentConnectionPresentation;
};

type Entry<T> = { readonly item: T; readonly role: ZeropsEnvironmentRole | undefined };

/**
 * The group of the project whose conversation is open, when it has one — a Mate still being made
 * by the application HQ holds its birth in, so a new Mate's group opens around it as the listed
 * one's does.
 */
function groupIdOf(
  candidates: ReadonlyArray<RosterCandidate>,
  rows: Readonly<Record<string, MateRowFacts>>,
  projectId: string | null | undefined,
  menu: MenuTree,
): string | undefined {
  if (projectId === undefined || projectId === null) return undefined;
  const open = candidates.find((candidate) => candidate.project.id === projectId);
  if (open !== undefined) return rowAppId(rows, open.project.id);
  return menu.groups.find((group) =>
    group.members.some(
      (member) =>
        member.kind === "mate" && (member.projectId === projectId || member.key === projectId),
    ),
  )?.id;
}

/** No Mate HQ is making here. */
const NO_COMING: ReadonlyArray<ZeropsGroupPendingMember> = [];

/**
 * One project's flow, as the menu needs it beside its application's flow: each declared
 * environment's row by its Zerops project, its changes' standings and its releases — as HQ tells
 * it to the person. Nothing here merges or releases: that is the review's (R1).
 */
export interface SidebarProjectFlow {
  readonly repos?: ReadonlyArray<import("@t3tools/shared/hqChanges").RepoListEntry> | undefined;
  readonly changeStandings?: ReadonlyArray<HqNavigationChange> | undefined;
  readonly environments: ReadonlyMap<string, EnvironmentRow>;
  readonly stageEnvironments?: ReadonlyArray<CanonicalProjectFlow["stageEnvironments"][number]>;
  /** The release that waits in it, as its mark says it (`releaseWaits`); none while none waits. */
  readonly releaseWaits?: ReleaseWaiting | undefined;
}

export interface SidebarZeropsTreeProps<T extends RosterCandidate> {
  readonly draw: MenuDraw<T>;
  readonly keyedReadings?: boolean;
  readonly onSelect: (candidate: T) => void;
  /**
   * A Mate in its first minutes (`mateComing`): still coming up, or never came. Its row says so
   * in the projects page's words, asleep, and a press opens its own view. Absent,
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
  readonly activeProjectId?: string | null;
  readonly activeSettings?:
    | {
        readonly groupId: string;
        readonly mateKey?: string;
        /** Its Automation page is open. */
        readonly automation?: true;
      }
    | undefined;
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
   * (`mateOwnerSeat`): a plain disc where they name somebody not named yet,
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
  /**
   * The application's flow as the store answers it (`applicationFlow`): its stops, changes and
   * release. Absent, or `undefined` for an application, the flow is unread.
   */
  readonly getApplicationFlow?: ((groupId: string) => ApplicationFlow | undefined) | undefined;
  /**
   * The application's places' lines as the store answers them (`placeLine`): each place's chip,
   * name and whether a deploy runs on it. Absent, or `undefined` for an application, they are unread.
   */
  readonly getPlaceLine?: ((groupId: string) => PlaceLineRead | undefined) | undefined;
  /**
   * The application's places tag as the store answers it (`projectSites`). Absent, or `undefined`
   * for an application, its row draws no tag.
   */
  readonly getProjectSites?: ((groupId: string) => ProjectSitesRead | undefined) | undefined;
  readonly className?: string;
  /**
   * The menu holds the rows in the loading rows' place until what waits on the viewer is read
   * with them, so the Needs you row and the rows come in one frame (`Sidebar`).
   */
  readonly hold?: boolean;
  /** The notice's one affordance, pressed. */
  readonly onNoticeAct?: ((affordance: KnownAffordance) => void) | undefined;
  /** Opens the group's own page, in place of the thread. */
  readonly onOpenGroup?: ((groupId: string) => void) | undefined;
  /** How clock times read — the paused Mate's "picks up at" — per the viewer's setting. */
  readonly timestampFormat?: TimestampFormat;
  /** Stop, read state and the viewer's mute preference for this row. */
  readonly getMateActions?:
    | ((candidate: T, activity: ZeropsAgentActivity | undefined) => SidebarMateActions | undefined)
    | undefined;
  /** The verbs the Mate's own menu holds for the reader (`mateMenuOffers`), for its row's menu. */
  readonly getMateMenu?:
    | ((candidate: T) => { readonly entries: ReadonlyArray<ZeropsMenuEntry> })
    | undefined;
  readonly getBirth?: ((birthId: string) => SharedBirthRow | undefined) | undefined;
  readonly stoppedCreations?: ReadonlyArray<StoppedCreation> | undefined;
  /**
   * Whether the menu lists this Mate — the account menu's Mine / Everyone
   * (`shownInScope`). Absent, every Mate.
   */
  readonly shown?: ((candidate: T) => boolean) | undefined;
  /**
   * Whose Mates the menu lists, which decides the projects it stands (`projectShownInScope`).
   * Absent, everyone's.
   */
  readonly scope?: MateScope | undefined;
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
}

/**
 * Memoised: the menu above it redraws on every event of a streaming Mate's chat, and its props —
 * the Mates, their activity, the verbs — stand while what they say does.
 */
/** Without a door the empty place offers no New project. */
const NO_DOOR: AddMateDoor = { kind: "none" };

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
  /** The project's own page. */
  readonly openPage: () => void;
  /** Its row's press, its → and ←, and its → into its first Mate (`ProjectGroupRow`). */
  press?: () => void;
  toggle?: () => void;
  into?: () => void;
}

/** A project's verbs as its rows hold them: one function each, for as long as it is drawn. */
interface ProjectRefs {
  readonly out: () => void;
  readonly drag: (event: ReactPointerEvent<HTMLElement>) => void;
  /** The project's own page. */
  readonly openPage: () => void;
  readonly press: () => void;
  readonly toggle: () => void;
  readonly into: () => void;
}

/** What a project's rows were last handed, kept while it reads the same. */
interface ProjectShared {
  readonly review: ProjectReviewData | undefined;
  readonly sites: ProjectSitesInput | undefined;
  /** Its Automation row's Mates, the same while what they say holds. */
  readonly automation: ReadonlyArray<AutomationRowMate>;
}

const DrawnTree = memo(SidebarZeropsTreeView) as typeof SidebarZeropsTreeView;

/** The menu's tree over the draw its sidebar read (`menuDraw`). */
export function SidebarMenuTree<T extends RosterCandidate>(props: SidebarZeropsTreeProps<T>) {
  return <DrawnTree {...props} />;
}

/** The preview and standalone menus have no sidebar to supply the draw. */
export function SidebarZeropsTree<T extends RosterCandidate>({
  candidates,
  complete,
  reading = false,
  ...props
}: Omit<SidebarZeropsTreeProps<T>, "draw"> & {
  readonly candidates: ReadonlyArray<T>;
  readonly complete: boolean;
  readonly reading?: boolean;
}) {
  const menu = useAtomValue(menuTreeAtom);
  const draw = menuDraw(menu, {
    candidates,
    complete,
    reading,
    activeProjectId: props.activeProjectId ?? null,
  });
  return <SidebarMenuTree {...props} draw={draw} />;
}

const NO_MATE_ROWS = Atom.make<ReturnType<typeof orgMateRows.derive>>({});

const NO_MATE_ORDER = Atom.make<ReturnType<typeof orgMateOrder.derive>>(undefined);
const NO_WORK_MARKS = Atom.make<Readonly<Record<string, MateWorkMark>>>({});

function SidebarZeropsTreeView<T extends RosterCandidate>({
  draw,
  onSelect,
  getComing,
  onOpenComing,
  onBrowseProjects,
  newProjectDoor = NO_DOOR,
  onNewProject,
  onOpenGroup,
  activeProjectId,
  activeSettings,
  activeProjectResolving = false,
  activeConversation,
  getActivity,
  keyedReadings = false,
  getConversationsRead,
  getOwner,
  getFlow,
  getApplicationFlow,
  getPlaceLine,
  getProjectSites,
  hold = false,
  onNoticeAct,
  className,
  timestampFormat = "locale",
  getMateActions,
  getMateMenu,
  getBirth,
  stoppedCreations = [],
  shown,
  scope = "everyone",
  onShowPlatformProjects,
  onShowEveryone,
}: SidebarZeropsTreeProps<T>) {
  const { menu, candidates, complete, notice, platformOnly, showPlatformProjects } = draw;
  const structureView = useAtomValue(shownHqListNavigationAtom);
  const rowsOrgId = useAtomValue(hqNavigationAtom, (navigation) => navigation.orgId);
  const identities = useAtomValue(shownHqMateIdentitiesAtom);
  const accountOrgId = useAccountOrgId();
  // Whose each Mate is, as HQ says it (invariant 11).
  const mine = useMineMates();
  // The rail counts the same pending members this draw places under each project.
  const comingByGroup: Record<string, ReadonlyArray<ZeropsGroupPendingMember>> = {};
  const lendComing = useAtomSet(menuComingMatesAtom);
  useLayoutEffect(() => {
    lendComing(comingByGroup);
  });
  useLayoutEffect(() => () => lendComing({}), [lendComing]);
  const person = useHqPersonNames(accountOrgId ?? undefined);
  const readerId = useZeropsSessionOptional()?.user?.id;
  const changeNow = useNowMs(
    candidates.some((item) => changeUsesClock(item.project.hq?.mate?.work)),
  );
  const { items: needsItems, releases: releasesWaiting } = useNeedsYou();
  const needsByMate = useNeedsYouByMate();
  // A Mate's changes that wait on the reader's review (`needsYou.byMate`'s `changes`).
  const inReview = (item: { readonly project: { readonly id: string } }) =>
    needsByMate[item.project.id]?.changes.length ?? 0;
  const needsByApp = useMemo(() => {
    const apps = new Map<string, Array<Extract<NeedsYouItem, { appId: string }>>>();
    for (const item of needsItems) {
      if (!("appId" in item)) continue;
      const current = apps.get(item.appId);
      if (current === undefined) apps.set(item.appId, [item]);
      else current.push(item);
    }
    return apps;
  }, [needsItems]);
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
        member.kind === "mate" && member.placement === null ? [comingMember(member)] : [],
      ),
    ]),
  );
  const stoppedByKey = new Map<string, StoppedCreation>();
  for (const stopped of stoppedCreations) {
    const pending = comingIn.get(stopped.groupId);
    if (pending === undefined) continue;
    const key = memberKeyOf(stopped.member);
    const recorded = menu.groups
      .find((group) => group.id === stopped.groupId)
      ?.members.find((member) => member.key === key);
    if (recorded !== undefined && (recorded.projectId !== null || !stopped.mayStartOver)) continue;
    stoppedByKey.set(key, stopped);
    if (!pending.some((member) => memberKeyOf(member) === key)) pending.push(stopped.member);
  }
  const settingsMember =
    activeSettings?.mateKey === undefined
      ? undefined
      : menu.groups
          .find((group) => group.id === activeSettings.groupId)
          ?.members.find(
            (member) => member.key === activeSettings.mateKey && member.kind === "mate",
          );
  const selectedMate = settingsMember?.projectId ?? settingsMember?.key ?? activeProjectId;
  const ungroupedComing = menu.ungrouped.flatMap((member) =>
    member.placement === null ? [comingMember(member)] : [],
  );
  // A listed Mate's key is its member's in the tree (`menuMateKeys`): its birth's while HQ holds
  // one, else its project's — the key its row had while HQ was making it.
  const memberKeys = menuMateKeys(menu);
  // The automated Mates (HQ's mark on each member) stand in their project's Automation row, never
  // as rows of their own: each by its project and by its key, so one still being made is found too.
  const automatedIds = new Set(
    menu.groups.flatMap((group) =>
      group.members.flatMap((member) =>
        member.kind === "mate" && member.automated
          ? [member.key, ...(member.projectId === null ? [] : [member.projectId])]
          : [],
      ),
    ),
  );
  const mateKeyOf = (item: T): string => memberKeys.get(item.project.id) ?? item.project.id;
  const mateFacts = useProjection(orgMateRows, accountOrgId, NO_MATE_ROWS);
  // Which listed projects are Mates: their rows' word (`mateRow.mate`), as every Mates list says it.
  const hasMate = useCallback(
    (candidate: T) => mateFacts[candidate.project.id]?.mate === true,
    [mateFacts],
  );
  // Each application's Mates in the order its lists draw them, its Mates tab's too.
  const appMateOrder = useProjection(orgMateOrder, accountOrgId, NO_MATE_ORDER);
  // Whether each Mate's selected Work failed, as its card stands it: its row's dot says no other.
  const workMarks = useProjection(mateWorkMarks, accountOrgId, NO_WORK_MARKS);
  // The Platform projects' rows moving under their line, as a project's Mates under its row.
  const [platformMotion, setPlatformMotion] = useState<ProjectFoldMotion | undefined>(undefined);
  const projectFolds = useMenuFolds((state) => state.folds);
  const foldProject = useMenuFolds((state) => state.fold);
  const activeGroupId = groupIdOf(candidates, mateFacts, activeProjectId, menu);
  const [seenGroupId, setSeenGroupId] = useState<string | undefined>(undefined);
  // The projects the last paint drew folded, each with the conversation open then.
  const paintedFolded = useRef<ReadonlyMap<string, string | null>>(new Map());
  const drawingFolded = new Map<string, string | null>();
  // Same preference the menu's order press and Settings write
  // (`projectOrderPreference.ts`) — read here too so the surfaces stay
  // in step without either one owning the other. In *Custom* the headings
  // can be dragged. Alt+Shift+arrows move the focused project in any order.
  const projectOrder = useProjectOrder();
  // Only the Mates whose row says they wait on the viewer wait on them (`mateRow.actsForViewer`).
  const waitsOnViewer = useCallback(
    (projectId: string) => mateFacts[projectId]?.actsForViewer === true,
    [mateFacts],
  );
  // Every listed Mate's crew, read once for the whole menu (`useCrewRows`): what a project's row
  // reads of its Mates, their faces and its lead. A Mate's own row reads its own, the same facts
  // by the same digest (`useMateFaceLine`).
  const crewMates = useMemo(
    () =>
      candidates.filter(hasMate).map((item) => ({
        projectId: item.project.id,
        mine: waitsOnViewer(item.project.id),
        name: rowName(mateFacts, item.project.id),
      })),
    [candidates, hasMate, waitsOnViewer, mateFacts],
  );
  const crewRows = useCrewRows(crewMates);
  // What each project's rows are handed (`ProjectRefs`): the same functions from draw to draw,
  // reading the newest draw's closures, and the same review and places while what they say holds.
  const projectLatest = useRef(new Map<string, ProjectLatest>()).current;
  const projectRefs = useRef(new Map<string, ProjectRefs>()).current;
  const projectShared = useRef(new Map<string, ProjectShared>()).current;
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
      openPage: () => {
        latest()?.openPage();
      },
      press: () => {
        latest()?.press?.();
      },
      toggle: () => {
        latest()?.toggle?.();
      },
      into: () => {
        latest()?.into?.();
      },
    };
    projectRefs.set(id, made);
    return made;
  };
  const codeStandings = useCodeStandings();
  const navigate = useNavigate();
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
    // Open the new active project before paint, then let its Mate's row take the scroll.
    // If the menu already drew it folded before the Mate arrived, its heading marks the Mate.
    if (seenGroupId !== activeGroupId) {
      setSeenGroupId(activeGroupId);
      if (
        activeGroupId !== undefined &&
        projectFolded(projectFolds, activeGroupId) &&
        opensOpenProject({
          groupId: activeGroupId,
          paintedFolded: paintedFolded.current.get(activeGroupId),
          conversation,
        })
      ) {
        foldProject(activeGroupId, true);
        return;
      }
    }
    paintedFolded.current = drawingFolded;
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
      // An automated Mate's conversation: its project's Automation row.
      automationRowOf(tree, next.reveal) ??
      (activeGroupId !== undefined && drawingFolded.has(activeGroupId)
        ? tree?.querySelector<HTMLElement>(
            `[data-zerops-group="${CSS.escape(activeGroupId)}"] [data-zerops-row]`,
          )
        : null);
    if (row == null) return;
    shownActiveRef.current = { conversation, shown: next.reveal, owed: false, reload: false };
    const still = next.instant || prefersReducedMotion();
    if (next.instant) {
      row.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
      return;
    }
    // A slide waits for the frame the open paints: scrolled from here, the menu would lay out
    // the whole open's commit again inside the press's own task.
    // The effect runs at every draw, so a later draw must not cancel it: the row's own
    // presence decides.
    requestAnimationFrame(() => {
      if (row.isConnected)
        row.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
    });
  });
  // Each Mate's face, as its own row wears it (`useMateFaceViews`): the cluster's and the jump box's.
  const mateFaceOf = useMateFaceViews();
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
  // The header's waiting faces ask to show a Mate (`sidebarReveal.ts`). Its
  // project opens, then, on the draw that sets off, its row takes the focus
  // and flashes once where it stands (`landingAfterDraw`).
  const revealing = useSidebarReveal((state) => state.revealing);
  const focusAfterDraw = useRef<PendingLanding<string> | null>(null);
  // The Mates in the order drawn — collapsed projects included — for the
  // header's "next one that waits", and everything the jump box finds here;
  // written after each render, not during it.
  const mateOrder = useRef<ReadonlyArray<string>>([]);
  const jumpIndex = useRef<SidebarMenuIndex | null>(null);
  // While the pointer is over the list, a project's Mates keep the places they were drawn in
  // (`heldOrder`): a press lands on the row it was aimed at. The order they wait for is drawn once
  // the pointer leaves.
  const pointerOver = useRef(false);
  const drawnOrders = useRef(new Map<string, ReadonlyArray<string>>());
  const orderWaits = useRef(false);
  const [, drawWaitingOrder] = useState(0);
  // Over the list is what its own boxes hold. A row's menu is the list's own but drawn
  // elsewhere: closed by a click outside, the list never hears the pointer leave.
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
  // The Mate a reveal lands on, new for every ask: its row is built wherever it stands.
  const [landing, setLanding] = useState<{ readonly projectId: string } | null>(null);
  useEffect(() => {
    // Another menu's ask is not this one's to answer.
    if (
      revealing === null ||
      !candidates.some((candidate) => candidate.project.id === revealing.projectId)
    )
      return;
    const { projectId, seq } = revealing;
    useSidebarReveal.getState().answerReveal(seq);
    const groupId = groupIdOf(candidates, mateFacts, projectId, menu);
    if (groupId !== undefined) {
      foldProject(groupId, true);
    }
    focusAfterDraw.current = { target: projectId, drawn: false };
    setLanding({ projectId });
  }, [menu, candidates, mateFacts, revealing, foldProject]);
  useEffect(() => {
    const { land, next } = landingAfterDraw(focusAfterDraw.current);
    focusAfterDraw.current = next;
    if (land === undefined) return;
    const row = revealedMateRow(treeRef.current, land) ?? automationRowOf(treeRef.current, land);
    if (row === null) return;
    focusOnceFree(row, () => {
      row.scrollIntoView({ block: "nearest" });
      flashOnce(row);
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
  // Until the rows below are drawn, the jump box has no menu to find in.
  jumpIndex.current = null;

  if (draw.word === "loading") return <MenuSkeleton className={className} />;
  if (draw.word === "not-known") {
    if (notice !== null)
      return <ListingNotice className={className} notice={notice} onAct={onNoticeAct} />;
    return null;
  }
  // Its rows wait in the loading rows' place while the menu holds them (`hold`).
  if (hold) return <MenuSkeleton className={className} />;
  // A whole list that draws no Mate: what its place offers, or nothing (`menuEmptyOffer`), and the
  // next load's loading rows stand in for none.
  if (draw.word !== "rows") {
    if (rowsOrgId !== null) rememberMenuRows(rowsOrgId, 0);
    jumpIndex.current = EMPTY_JUMP_INDEX;
    return (
      <SidebarEmptyPlace
        className={className}
        offer={menuEmptyOffer({ reason: draw.word, state: menu.state, door: newProjectDoor })}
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
    ungroupedPending: ungroupedComing,
  };
  const byActivity = projectOrder.order === "activity";
  // A project stands at the latest moment its listed Mates' rows show (`mateRow.moment`; Mine /
  // Everyone), a Mate HQ is making from its making's start: under *Mine* a colleague's Mate,
  // hidden, never moves it.
  const ranking = byActivity
    ? activityRanking(tree, (item) =>
        shown?.(item) === false ? undefined : mateFacts[item.project.id]?.moment,
      )
    : [];
  const view = byActivity ? inActivityOrder(tree, ranking) : tree;
  // The Mates in no project stand by the same ranking, those being made among them (`inPlace`
  // holds them still under the pointer, as it does the projects).
  const activityPlace = activityPlaces(ranking);
  // One list in the person's order, and none rests apart as an "other" (the owner, 2026-10-11, of
  // the "other projects" fold: "I'd get rid of" it). The overview's cards stand in the same order.
  // A project moves for its work only where the person chose *Last activity*, and not while the
  // pointer is over the list: there the projects hold still like a project's Mates (`inPlace`).
  const listedGroups = view.groups.map((entry) => {
    const environments = entry.environments.flatMap(({ item, role }) =>
      item === undefined ? [] : [{ item, role }],
    );
    const mates =
      environments.filter(({ item }) => hasMate(item) && (shown?.(item) ?? true)).length +
      entry.group.pending.filter((member) => member.kind === "mate").length;
    const held =
      environments.some(({ item }) => hasMate(item)) ||
      entry.group.pending.some((member) => member.kind === "mate");
    const active = activeSettings?.groupId === entry.group.groupId;
    return {
      ...entry,
      key: entry.group.groupId,
      environments,
      stands: projectShownInScope(scope, { mates, held, active }),
    };
  });
  if (!byActivity) drawnOrders.current.delete(PROJECTS_LIST);
  const ordered = byActivity ? inPlace(PROJECTS_LIST, listedGroups) : listedGroups;
  // Every project in the menu's order, those the scope leaves out among them: what a move writes
  // as the Custom order, so a project hidden under *Mine* keeps its place for *Everyone*.
  const projectOrderNow = ordered.map(({ group }) => group.groupId);
  rememberMenuProjectOrder(projectOrderNow);
  // Under *Mine* a project stands only for a Mate it lists or one being made in it: one holding
  // only colleagues' Mates, or none, is absent rather than an empty row.
  const groups = ordered.filter((entry) => entry.stands);
  const onScreen = groups.map(({ group }) => group.groupId);
  /** A Mate's face: its tint, and the shape its person picked or that tint's own. */
  const faceOf = (project: ZeropsCandidate["project"]) => {
    const identity = identities[project.id];
    if (identity !== undefined) return { tint: identity.tint, shape: identity.shape };
    // Before HQ records it: the face picked at its Add, as its open birth keeps it.
    const picked = birthFaceOf(structureView.structure, project.id);
    if (picked !== undefined) return picked;
    return rowFace(mateFacts, project.id);
  };

  // What the jump box finds, gathered as each project is read (`indexSection`):
  // data only, in the menu's own order — what the box does with a find is its
  // own.
  const jumpMates: JumpMate[] = [];
  const jumpProjects: JumpProject[] = [];
  const jumpStops: JumpStop[] = [];
  const indexSection = (input: {
    readonly id: string;
    readonly group: CanonicalGroup | undefined;
    readonly groupName: string | undefined;
    readonly mateEntries: ReadonlyArray<Entry<T>>;
    /** Its production and stages, each as the chip and its menu say it. */
    readonly stops: ReadonlyArray<JumpStop>;
  }) => {
    const { id, group, groupName, mateEntries } = input;
    if (group !== undefined) {
      jumpProjects.push({ groupId: id, name: group.name, mates: mateEntries.length });
    }
    for (const { item } of mateEntries) {
      const name = rowName(mateFacts, item.project.id);
      const activity = getActivity?.(item);
      // What the box asks of its face again with what it does now (`withLiveMates`).
      const faceAsk = {
        candidate: item,
        coming: getComing?.(item),
        reviewWaits: inReview(item) > 0,
      };
      const faceView = mateFaceOf({ ...faceAsk, activity });
      jumpMates.push(
        jumpMateOf({
          projectId: item.project.id,
          name,
          ...faceOf(item.project),
          face: faceView.view.face,
          free: faceView.free,
          faceAsk,
          projectName: groupName,
          environmentId: item.environmentId,
          owner: getOwner?.(item),
          connected: mateFacts[item.project.id]?.up === true,
          activity,
        }),
      );
    }
    jumpStops.push(...input.stops);
  };

  /**
   * A project as the menu's unit (the owner, 2026-10-12: "the unit would be project, but one mate =
   * project would look like a mate named with project and name and when more it would be project
   * and it would expand instead of going to detail"): one Mate is its row, "Project · Mate";
   * several are one row with their faces together, open under it once pressed; none, the project
   * alone. Its places, its changes and its release ride its row.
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
    // Its automated Mates stand in its Automation row, whoever the viewer asked to see: they are
    // nobody's.
    const automatedEntries = everyMate.filter(({ item }) => automatedIds.has(item.project.id));
    // Whose Mates people talk to the viewer asked to see (Mine / Everyone).
    const mateEntries = everyMate.filter(
      ({ item }) => !automatedIds.has(item.project.id) && (shown?.(item) ?? true),
    );
    // Its Mates being created — the viewer's own — after their listed ones: the listing holds none yet.
    const everyComing = (group === undefined ? ungroupedComing : group.pending).filter(
      (member) => member.kind === "mate",
    );
    if (group !== undefined && everyComing.length > 0) comingByGroup[id] = everyComing;
    const comingAutomated = everyComing.filter(
      (member) => automatedIds.has(memberKeyOf(member)) || automatedIds.has(member.projectId),
    );
    const coming = everyComing.filter((member) => !comingAutomated.includes(member));
    const mateCount = mateEntries.length + coming.length;
    if (mateCount === 0 && group === undefined) return null;
    const automationOpen = activeSettings?.groupId === id && activeSettings.automation === true;
    const projectSelected =
      activeSettings?.groupId === id && activeSettings.mateKey === undefined && !automationOpen;
    // The one derivation the projects page draws from too (`groupFlow.ts`), fed through the page's
    // own input (`groupFlowInputOf`): read once here, so what this row says of the project's
    // changes and places can never disagree with what the page says of the same project.
    //
    // Read whether or not HQ is: what a stop runs, and whether it serves, is the platform's
    // answer, and the places say that much either way.
    const projectFlow: GroupFlow = groupFlow(
      groupFlowInputOf({
        groupId: id,
        members: groupMemberFactsOf(
          entries,
          (item) => getActivity?.(item),
          (item) => getConversationsRead?.(item) === true,
          (projectId) => mateFacts[projectId],
        ),
        flow: getApplicationFlow?.(id) ?? UNREAD_APPLICATION_FLOW,
        pending: group?.pending ?? [],
      }),
    );
    // Production and its stages are the project's places: what goes wrong with them rises to its
    // row (`ProjectSites`, `projectSites`), and its Overview lists them with their addresses.
    const productionStop =
      "stop" in projectFlow.production ? projectFlow.production.stop : undefined;
    // A place's state and line are one answer (`placeLine`): the menu's chips and its jump box
    // read it as Places, Overview and the place page do.
    const placeLine = getPlaceLine?.(id);
    const placeOf = (stop: GroupFlowStop) => placeLine?.places[stop.id];
    const stopName = (stop: GroupFlowStop) => placeOf(stop)?.name ?? stop.name;
    const stages = projectFlow.stages.map((stop) => ({ name: stopName(stop), stop }));
    // Where each stop is and how its releases went is HQ's word, as last read (`hqLink`).
    const prodChip = group === undefined ? undefined : placeLine?.production;
    const stageChipDrawn = group === undefined ? undefined : placeLine?.stages;
    // Each stage as a place of its own says it: its dot and words in the jump box.
    const stageChips = stages.map(({ stop }) => placeOf(stop)?.chip);
    const projectName = groupName ?? group?.name ?? "";
    // Nobody read what it runs yet: no version is named, nor a state said.
    const unread = (stopId: string) =>
      placeLine?.places[stopId]?.serving === "unknown" &&
      placeLine.places[stopId].chip === undefined;
    const ranBy = (stopId: string) => placeLine?.places[stopId]?.version ?? "";
    const unreadStop = (projectId: string, title: string): JumpStop => ({
      projectId,
      groupId: id,
      title,
      projectName,
      line: "",
      unread: true,
      dot: "off",
      word: title,
    });
    // The jump box finds each place, by its name under its project and by the project's, with the
    // dot and words its section gives it.
    const jumpStopsHere: ReadonlyArray<JumpStop> = [
      ...(stageChipDrawn === undefined && !stages.some(({ stop }) => unread(stop.id))
        ? []
        : stages.map(({ stop, name }, index) => {
            if (unread(stop.id)) return unreadStop(stop.id, environmentTitle("stage", name));
            const own = stageChips[index];
            return {
              projectId: stop.id,
              groupId: id,
              title: environmentTitle("stage", name),
              projectName,
              line: ranBy(stop.id),
              unread: placeOf(stop)?.versionRead === false,
              dot:
                own === undefined
                  ? stop.lacks === undefined
                    ? STOP_DOT[stop.state]
                    : stop.lacks.restarting
                      ? "spinner"
                      : "attention"
                  : chipDot(own),
              word: own === undefined ? `Stage ${ranBy(stop.id)}`.trim() : chipWords(own),
            };
          })),
      ...(productionStop === undefined
        ? []
        : unread(productionStop.id)
          ? [
              unreadStop(
                productionStop.id,
                environmentTitle("production", stopName(productionStop)),
              ),
            ]
          : prodChip === undefined
            ? []
            : [
                {
                  projectId: productionStop.id,
                  groupId: id,
                  title: environmentTitle("production", stopName(productionStop)),
                  projectName,
                  line: ranBy(productionStop.id),
                  unread: placeOf(productionStop)?.versionRead === false,
                  dot: chipDot(prodChip),
                  word: chipWords(prodChip),
                },
              ]),
    ];
    // Its Mates in the order its open rows stand (`groupMateOrder`): as its Mates tab lists them,
    // the latest moment its row shows first (`orgMateOrder`).
    const members = everyMate.map(({ item }) => ({
      projectId: item.project.id,
      owner: getOwner?.(item),
      name: rowName(mateFacts, item.project.id),
      item,
    }));
    const everyOrdered = groupMateOrder(
      members,
      group === undefined ? undefined : appMateOrder?.[group.groupId],
    );
    const shownIds = new Set(mateEntries.map(({ item }) => item.project.id));
    const ordered = everyOrdered.filter(({ projectId }) => shownIds.has(projectId));
    const kind = projectRowKind({ listed: mateEntries.length, coming: coming.length });
    // A group's fold, from its row's press or its keys: its Mates unfold under it or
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
      foldProject(id, opening);
      setFolds((moving) => new Map(moving).set(id, opening ? "opening" : "closing"));
    };
    const shownMates = new Map(ordered.map(({ item, projectId }) => [projectId, item]));
    const appWaits = needsByApp.get(id) ?? [];
    const standings = applicationChangeStandings(flow?.changeStandings) ?? [];
    const changesByMate = new Map<string, HqNavigationChange[]>();
    for (const standing of standings) {
      const projectId = standing.mateProjectId;
      if (!shownMates.has(projectId)) continue;
      const mateChanges = changesByMate.get(projectId);
      if (mateChanges === undefined) changesByMate.set(projectId, [standing]);
      else mateChanges.push(standing);
    }
    const reviewWaits = (item: T) => inReview(item) > 0;
    indexSection({
      id,
      group,
      groupName,
      // Its automated Mates are found as before: each keeps its own conversation and page.
      mateEntries: [
        ...mateEntries,
        ...automatedEntries.filter(({ item }) => shown?.(item) ?? true),
      ],
      stops: jumpStopsHere,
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
            // HQ closes the release while one is on its way, so the mark goes with it.
            release: flow?.releaseWaits,
            releaseNeedsYou: releasesWaiting.includes(id),
          });
    const sitesRead = group === undefined ? undefined : getProjectSites?.(id);
    const sites: ProjectSitesInput | undefined =
      sitesRead === undefined
        ? undefined
        : held?.sites?.sites === sitesRead
          ? held.sites
          : { groupId: id, sites: sitesRead };
    // Its Automation row: its automated Mates as HQ says them, those being made after them
    // (`automationRowReading`), and whether HQ's navigation names a source that feeds it.
    const automation: ReadonlyArray<AutomationRowMate> = shareEqual(held?.automation, [
      ...automatedEntries.map(({ item }) =>
        listedAutomationMate({
          projectId: item.project.id,
          name: rowName(mateFacts, item.project.id),
          ...faceOf(item.project),
          mate: item.project.hq?.mate,
          asksReader: (needsByMate[item.project.id]?.count ?? 0) > 0,
        }),
      ),
      ...comingAutomated.map((member) => {
        const tint = member.face?.tint ?? "slate";
        return comingAutomationMate({
          projectId: member.projectId,
          name: member.name,
          tint,
          shape: member.face?.shape ?? MATE_SHAPE_OF_TINT[tint],
          failed: comingStopped(
            member,
            member.intent === undefined ? undefined : getBirth?.(member.intent),
          ),
        });
      }),
    ]);
    projectShared.set(id, { review, sites, automation });
    const fed = structure?.apps.find((app) => app.id === id)?.intake != null;
    const automationStands = group !== undefined && (automation.length > 0 || fed);
    // Its page open, or one of its Mates' conversations or pages: the row is the selected one.
    const automationCurrent =
      automationStands &&
      (automationOpen ||
        automation.some((mate) => mate.projectId === selectedMate) ||
        comingAutomated.some((member) => memberKeyOf(member) === selectedMate));
    if (automationCurrent) bandKey = automationRowKey(id);
    const automationRow = !automationStands ? null : (
      <SidebarAutomationRow
        current={automationCurrent}
        fed={fed}
        groupId={id}
        key={automationRowKey(id)}
        keys={mateKeys}
        mates={automation}
        onOut={refs.out}
        timestampFormat={timestampFormat}
      />
    );
    // One Mate's row, as its project's (solo), under its open group (kid), or in no project.
    // The Work asks of the reader as Needs you holds them for this application.
    const workAsks = Object.fromEntries(
      appWaits.flatMap((item) => (item.kind === "work" ? [[item.sourceKey, item.ask]] : [])),
    );
    const standingOf = (item: T) =>
      currentWorkLine(item.project.hq?.mate, changesByMate.get(item.project.id) ?? [], workAsks, {
        mateName: rowName(mateFacts, item.project.id),
        person,
        projectId: item.project.id,
        mark: workMarks[item.project.id],
        userId: readerId,
        now: changeNow,
      });
    const drawMateRow = (item: T, at: "solo" | "kid" | "alone") => {
      const mateKey = mateKeyOf(item);
      const projectId = item.project.id;
      const active = projectId === selectedMate || (at === "solo" && projectSelected);
      const number = numbers.get(item.project.id);
      const change = standingOf(item);
      workCounts.set(projectId, change?.count?.count ?? 0);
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
            ahead={active || landing?.projectId === projectId}
            name={rowName(mateFacts, projectId)}
            keyedReadings={keyedReadings}
            actions={getMateActions?.(item, getActivity?.(item))}
            active={active}
            activity={keyedReadings ? undefined : getActivity?.(item)}
            candidate={item}
            change={change}
            coming={getComing?.(item)}
            conversationsRead={getConversationsRead?.(item) === true}
            keys={mateKeys}
            kid={at === "kid"}
            number={number !== undefined && number <= 9 ? number : undefined}
            numbers={numbersShown}
            onDragStart={at === "solo" && dragOf !== undefined ? refs.drag : undefined}
            onOut={at === "kid" ? refs.out : undefined}
            onSelect={onSelect}
            owner={keyedReadings ? undefined : getOwner?.(item)}
            project={at === "solo" ? projectName : undefined}
            projectGroupId={at === "solo" ? id : undefined}
            onOpenProjectPage={at === "solo" ? refs.openPage : undefined}
            settingsGroupId={group !== undefined && memberKeys.has(projectId) ? id : undefined}
            mateKey={mateKey}
            reviewWaits={reviewWaits(item)}
            sites={at === "solo" ? sites : undefined}
            timestampFormat={timestampFormat}
            {...faceOf(item.project)}
          />
        </MateUnit>
      );
    };
    const comingRow = (member: ZeropsGroupPendingMember, at: "solo" | "kid" | "alone") => {
      const stopped = stoppedByKey.get(memberKeyOf(member));
      const active =
        member.projectId === selectedMate ||
        memberKeyOf(member) === selectedMate ||
        (at === "solo" && projectSelected);
      return (
        // Keyed by its birth: the row stays the same row while its project's id replaces the
        // birth's own, and once its Mate's row stands in its place.
        <MateUnit
          active={active}
          key={memberKeyOf(member)}
          kid={at === "kid"}
          projectId={member.projectId}
        >
          <SidebarComingMateRow
            active={active}
            shared={member.intent === undefined ? undefined : getBirth?.(member.intent)}
            coming={member}
            kid={at === "kid"}
            name={member.name}
            onOpen={onOpenComing}
            settingsGroupId={group?.groupId}
            stopped={stopped}
            keys={mateKeys}
            onOut={at === "kid" ? refs.out : undefined}
            project={
              at === "solo"
                ? {
                    groupId: id,
                    name: projectName,
                    sites,
                    onOpenPage: refs.openPage,
                    onDragStart: dragOf === undefined ? undefined : refs.drag,
                  }
                : undefined
            }
          />
        </MateUnit>
      );
    };
    // Every Mate of its, as "the next one that waits" walks them: in its rows' order, the ones
    // being created after its listed ones, as its rows draw them.
    const order = [
      ...ordered.map((entry) => entry.projectId),
      ...coming.map((member) => member.projectId),
      // Its automated Mates where its Automation row stands: a reveal lands on that row.
      ...automation.map((mate) => mate.projectId),
    ];

    if (group === undefined) {
      // Mates in no project: each its own row, its name alone, numbered and walked as drawn; those
      // HQ is making after them, but under *Last activity* all by the ranking (`activityPlace`).
      const rows = inPlace(
        id,
        [
          ...ordered.map(({ item }) => ({
            key: mateKeyOf(item),
            mate: item.project.id as string | undefined,
            place: activityPlace(item.project.id),
            draw: () => drawMateRow(item, "alone"),
          })),
          ...coming.map((member) => ({
            key: memberKeyOf(member),
            mate: undefined,
            place: activityPlace(member.projectId),
            draw: () => comingRow(member, "alone"),
          })),
        ].sort((left, right) => left.place - right.place),
      );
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
      const born = coming[0];
      if (projectSelected) bandKey = only?.projectId ?? born?.projectId;
      return {
        drawn: only === undefined ? [] : [only.projectId],
        order,
        folds: false,
        render: () => (
          <RowMarksScope review={review}>
            {only !== undefined
              ? drawMateRow(only.item, "solo")
              : born === undefined
                ? null
                : comingRow(born, "solo")}
            {automationRow}
          </RowMarksScope>
        ),
      };
    }
    if (kind === "bare") {
      const empty = everyMate.length === 0;
      if (projectSelected) bandKey = `group:${id}`;
      return {
        drawn: [],
        order,
        folds: false,
        render: () => (
          <RowMarksScope review={review}>
            <SeenProjectRow ahead={projectSelected} groupId={id} name={projectName}>
              <ProjectBareRow
                current={projectSelected}
                groupId={id}
                keys={mateKeys}
                line={
                  codeStandingLine(codeStandings(id).standing)?.words ??
                  (empty ? "No Mate yet" : undefined)
                }
                name={projectName}
                onDragStart={dragOf}
                onOpen={() => {
                  if (empty && codeStandings(id).offers.review)
                    void navigate({
                      to: "/projects/$projectKey/delete",
                      params: { projectKey: id },
                      search: {},
                    });
                  else refs.openPage();
                }}
                onOpenPage={refs.openPage}
                sites={sites}
              />
            </SeenProjectRow>
            {automationRow}
          </RowMarksScope>
        ),
      };
    }
    // A group: its row, then its Mates under it while it stands open.
    const open = !collapsed.has(id);
    const fold = folds.get(id);
    if (!open) drawingFolded.set(id, activeConversation ?? null);
    // Its Mates people talk to lead its row, and an automated one while it asks the reader: folded,
    // the project shows it as it did when every Mate was a row.
    const leadPool = [
      ...ordered,
      ...automatedEntries
        .filter(({ item }) => (needsByMate[item.project.id]?.count ?? 0) > 0)
        .map(({ item }) => ({
          projectId: item.project.id,
          name: rowName(mateFacts, item.project.id),
          item,
        })),
    ];
    const faceViews = new Map(
      leadPool.map(({ item }) => [
        item.project.id,
        mateFaceOf({
          candidate: item,
          activity: getActivity?.(item),
          coming: getComing?.(item),
          reviewWaits: reviewWaits(item),
          crew: crewRows.get(item.project.id),
        }),
      ]),
    );
    const readings = leadPool.map(({ item }) =>
      leadReading({
        projectId: item.project.id,
        // Its own run, else a crew's at work: as its row's clock reads them (`mateRunOf`).
        activity: mateRunOf(faceViews.get(item.project.id)!.view),
        moment: mateFacts[item.project.id]?.moment,
        waits: needsByMate[item.project.id]?.count ?? 0,
        freeAutomated: mateAutomation(item.project.hq?.mate)?.task === null,
      }),
    );
    const { lead } = groupLead(readings);
    const leadEntry = leadPool.find((entry) => entry.projectId === lead);
    const leadStanding = leadEntry === undefined ? undefined : standingOf(leadEntry.item);
    const cluster = clusterFaces(
      [...leadPool.map((entry) => entry.projectId), ...coming.map((member) => member.projectId)],
      lead,
    );
    const birthNeedsAttention = (member: ZeropsGroupPendingMember) =>
      comingStopped(member, member.intent === undefined ? undefined : getBirth?.(member.intent));
    const faces: ReadonlyArray<ClusterFace> = cluster.shown.flatMap((projectId) => {
      const entry = leadPool.find((candidate) => candidate.projectId === projectId);
      if (entry === undefined) {
        const member = coming.find((candidate) => candidate.projectId === projectId);
        if (member === undefined) return [];
        const tint = member.face?.tint ?? "slate";
        return [
          {
            projectId,
            name: member.name,
            tint,
            shape: member.face?.shape ?? MATE_SHAPE_OF_TINT[tint],
            state: mateBirthFace(birthNeedsAttention(member)),
            known: true,
            badge: null,
          },
        ];
      }
      const { item } = entry;
      const { view, known } = faceViews.get(projectId)!;
      const owner = getOwner?.(item);
      return [
        {
          projectId,
          name: entry.name,
          ...faceOf(item.project),
          state: view.face,
          known,
          badge:
            owner === undefined || owner.isViewer
              ? null
              : ownerBadge({ kind: "person", mark: ownerMark(owner) }, false),
        },
      ];
    });
    const current =
      projectSelected ||
      (!open && automationCurrent) ||
      groupHoldsCurrent({
        open,
        mates: [...ordered.map((entry) => entry.projectId), ...coming.map((m) => m.projectId)],
        active: selectedMate ?? undefined,
      });
    if (current) bandKey = `group:${id}`;
    // Its row's verbs read this draw's closures through `refs`: the memoised row keeps them.
    const latest = projectLatest.get(id);
    if (latest !== undefined) {
      latest.into = () => {
        treeRef.current
          ?.querySelector<HTMLElement>(
            `[data-zerops-group="${CSS.escape(id)}"] [data-zerops-kids] [data-zerops-row]`,
          )
          ?.focus();
      };
      latest.press = () => {
        const press = groupRowPress({
          open,
          mine: viewerMates(ordered, mine, coming),
          current,
        });
        toggle(press.open);
        if (press.select === undefined) return;
        const chosen = ordered.find((entry) => entry.projectId === press.select);
        if (chosen === undefined) return;
        slideSelectedBandTo(chosen.projectId);
        // Its conversation is drawn once the press's frame, the band setting off, is painted.
        afterPaint(() => onSelect(chosen.item));
      };
      latest.toggle = () => {
        toggle(!open);
      };
    }
    const row = (
      <SeenProjectRow ahead={current} groupId={id} name={projectName} open={open}>
        <ProjectGroupRow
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
                  coming: getComing?.(leadEntry.item),
                  conversationsRead: getConversationsRead?.(leadEntry.item) === true,
                  owner: keyedReadings ? undefined : getOwner?.(leadEntry.item),
                  reviewWaits: reviewWaits(leadEntry.item),
                  change: leadStanding,
                  tint: faceOf(leadEntry.item.project).tint,
                  allStopped:
                    coming.length === 0 &&
                    ordered.every((entry) => faceViews.get(entry.projectId)?.word === "stopped"),
                }
          }
          mateIds={ordered.map((entry) => entry.projectId)}
          mates={mateCount}
          more={cluster.more}
          works={!open && readings.some((reading) => reading.working)}
          name={projectName}
          pendingNeedsAttention={leadEntry === undefined && coming.some(birthNeedsAttention)}
          onDragStart={dragOf === undefined ? undefined : refs.drag}
          onInto={refs.into}
          onPress={refs.press}
          onToggle={refs.toggle}
          open={open}
          onOpenPage={refs.openPage}
          sites={sites}
          timestampFormat={timestampFormat}
        />
      </SeenProjectRow>
    );
    // Folded, the group is its row alone; a fold under way keeps its Mates drawn until they have
    // folded away. A fragment either way, so the row keeps its node — and the focus of the press
    // that folded it.
    const kidsDrawn = open || fold === "closing";
    // Its listed Mates in its Mates tab's order (`groupMateOrder`), those being made after them.
    // Held in place only while open: a folded project's rows are on no screen, and it opens in its
    // order now.
    const kidRows = [
      ...ordered.map(({ item }) => ({
        key: mateKeyOf(item),
        mate: item.project.id as string | undefined,
        draw: () => drawMateRow(item, "kid"),
      })),
      ...coming.map((member) => ({
        key: memberKeyOf(member),
        mate: undefined,
        draw: () => comingRow(member, "kid"),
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
          <RowMarksScope review={review}>{row}</RowMarksScope>
        ) : (
          <RowMarksScope review={review}>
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
              {automationRow}
            </SidebarProjectFold>
          </RowMarksScope>
        ),
    };
  };

  /** A project's own row takes the focus: its group's, or its one Mate's. */
  const focusProjectRow = (groupId: string) => {
    treeRef.current
      ?.querySelector<HTMLElement>(`[data-zerops-group="${CSS.escape(groupId)}"] [data-zerops-row]`)
      ?.focus();
  };

  // A group of Mates is one row until its person opens it (`projectFolded`): what they opened or
  // folded is kept.
  const collapsed: ReadonlySet<string> = new Set(
    groups
      .map(({ group }) => group.groupId)
      .filter((groupId) => projectFolded(projectFolds, groupId)),
  );
  const ungrouped = view.ungrouped.map((item) => ({ item, role: undefined }));
  const ungroupedMates = ungrouped.some(({ item }) => hasMate(item) && (shown?.(item) ?? true));

  const drawn = new Set(onScreen);
  /** Where a moved project now stands among the projects drawn. */
  const announceMove = (name: string, groupId: string, next: ReadonlyArray<string>) => {
    const drawnNext = next.filter((id) => drawn.has(id));
    reorder.announce(movedAnnouncement(name, drawnNext.indexOf(groupId) + 1, drawnNext.length));
  };
  /** Moves a project one place, as its row's keys and its menu do, and puts the focus back on it. */
  const applyMove = (groupId: string, move: OrderMove) => {
    projectOrder.choose(move.order, move.customOrder);
    const name = groups.find(({ group }) => group.groupId === groupId)?.group.name;
    if (name !== undefined) announceMove(name, groupId, move.customOrder);
    // The project moves in the DOM, and a moved node can drop its focus.
    requestAnimationFrame(() => {
      focusProjectRow(groupId);
    });
  };
  const moveBy = (groupId: string, by: -1 | 1) => {
    const move = projectMove({ drawn: onScreen, order: projectOrderNow }, groupId, by);
    return move === undefined ? undefined : () => applyMove(groupId, move);
  };
  const moveProject = (groupId: string, before: string | null, name: string) => {
    if (before !== null && !onScreen.includes(before)) return;
    const next = movedBefore(projectOrderNow, groupId, before);
    projectOrder.choose("custom", next);
    announceMove(name, groupId, next);
  };

  // The selected Mate's row wears the band, or its group when folded.
  let bandKey: string | null | undefined = selectedMate;
  // Every project planned first — which of its Mates it draws as rows, and in what order — so the
  // Mates drawn are numbered top to bottom (⌥1–9) before any row is drawn.
  const numbers = new Map<string, number>();
  // The open work each drawn Mate's row counts, for its menu.
  const workCounts = new Map<string, number>();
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
      : candidates.filter(
          (item) =>
            hasMate(item) &&
            !platformOnly(item) &&
            !shown(item) &&
            // Its project's Automation row stands for it, whatever the scope.
            !automatedIds.has(item.project.id),
        ).length;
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
        {onShowPlatformProjects === undefined ? null : (
          <SidebarLeftOutRow
            data-zerops-surface="sidebar-platform-projects-toggle"
            icon={<FolderIcon aria-hidden="true" />}
            onClick={() => {
              setPlatformMotion(showPlatformProjects ? "closing" : "opening");
              onShowPlatformProjects(!showPlatformProjects);
            }}
            open={showPlatformProjects}
          >
            {`${String(platformRows.length)} Platform ${oneOrMany(platformRows.length, "project", "projects")}`}
          </SidebarLeftOutRow>
        )}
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
    stops: jumpStops,
  };

  return (
    <SidebarRowMenus
      mateOf={(projectId) => {
        const item = mateByProject.get(projectId);
        if (item === undefined) return undefined;
        const activity = getActivity?.(item);
        return {
          projectId,
          name: rowName(mateFacts, projectId),
          unread: activity?.unread === true,
          toggleUnread: getMateActions?.(item, activity)?.toggleUnread,
          work: workCounts.get(projectId) ?? 0,
          entries: getMateMenu?.(item).entries ?? [],
        };
      }}
      // As a drag: only in *Custom*. In another order a move would quietly end that order.
      movesOf={(groupId) =>
        projectOrder.order === "custom"
          ? { up: moveBy(groupId, -1), down: moveBy(groupId, 1) }
          : undefined
      }
      projectName={(groupId) => groups.find(({ group }) => group.groupId === groupId)?.group.name}
    >
      <nav
        aria-label="Mates"
        // Its own stacking context, so the selected band stands behind every
        // row.
        className={cn("@container/menu relative isolate flex flex-col gap-1.5", className)}
        data-zerops-surface="sidebar-environments"
        onPointerEnter={holdOrder.hold}
        onPointerLeave={holdOrder.release}
        onKeyDown={(event) => {
          if (!(event.target instanceof HTMLElement)) return;
          const row = event.target;
          if (!row.hasAttribute("data-zerops-row")) return;
          const groupId = row.closest<HTMLElement>("[data-zerops-project-row]")?.dataset
            .zeropsProjectRow;
          if (groupId === undefined) return;
          const move = projectKeyMove(event, { drawn: onScreen, order: projectOrderNow }, groupId);
          if (move === undefined) return;
          event.preventDefault();
          applyMove(groupId, move);
        }}
        ref={treeRef}
      >
        {structureView.updateRequired ? (
          <div className="px-4 pb-3 text-caption text-sidebar-muted-foreground" role="status">
            {hqDisagreesOn("this menu")}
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
          <div className="mt-6 flex flex-col" data-zerops-surface="sidebar-left-out">
            {hiddenMates === 0 || onShowEveryone === undefined ? null : (
              <SidebarLeftOutRow
                data-zerops-surface="sidebar-show-everyone"
                icon={<UsersIcon aria-hidden="true" />}
                onClick={onShowEveryone}
              >
                {`${String(hiddenMates)} more from your team`}
              </SidebarLeftOutRow>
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
    </SidebarRowMenus>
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
  // What stands over the list's ends is no room to read in: as `scrollIntoView` keeps clear of it.
  const { top, bottom } = scroller.getBoundingClientRect();
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(scroller);
  const by = unfoldScroll({
    view: {
      top: top + (Number.parseFloat(scrollPaddingTop) || 0),
      bottom: bottom - (Number.parseFloat(scrollPaddingBottom) || 0),
    },
    unit: { top: group.getBoundingClientRect().top, bottom: rows.getBoundingClientRect().bottom },
  });
  if (by === 0) return;
  const still = prefersReducedMotion();
  scroller.scrollBy({ top: by, behavior: still ? "auto" : "smooth" });
}

/**
 * Rows the menu does not know yet, each in a Mate's row geometry: as many as the last visit drew
 * (`readMenuRowsMemory`), no more than a screen holds, so the rows that replace them take their
 * places; one where nothing is remembered. They do not move: a stand-in that sweeps would run for
 * as long as HQ is slow. The boot frame (index.html) paints the same rows in the same place.
 * Named and marked busy as the kit's `Loading` is, so assistive technology and a browser look
 * know the Mates are still on their way.
 */
function MenuSkeleton({ className }: { readonly className?: string | undefined }) {
  const orgId = useZeropsSessionOptional()?.activeOrganization?.id;
  const [rows] = useState(() => loadingMenuRows(orgId));
  return (
    <div
      aria-busy="true"
      aria-label="Mates"
      className={className}
      role="status"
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

const MENU_CHROME_PX = 197;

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

/** Who leads a group, as its row reads them: whose time, whose line. */
interface GroupLeadInput<T extends RosterCandidate> {
  readonly candidate: T;
  readonly activity: ZeropsAgentActivity | undefined;
  readonly coming: MateComing | undefined;
  readonly conversationsRead: boolean;
  readonly owner: ZeropsMateOwner | undefined;
  readonly reviewWaits: boolean;
  readonly change: MateLineStanding | undefined;
  readonly tint: MateTintId;
  /** Every Mate of the project is stopped: only then its row's end says so. */
  readonly allStopped: boolean;
}

/** A group's own first-line words and second line: its name, its lead's time, its lead's words. */
function GroupRowWords<T extends RosterCandidate>({
  name,
  mates,
  lead,
  mark,
  notBuilt,
  render,
  timestampFormat,
}: {
  /** The mark after its name while it is folded around a Mate that wears it. */
  readonly notBuilt: ReactNode;
  /** Its Mates' faces together, on the row's mark. */
  readonly mark: ReactNode;
  /** The row's button, with its presses and keys. */
  readonly render: ReactElement;
  readonly name: string;
  /** How many Mates it holds: said after its name to whoever cannot see the faces. */
  readonly mates: number;
  readonly lead: GroupLeadInput<T>;
  readonly timestampFormat: TimestampFormat;
}) {
  const state = useMateFaceLine({
    candidate: lead.candidate,
    activity: lead.activity,
    coming: lead.coming,
    conversationsRead: lead.conversationsRead,
    owner: lead.owner,
    reviewWaits: lead.reviewWaits,
    change: lead.change,
  });
  const { slot: leads } = state.time;
  // Several Mates are off, and who stopped them is each one's own.
  const slot: MateRowSlot =
    leads.kind !== "off"
      ? leads
      : lead.allStopped
        ? { kind: "off", off: { kind: leads.off.kind, said: leads.off.said } }
        : { kind: "age" };
  return (
    <Row
      lineInSubgrid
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
      badges={
        <>
          {notBuilt}
          <ProjectNameMarks />
        </>
      }
      meta={
        <>
          <TagsRoom />
          <span
            className={cn(
              "relative flex h-5.5 min-w-16 items-center justify-end pointer-coarse:min-w-0",
              TITLE_END.controls.time,
            )}
            data-menu-time-box=""
          >
            <span className="flex items-center" data-menu-time="">
              <MateSlot
                at={state.time.at}
                slot={slot}
                unseen={state.view.unseen}
                timestampFormat={timestampFormat}
                tint={lead.tint}
              />
            </span>
          </span>
        </>
      }
      line={
        state.second.kind === "none" ? (
          // Its lead's conversations still being read: the line's place held, as a Mate's own row
          // holds it (`mateRowHeldLines`), so the rows under a project never move when it is read
          // (a row with no line is 63 px, with one 66).
          state.heldLines === 0 ? undefined : (
            <span
              aria-hidden="true"
              className="block text-body leading-5.5 phone:text-line h-5.5"
            />
          )
        ) : (
          <span
            className="text-body leading-5.5 phone:text-line block min-w-0"
            data-zerops-surface="sidebar-project-line"
          >
            <MateSecondLine
              askChanged={state.askChanged}
              askLine={state.askLine}
              draftOf={state.draftOf}
              known={state.known}
              second={state.second}
              view={state.view}
              whose={state.name}
            />
          </span>
        )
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
  return (
    <GroupRowWords
      {...props}
      lead={{
        ...lead,
        activity,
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
 * conversation it wears the list's band. Its mark — the project's page — takes its time's place
 * under the pointer, as a Mate's do (`rowTitleEnd`).
 */
/** Memoised (`projectRowPropsEqual`): a project's row redraws with the tree only for its own news. */
const ProjectGroupRow = memo(
  ProjectGroupRowView,
  projectRowPropsEqual,
) as typeof ProjectGroupRowView;

function ProjectGroupRowView<T extends RosterCandidate>({
  groupId,
  name,
  open,
  current,
  faces,
  more,
  works,
  mateIds,
  mates,
  pendingNeedsAttention,
  lead,
  keyedReadings,
  timestampFormat,
  sites,
  onOpenPage,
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
  /** One of its Mates works, itself or its crews; open, their own rows under it say it. */
  readonly works: boolean;
  /** Its listed Mates, whose mark for a service not built it wears while folded. */
  readonly mateIds: ReadonlyArray<string>;
  /** How many Mates it holds, for its name in words. */
  readonly mates: number;
  readonly pendingNeedsAttention: boolean;
  /** Its lead, where one of its Mates is listed; none while all of them are still being made. */
  readonly lead: GroupLeadInput<T> | undefined;
  readonly keyedReadings: boolean;
  readonly timestampFormat: TimestampFormat;
  readonly sites: ProjectSitesInput | undefined;
  readonly onOpenPage: () => void;
  readonly keys: MateRowKeys;
  /** A press: opens it — and the viewer's one Mate in it — or folds it (`groupRowPress`). */
  readonly onPress: () => void;
  /** → and ←: open or fold it alone; a key walking the list never opens a conversation. */
  readonly onToggle: () => void;
  /** → on its open row: its first Mate takes the focus. */
  readonly onInto: () => void;
  readonly onDragStart?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined;
}) {
  const rowBox = useRef<HTMLDivElement>(null);
  const tagsBox = useRef<HTMLSpanElement>(null);
  useTagsRoom(rowBox, tagsBox, sites !== undefined);
  useRowApplication(rowBox, sites?.groupId);
  const drag = useRowDrag(onDragStart);
  const body = (tags: ReactNode) => (
    <MateUnit active={current} projectId={`group:${groupId}`}>
      <div
        className={ROW_BOX}
        style={rowBoxStyle(1)}
        data-menu-row-box=""
        data-zerops-project-row={groupId}
        data-zerops-surface="sidebar-project-row"
        {...drag.handlers}
        ref={rowBox}
      >
        {(() => {
          const button = {
            "aria-current": current ? ("true" as const) : undefined,
            "aria-expanded": open,
            "aria-keyshortcuts": "Alt+Shift+ArrowUp Alt+Shift+ArrowDown",
            "data-zerops-row": "",
            "data-zerops-surface": "sidebar-project",
            onClick: () => {
              if (drag.swallowClick()) return;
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
            },
            type: "button" as const,
          };
          const cluster = <ProjectCluster faces={faces} more={more} othersGrey works={works} />;
          const notBuilt = open ? null : (
            <span className="flex empty:hidden [&>*:not(:first-child)]:hidden">
              {mateIds.map((projectId) => (
                <MateServicesNotBuiltMark key={projectId} projectId={projectId} />
              ))}
            </span>
          );
          return lead === undefined ? (
            <Row
              lineInSubgrid
              line={`${String(mates)} Mates${pendingNeedsAttention ? " · setup needs attention" : " coming up"}`}
              lead={cluster}
              meta={
                <>
                  <TagsRoom />
                  <span className="min-w-16" />
                </>
              }
              pressable="band"
              render={<button {...button} />}
              size="lg"
              badges={<ProjectNameMarks />}
              title={<span data-zerops-surface="sidebar-project-name">{name}</span>}
            />
          ) : keyedReadings ? (
            <KeyedGroupRowWords
              key={lead.candidate.project.id}
              lead={lead}
              mark={cluster}
              mates={mates}
              notBuilt={notBuilt}
              name={name}
              render={<button {...button} />}
              timestampFormat={timestampFormat}
            />
          ) : (
            <GroupRowWords
              key={lead.candidate.project.id}
              lead={lead}
              mark={cluster}
              mates={mates}
              notBuilt={notBuilt}
              name={name}
              render={<button {...button} />}
              timestampFormat={timestampFormat}
            />
          );
        })()}
        {tags === undefined ? null : (
          <span className={ROW_TAGS} data-row-control="" ref={tagsBox}>
            {tags}
          </span>
        )}
        <span
          className={TITLE_END.controls.verbs}
          data-row-control=""
          data-row-verbs=""
          data-zerops-surface="sidebar-project-actions"
        >
          <ProjectPageMark name={name} onOpen={onOpenPage} />
        </span>
        <ProjectReleasePress />
      </div>
    </MateUnit>
  );
  return withProjectParts(sites, body);
}

/**
 * A project with no visible Mate: its mark where a face would be, its name, and its standing.
 * The project page opens from its row and its door. An empty project can also offer deletion
 * recovery from the row.
 */
function ProjectBareRow({
  current,
  groupId,
  name,
  line,
  sites,
  onOpenPage,
  keys,
  onOpen,
  onDragStart,
}: {
  readonly current: boolean;
  readonly groupId: string;
  readonly name: string;
  readonly line: string | undefined;
  readonly sites: ProjectSitesInput | undefined;
  readonly onOpenPage: () => void;
  readonly keys: MateRowKeys;
  readonly onOpen: () => void;
  readonly onDragStart?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined;
}) {
  const rowBox = useRef<HTMLDivElement>(null);
  const tagsBox = useRef<HTMLSpanElement>(null);
  useTagsRoom(rowBox, tagsBox, sites !== undefined);
  useRowApplication(rowBox, sites?.groupId);
  const drag = useRowDrag(onDragStart);
  const body = (tags: ReactNode) => (
    <MateUnit active={current} projectId={`group:${groupId}`}>
      <div
        className={ROW_BOX}
        style={rowBoxStyle(1)}
        data-menu-row-box=""
        data-zerops-project-row={groupId}
        data-zerops-surface="sidebar-project-row"
        {...drag.handlers}
        ref={rowBox}
      >
        <Row
          aria-current={current ? "true" : undefined}
          lineInSubgrid
          lead={
            <LogoTile ground="menu">
              <BoxIcon />
            </LogoTile>
          }
          line={line}
          meta={
            <>
              <TagsRoom />
              <span className="min-w-16" />
            </>
          }
          pressable="band"
          render={
            <button
              aria-keyshortcuts="Alt+Shift+ArrowUp Alt+Shift+ArrowDown"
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
        {tags === undefined ? null : (
          <span className={ROW_TAGS} data-row-control="" ref={tagsBox}>
            {tags}
          </span>
        )}
        <span
          className={TITLE_END.controls.verbs}
          data-row-control=""
          data-row-verbs=""
          data-zerops-surface="sidebar-project-actions"
        >
          <ProjectPageMark name={name} onOpen={onOpenPage} />
        </span>
        <ProjectReleasePress />
      </div>
    </MateUnit>
  );
  return withProjectParts(sites, body);
}

/** Memoised (`mateRowPropsEqual`): only the rows whose own props changed redraw with the tree. */
function MateRowRead<T extends RosterCandidate>({
  ahead,
  name,
  keyedReadings,
  ...props
}: Parameters<typeof MateRowView<T>>[0] & {
  readonly ahead: boolean;
  readonly name: string;
  readonly keyedReadings?: boolean;
}) {
  const { project } = props;
  return (
    <SeenRow
      ahead={ahead}
      boxMarks={{ "data-zerops-mate-row": props.candidate.project.id }}
      nameClassName={UNSEEN_ROW}
      name={project === undefined || sameName(project, name) ? name : `${project} · ${name}`}
      pressMarks={ROW_PRESS_MARKS}
      surface="sidebar-mate"
    >
      {keyedReadings ? <KeyedMateRow {...props} /> : <MateRowView {...props} />}
    </SeenRow>
  );
}

/** A row not yet seen (`SeenRow`): its name in its place, as tall as the built one (`Row`, `lg`). */
const UNSEEN_ROW =
  "block h-16.5 truncate ps-14.5 pe-2.5 pb-8.5 text-start text-prose leading-5.25 font-medium text-foreground";

const ROW_PRESS_MARKS = { "data-zerops-row": "" };

/** A project's row, of several Mates or none, built once seen (`SeenRow`). */
function SeenProjectRow({
  ahead,
  groupId,
  name,
  open,
  children,
}: {
  readonly ahead: boolean;
  readonly groupId: string;
  readonly name: string;
  readonly open?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <SeenRow
      ahead={ahead}
      boxMarks={{ "data-zerops-project-row": groupId }}
      nameClassName={UNSEEN_ROW}
      expanded={open}
      name={name}
      pressMarks={ROW_PRESS_MARKS}
      surface="sidebar-project"
    >
      {children}
    </SeenRow>
  );
}

const MateRow = memo(MateRowRead, mateRowPropsEqual) as typeof MateRowRead;

function KeyedMateRow<T extends RosterCandidate>(props: Parameters<typeof MateRowView<T>>[0]) {
  const activity = useProjectMateActivity(props.candidate.project.id);
  const person = useHqProjectPerson(props.candidate.project.id);
  const viewer = useZeropsSessionOptional()?.user?.id;
  return (
    <MateRowView
      {...props}
      activity={activity}
      noAccess={person?.entry === "none" && person.elsewhereSince === undefined}
      owner={zeropsMateOwnerOf(person?.owner, viewer)}
    />
  );
}

/**
 * A Mate drawn outside the list — the person's Chief, in the menu's capsule (`ChiefReading`) — read
 * as its row in the list would read it (`useMateFaceLine`), and its one line drawn the same way.
 */
export function MenuMateLine<T extends RosterCandidate>({
  candidate,
  coming,
  conversationsRead,
  children,
}: {
  readonly candidate: T;
  readonly coming: MateComing | undefined;
  readonly conversationsRead: boolean;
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
  const { view, second, askLine, draftOf, askChanged, known } = useMateFaceLine({
    candidate,
    activity,
    coming,
    conversationsRead,
    owner: zeropsMateOwnerOf(person?.owner, viewer),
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

function MateRowView<T extends RosterCandidate>({
  candidate,
  tint,
  shape,
  active,
  activity,
  coming,
  conversationsRead = false,
  onSelect,
  owner,
  timestampFormat,
  actions,
  settingsGroupId,
  mateKey,
  projectGroupId,
  onOpenProjectPage,
  noAccess = false,
  keys,
  number,
  numbers = false,
  reviewWaits = false,
  change,
  project,
  kid = false,
  sites,
  onOut,
  onDragStart,
}: {
  readonly candidate: T;
  readonly tint: MateTintId;
  /** The shape its person picked, else its tint's own (`MATE_SHAPE_OF_TINT`). */
  readonly shape: MateShapeId;
  readonly active: boolean;
  readonly activity: ZeropsAgentActivity | undefined;
  /** Still coming up, or never came (`mateComing`): its one line says so. */
  readonly coming?: MateComing | undefined;
  /** Its conversations are read: none there says nothing was asked (`mateRowAskLine`). */
  readonly conversationsRead?: boolean;
  readonly onSelect: (candidate: T) => void;
  readonly owner: ZeropsMateOwner | undefined;
  readonly timestampFormat: TimestampFormat;
  readonly actions?: SidebarMateActions | undefined;
  readonly settingsGroupId?: string | undefined;
  readonly mateKey?: string | undefined;
  readonly projectGroupId?: string | undefined;
  readonly onOpenProjectPage?: (() => void) | undefined;
  readonly noAccess?: boolean | undefined;
  /** j and k, handed back to the tree. */
  readonly keys?: MateRowKeys | undefined;
  /** Its place among the drawn Mates, 1–9, for ⌥ and its number. */
  readonly number?: number | undefined;
  /** Option is held: the time slot shows the number instead. */
  readonly numbers?: boolean;
  /** Its own change waits on the person's review according to HQ: it wears needs-you. */
  readonly reviewWaits?: boolean;
  readonly change?: MateLineStanding | undefined;
  /**
   * The project it is the one Mate of: its row is the project's, "Project · Mate" (the owner,
   * 2026-10-12: "one mate = project would look like a mate named with project and name").
   */
  readonly project?: string | undefined;
  /** It stands under its project's row, the group open: indented, its face smaller. */
  readonly kid?: boolean;
  /** Its project's places, where it is the project's row. */
  readonly sites?: ProjectSitesInput | undefined;
  /** ← on a Mate under its project's row: back to that row. */
  readonly onOut?: (() => void) | undefined;
  /** In the *Custom* order its project's row is pulled to move the project. */
  readonly onDragStart?: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined;
}) {
  const {
    name,
    deleting,
    outsideHq,
    view,
    standing,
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
    crew: crewFacts,
  } = useMateFaceLine({
    candidate,
    activity,
    coming,
    conversationsRead,
    owner,
    reviewWaits,
    change,
  });
  const workCount = change?.count;
  const warmIntent = useWarmIntent(activity?.threadKey);
  const mayOpen = !deleting && !outsideHq && !noAccess;
  const marks = rowMarks({
    listed:
      settingsGroupId !== undefined && mateKey !== undefined
        ? { groupId: settingsGroupId, mateKey }
        : undefined,
    mayOpen,
    projectsRow: project !== undefined && onOpenProjectPage !== undefined,
  });
  const stop = mayOpen ? actions?.stop : undefined;
  const controls = controlsCount(
    stop !== undefined,
    marks.mateSettings !== undefined,
    marks.projectPage,
  );
  const titleEnd = controls === 0 ? TITLE_END.none : TITLE_END.controls;
  const unread = activity?.unread === true;
  const dotStanding = second.dotStanding;
  // Its line never says its Work (`mateLineOf`): a broken Work stands a dot before the time.
  const standingDot = dotStanding === undefined ? undefined : mateDot(dotStanding, unread);
  const dot = dotStanding === undefined ? conversationDot : standingDot;
  // That HQ asks the reader for a work's next step is the mark on its count (`WaitsOnYou`), never a
  // dot of its own before the time; an ask with no count drawn keeps the dot.
  const workWaits = workCount?.waits === true;
  const dotLabel =
    standing?.word === "needs_update" ||
    standing?.word === "computer_failed" ||
    standing?.word === "waits_on"
      ? standing.label
      : mateRowDotLabel({ dot, limit: standing?.word === "paused" });
  const mark = standingDot ?? (standing?.word === "needs_update" ? conversationDot : undefined);
  // Stopping from the row is two presses (`stopArmStep`): the ■ or x arms it, a second press
  // within 3 s stops; leaving, Esc, blur, the time or the run ending by itself let it go.
  const [stopArm, setStopArm] = useState<StopArm>(null);
  if (stopArm !== null && stop === undefined) {
    setStopArm(stopArmStep(stopArm, { kind: "run-ended" }).state);
  }
  const armed = stopArm !== null;
  const stepStop = (event: StopArmEvent) => {
    const next = stopArmStep(stopArm, event);
    setStopArm(next.state);
    if (next.stop) stop?.();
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
  const rowBox = useRef<HTMLDivElement>(null);
  const tagsBox = useRef<HTMLSpanElement>(null);
  useTagsRoom(rowBox, tagsBox, sites !== undefined);
  useRowApplication(rowBox, sites?.groupId);
  const drag = useRowDrag(onDragStart);
  const crewWords = crewFacts?.words;

  const body = (tags: ReactNode) => (
    <div
      className={ROW_BOX}
      style={rowBoxStyle(controls, time.slot.kind === "off")}
      data-menu-row-box=""
      data-zerops-mate-row={candidate.project.id}
      data-zerops-project-row={projectGroupId}
      data-zerops-surface="sidebar-mate-row"
      {...drag.handlers}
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
        // Only a mouse leaves: a tap fires pointerleave before its click, and a second tap on
        // Stop? must still stop.
        if (armed && event.pointerType === "mouse") stepStop({ kind: "leave" });
      }}
      ref={rowBox}
    >
      <Row
        // The kit's row at the menu's size: the face, then the words. The face stands at the top,
        // on the name's line, whatever number of lines follow it. It paints nothing of its own:
        // its unit is lit, under the pointer or by the list's one band, which slides to it
        // (`SidebarSelectedBand`).
        lineInSubgrid
        pressable="band"
        size="lg"
        render={<button type="button" />}
        aria-current={active ? "true" : undefined}
        aria-label={
          dotLabel === undefined
            ? undefined
            : [
                project === undefined || sameName(project, name) ? name : `${project} · ${name}`,
                dotLabel,
                crewWords,
              ]
                .filter((words) => words !== undefined)
                .join(", ")
        }
        aria-disabled={!mayOpen || undefined}
        aria-keyshortcuts={
          projectGroupId === undefined ? undefined : "Alt+Shift+ArrowUp Alt+Shift+ArrowDown"
        }
        data-zerops-row=""
        data-zerops-surface="sidebar-mate"
        // Resting on it, focusing or touching it warms its conversation, so
        // a press finds its rows already placed (`KeptTimelines`).
        {...warmIntent}
        onClick={() => {
          if (drag.swallowClick()) return;
          if (!mayOpen) return;
          // The band leaves for this row in the press's own frame (`slideSelectedBandTo`), and the
          // conversation is drawn once that frame is painted (`afterPaint`).
          slideSelectedBandTo(candidate.project.id);
          afterPaint(() => onSelect(candidate));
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
          if (action === "stop" && stop !== undefined) {
            event.preventDefault();
            stepStop({ kind: "press", at: Date.now() });
            return;
          }
          if (action === "unread" && mayOpen && actions?.toggleUnread !== undefined) {
            event.preventDefault();
            actions.toggleUnread();
            return;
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
                owner's picture on the face's corner, cut out of it, over a grey
                face (the owner, 2026-09-30: a face before the name read as the
                name's; "the not yours should have the avatar bigger"). Your own
                carry nothing; nobody's shows the empty seat there. Nothing
                rings it — the step it is on is its row's line. Under its
                project's row it stands a size smaller. */}
            <span
              className={cn(
                "relative flex",
                badge !== null && (kid ? FACE_CUT_KID : FACE_CUT),
                notYours && FACE_GREY,
                time.slot.kind === "off" && FACE_OFF,
              )}
            >
              {/* Until its socket answers the face stands in idle or asleep, the
                  row's words as this browser remembered them: a Mate found
                  waiting then is not arriving at it. It works, itself or its crews, as long as
                  its clock runs: the ring. */}
              <MateFace
                className={kid ? "size-7" : "size-9"}
                cues={face.cues}
                greets
                known={known}
                restarting={face.restarting}
                ring={time.slot.kind === "clock"}
                ringQuiet={notYours}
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
          <span className="flex min-w-0" data-zerops-surface="sidebar-mate-name">
            {project === undefined || sameName(project, name) ? (
              <span className="min-w-0 truncate">{name}</span>
            ) : (
              <SoloMateName
                marks={kid ? null : <ProjectNameMarks />}
                name={name}
                project={project}
              />
            )}
            {/* In the name's own line, so it stays whole where the marks after it give way. */}
            <span className="ms-1.5 flex empty:hidden">
              <MateServicesNotBuiltMark projectId={candidate.project.id} />
            </span>
          </span>
        }
        badges={
          <>
            {kid || (project !== undefined && !sameName(project, name)) ? null : (
              <ProjectNameMarks />
            )}
            {/* Its one count as its app bar draws it: its work Drafts and Pull requests. */}
            {workCount === undefined ? null : (
              <span className="flex shrink-0 [--mark-ground:var(--menu-ground)]">
                <WorkCount count={workCount.count} waits={workCount.waits} />
              </span>
            )}
            {crewFacts === undefined ? null : (
              <SidebarCrewMinis facts={crewFacts} grey={notYours} />
            )}
            {actions?.muted === true ? (
              <BellOffIcon
                aria-label="Notifications muted"
                className="size-3 shrink-0 text-sidebar-muted-foreground/70"
                data-zerops-surface="sidebar-mate-muted"
                role="img"
              />
            ) : null}
            {/* Last: where the row is short, how far its crew is gives way and nothing with it. */}
            {crewFacts === undefined ? null : <SidebarCrewFar facts={crewFacts} />}
          </>
        }
        meta={
          <>
            <TagsRoom />
            <span
              className={cn(
                "relative flex h-5.5 shrink-0 items-center justify-end",
                titleEnd.time,
                // Armed, "Stop?" stands where the time was.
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
                {mark === undefined || (standingDot === "attention" && workWaits) ? null : (
                  <MateDot place="before" surface="sidebar-mate-standing-dot" tone={mark} />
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
          </>
        }
        line={
          noAccess ? (
            "You have no access to it."
          ) : (
            <span className="flex min-w-0 items-center gap-2">
              {/* One line under the name: its conversation's last message (the owner,
                2026-12-04). What its crew needs of the viewer its crew's faces and Needs you say. */}
              <span className="min-w-0 flex-1">
                <MateSecondLine
                  held={heldLines !== 0}
                  askChanged={askChanged}
                  askLine={askLine}
                  draftOf={draftOf}
                  known={known}
                  second={second}
                  view={view}
                />
              </span>
            </span>
          )
        }
      />
      {tags === undefined ? null : (
        <span className={ROW_TAGS} data-row-control="" ref={tagsBox}>
          {tags}
        </span>
      )}
      {!mayOpen || noAccess || actions === undefined || actions.operation.length === 0 ? null : (
        // Its stopped operation's End and Continue as HQ offers them, at its stopped line's end.
        <span
          className={cn(
            "absolute bottom-2 z-3 flex gap-1 bg-(--menu-ground,var(--color-sidebar)) ps-1",
            ROW_LINE_END,
          )}
          data-row-control=""
          data-zerops-surface="sidebar-mate-operation"
        >
          {actions.operation.map((press) => (
            <Button
              aria-label={press.label}
              key={press.id}
              onClick={press.onSelect}
              size="xs"
              variant={press.word === "Continue" ? "primary" : "secondary"}
            >
              {press.word}
            </Button>
          ))}
        </span>
      )}
      {controls === 0 ? null : (
        <span
          className={cn(titleEnd.verbs, armed && "flex")}
          data-row-control=""
          data-row-verbs=""
          data-zerops-surface="sidebar-mate-actions"
        >
          {stop === undefined ? null : (
            // The first press arms Stop. The second stops the turn (`stopArmStep`).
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
                    size={armed ? "xs" : "icon-xs"}
                    variant={armed ? "destructive-ghost" : "sidebar"}
                  />
                }
              >
                {armed ? (
                  // "Stop?" crossfades in where the ■ stood.
                  <span className="motion-safe:animate-arrive">Stop?</span>
                ) : (
                  <SquareIcon
                    aria-hidden="true"
                    className="size-2.5 fill-current pointer-coarse:size-3"
                  />
                )}
              </TooltipTrigger>
              <TooltipPopup side="right">
                {armed ? "Press again to stop" : "Stop the run"}
              </TooltipPopup>
            </Tooltip>
          )}
          {marks.mateSettings === undefined ? null : (
            <MateSettingsMark name={name} {...marks.mateSettings} />
          )}
          {!marks.projectPage || onOpenProjectPage === undefined ? null : (
            <ProjectPageMark name={project ?? name} onOpen={onOpenProjectPage} />
          )}
          {time.slot.kind === "off" ? (
            <OffMarkUnderControls at={time.at} off={time.slot.off} />
          ) : null}
        </span>
      )}
      {kid ? null : <ProjectReleasePress />}
    </div>
  );
  return withProjectParts(
    noAccess || outsideHq ? undefined : sites,
    body,
    change?.number === undefined
      ? undefined
      : {
          number: change.number,
          title: change.title,
          releaseFailed: change.releaseFailed === true,
        },
  );
}

/**
 * A project's row with its project's parts: its places' tag among the tags (`ProjectSites`), a link
 * to the project's Overview. `rowChange`: the change the row's own Work says, which the tag leaves
 * to it.
 * A Mate under its group's row has none of them.
 */
function withProjectParts(
  sites: ProjectSitesInput | undefined,
  body: (tags: ReactNode) => ReactNode,
  rowChange?: SitesWork,
): ReactNode {
  return sites === undefined ? (
    body(undefined)
  ) : (
    <ProjectSites {...sites} rowChange={rowChange}>
      {({ tag }) => body(tag)}
    </ProjectSites>
  );
}

function MateSecondLine({
  held = false,
  whose,
  ...last
}: {
  /** On its project's row, the Mate the line is of (`LineOf`). */
  readonly whose?: string | undefined;
  /** Its last message is still read: the line's place stands for it, never beside a state's words. */
  readonly held?: boolean;
} & Parameters<typeof MateLastLine>[0]) {
  return (
    <>
      {held ? (
        // As tall as the line it holds the place of (14/22): two pixels short, every row
        // below grew by them when its Mate's words were read, a moment after the menu filled.
        <span aria-hidden="true" className="block text-body leading-5.5 phone:text-line h-5.5" />
      ) : null}
      <LineOf lead={whose === undefined ? undefined : leadOf(whose, last)}>
        <MateLastLine {...last} />
      </LineOf>
    </>
  );
}

/**
 * A project's row leads its line with the Mate it is of, as a group chat's preview names a message's
 * sender: "Lark: " before Lark's own words alone, "Lark · " before a state or the person's words to
 * it, for a colon makes whatever follows a quote. A crewmate's words lead with the crewmate
 * (`MateReply`'s `by`). What waits on the reader is the faces' and Needs you's.
 */
function leadOf(
  mate: string,
  { second, view }: Pick<Parameters<typeof MateLastLine>[0], "second" | "view">,
): string | undefined {
  if (
    second.kind === "crew" ||
    second.kind === "none" ||
    (second.off?.kind === "stopped" && second.kind === "stop")
  )
    return undefined;
  const says = second.kind === "reply" && view.reply?.kind === "words" && view.state !== "failed";
  return says ? `${mate}: ` : `${mate} · `;
}

/** The lead beside the line it leads. */
function LineOf({
  lead,
  children,
}: {
  readonly lead: string | undefined;
  readonly children: ReactNode;
}) {
  if (lead === undefined) return children;
  return (
    <span className="flex min-w-0">
      <span className={LINE_LEAD} data-zerops-surface="sidebar-project-lead">
        {lead}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </span>
  );
}

/** The line under a Mate's name, as `mateLineOf` chose it: at rest, its last message. */
function MateLastLine({
  second,
  view,
  askLine,
  draftOf,
  askChanged,
  known,
}: {
  readonly second: MateRowSecond;
  readonly view: MateRowReading;
  readonly askLine: MateRowAskLine;
  /** Whose draft the line quotes while it says one. */
  readonly draftOf: MateDraftOf;
  readonly askChanged: boolean;
  readonly known: boolean;
}) {
  switch (second.kind) {
    case "coming":
      return view.coming === undefined ? null : <MateComingLine line={mateBornLine(view.coming)} />;
    case "deleting":
      return <MateDeletingLine text={second.text} waitsOn={second.waitsOn} />;
    case "deletion-failed":
      return <MateDeletingLine failed text={second.text} />;
    case "moving":
    case "move-stopped":
    case "moved":
    case "restarting":
    case "updating":
    case "motion":
    case "mate-changing":
    case "handing-over":
    case "stop":
      return (
        <span
          className="block text-body leading-5.5 phone:text-line truncate text-muted-foreground"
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
          className="block text-body leading-5.5 phone:text-line truncate text-status-failed-text"
          data-zerops-surface="sidebar-mate-move-failed"
        >
          {second.text}
        </span>
      );
    case "outside":
      return (
        <span className="block text-body leading-5.5 phone:text-line truncate text-muted-foreground">
          {NOT_IN_HQ_LINE}
        </span>
      );
    case "moved-away":
      return (
        <span
          className="block text-body leading-5.5 phone:text-line truncate text-muted-foreground"
          data-zerops-surface="sidebar-mate-moved-away"
        >
          {MATE_MOVED_AWAY_LINE}
        </span>
      );
    case "no-container":
      return (
        <span
          className="block text-body leading-5.5 phone:text-line truncate text-muted-foreground"
          data-zerops-surface="sidebar-mate-no-container"
        >
          {second.text}
        </span>
      );
    case "zerops-key-refused":
      return (
        <span
          className="block text-body leading-5.5 phone:text-line truncate text-status-failed-text"
          data-zerops-surface="sidebar-mate-key-refused"
        >
          {mateKeyRefusedLine(undefined, second.keyWithoutProject)}
        </span>
      );
    case "sign-in":
      return askLine?.kind === "sign-in" ? (
        <MateSignInLine waitsOnViewer={askLine.waitsOnViewer} words={askLine.text} />
      ) : null;
    case "reply":
      return view.reply === undefined || view.reply.kind === "pending" ? null : (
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
    case "crew":
      // A crewmate's words, newer than the Mate's own (`crewSaysLast`): drawn where the Mate's own
      // stood, so they rise in as its own newest words do.
      return (
        <MateReply
          by={second.name}
          known={known}
          reply={{ kind: "words", text: second.words, tone: "muted" }}
        />
      );
    case "paused":
      return (
        <span
          className="block text-body leading-5.5 phone:text-line truncate text-muted-foreground"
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
            "block text-body leading-5.5 phone:text-line truncate",
            second.on ? "text-sidebar-foreground" : "text-muted-foreground",
          )}
          data-zerops-surface="sidebar-mate-task"
        >
          {second.text}
        </span>
      );
    case "ask":
      // The person wrote last, or is writing: what they asked, their draft, or that nothing was.
      if (askLine === undefined || askLine.kind === "sign-in") return null;
      return <MateAskLine draftOf={draftOf} line={askLine} rises={askChanged} />;
    case "none":
      return null;
  }
}

/** A quiet line in the list: the word above Mates in no project, and what the list leaves out. */
const QUIET_LINE = "px-2 pt-3.5 pb-1 text-caption font-medium text-sidebar-muted-foreground";
