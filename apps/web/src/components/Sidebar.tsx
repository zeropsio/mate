import { useOpenReview } from "~/zerops/review";
import { taskWorkKey } from "@t3tools/shared/hqWork";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { ownChiefCandidateAtom } from "~/zerops/useZeropsCandidates";
import { useOpenAskedTask } from "../zerops/useBoardTasks";
import { shownHqListNavigationAtom } from "@t3tools/client-runtime/data";
import {
  shownApplicationFlowsAtom,
  shownPlaceLinesAtom,
  shownProjectSitesAtom,
} from "~/zerops/applicationFlow";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { Building2Icon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocation, useMatch, useRouter } from "@tanstack/react-router";

import { isElectron } from "../env";
import { shortcutLabelForCommand } from "../keybindings";
import { isMacPlatform } from "~/lib/utils";
import { openCommandPalette } from "../commandPaletteBus";
import { useClientSettings } from "../hooks/useSettings";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { useStableHandlers } from "../hooks/useStableHandlers";
import { useStandingGetter } from "../hooks/useStandingGetter";
import { useThreadShells } from "../state/entities";
import { primaryServerKeybindingsAtom } from "../state/server";
import { useOpenMate } from "../threadRoutes";
import { SidebarContent, SidebarGroup, useSidebar } from "./ui/sidebar";
import {
  SidebarChromeFooter,
  SidebarChromeHeader,
  SidebarCreateButton,
  SidebarOverviewLink,
  sidebarAccountDestinationIcon,
} from "./sidebar/SidebarChrome";
import { newMateView } from "../zerops/newMate";
import { useNewProjectDoor } from "../zerops/addMateDoor";
import { useReleaseFailures } from "~/zerops/useAppWork";
import { releaseWaits } from "@t3tools/client-runtime/data/projections/project";
import { useCreations } from "../zerops/creations";
import { newProjectView } from "../zerops/newProjectBirth";
import { sharedBirthPresentation, useSharedBirths } from "../zerops/sharedBirths";
import {
  useMateComingOf,
  useMateConversationsRead,
  useMateRowActivity,
} from "../zerops/useMenuMateReadings";

import { useZeropsCandidates } from "../zerops/useZeropsCandidates";
import { useMenuRows } from "../zerops/useMenuRows";
import { menuComingAtom } from "../zerops/menuRows";
import { useZeropsMateOwners } from "../zerops/useZeropsMateOwners";
import { useZeropsSession } from "../zerops/ZeropsSessionProvider";
import { AccountVoiceLine } from "./zerops/AccountVoiceLine";
import { useListingPatience } from "../zerops/useListingPatience";
import { useHqOutage } from "../zerops/hqNavigation";
import { useAccountDataOptional } from "../zerops/ZeropsAccountData";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useNowMs } from "../zerops/useNowMs";
import { SidebarHqStatus } from "./zerops/SidebarHqStatus";
import {
  SidebarZeropsTree,
  type SidebarProjectFlow,
  type SidebarZeropsTreeProps,
} from "./zerops/SidebarZeropsTree";
import { useMatesActivity } from "../zerops/useZeropsAgentActivity";
import { useSidebarMateActions } from "./zerops/mateActions/useSidebarMateActions";
import { stoppedCreationsOf } from "./zerops/SidebarZeropsTree.logic";
import { menuDrawsLoadingRows } from "./zerops/SidebarProjects.logic";
import { SidebarWaitingCount } from "./zerops/SidebarWaiting";
import { useViewerWaits, useWaitingNext } from "./zerops/useSidebarWaiting";
import { needsYouList, waitingCountWords } from "../zerops/waiting.logic";
import { shownInScope, useMateScope, useMineMates } from "../zerops/mateScope";
import {
  hqPlacementKnownAtom,
  isPlatformProject,
  usePlatformProjects,
} from "../zerops/platformProjects";
import { SidebarScopeButton } from "./zerops/SidebarScopeButton";
import { SidebarJumpButton } from "./zerops/SidebarJumpButton";
import { openCrewTask } from "./zerops/crew/useShowCrewTask";
import { useOpenMate as useOpenMateAction } from "../zerops/useOpenMate";
import { overviewProjectsOf, useMenuProjects, useOverviewKey } from "./zerops/SidebarOverview";
import { overviewHeadline } from "./zerops/SidebarOverview.logic";
import { useChiefSetupLine } from "~/zerops/chiefSetup";
import { usePaintedOwnChief } from "~/zerops/ownChief";
import { chiefTopShown } from "./zerops/chief/chiefTop.logic";
import { SidebarChiefTop } from "./zerops/chief/SidebarChiefTop";
import { SidebarRail, useRailTiles } from "./zerops/SidebarRail";
import { SidebarStage } from "./zerops/SidebarStage";
import { SidebarZeropsAccountRow } from "./zerops/SidebarZeropsAccount";

import { useProjectFlows } from "../zerops/projectFlows";

import { candidatesNotice, heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useZeropsListHeld } from "./useZeropsListHeld";
import { SidebarFirstRunHint } from "./zerops/SidebarFirstRunHint";
import { SidebarFreeTier } from "./zerops/SidebarFreeTier";
import { useAccountFirstRun } from "../zerops/firstRun";

/** A listed Mate by its list key: a project can hold several containers, each a row of its own. */
const listedMateKey = (candidate: { readonly key: string }): string => candidate.key;

/** Two readings of plain data say the same (`shareEqual`). */
const sameAsRead = <T,>(previous: T, next: T): boolean => shareEqual(previous, next) === previous;

/** How the menu's Mate tree names the listing it is drawn from. */
const ZEROPS_SIDEBAR_SURFACE = {
  subject: "your projects",
  entity: "project",
  source: "zerops",
  checking: "Reading your projects…",
  negative: null,
} as const;

/** What one of the Mate tree's verbs is called with. */
type NoticeArgs = Parameters<NonNullable<SidebarZeropsTreeProps<never>["onNoticeAct"]>>;

/** What a closed phone menu reads: no application, no flow, no place. */
const NO_APPS: ReadonlyArray<string> = [];
const NO_APPLICATION_FLOWS: typeof shownApplicationFlowsAtom = Atom.make(() => new Map());
const NO_PLACE_LINES: typeof shownPlaceLinesAtom = Atom.make(() => new Map());
const NO_PROJECT_SITES: typeof shownProjectSitesAtom = Atom.make(() => new Map());
const NO_RELEASE_WAITS = Atom.make<ReturnType<typeof releaseWaits.derive>>([]);

export default function Sidebar() {
  const threads = useThreadShells();

  // HQ owns the menu rows. Platform inventory enriches names/state and access gates actions;
  // neither a sleeping container nor unfinished inventory changes placement membership.
  const zeropsSession = useZeropsSession();
  const zeropsSignedIn = zeropsSession.status === "signed-in";
  const { listing: zeropsListing, refresh: refreshZeropsCandidates } = useZeropsCandidates();
  const zeropsHeld = useMemo(() => heldCandidates(zeropsListing), [zeropsListing]);
  // Until HQ's first answer no row is drawn and the menu is loading; with HQ unreachable before
  // it, none is drawn either, and the header says why (`hqOutage`).
  const { rows: zeropsCandidates, state: zeropsMenuState } = useMenuRows(zeropsHeld.rows);
  const zeropsMenuComplete =
    zeropsHeld.complete && (zeropsMenuState === "known" || zeropsMenuState === "refused");
  const zeropsMenuReading =
    zeropsSession.organizationStatus === "selected" &&
    !zeropsMenuComplete &&
    zeropsMenuState !== "unreachable";
  const zeropsMade = useCreations();
  const sharedBirths = useSharedBirths();
  const orgId = zeropsSession.activeOrganization?.id;
  const stoppedCreations = useMemo(
    () => stoppedCreationsOf(zeropsMade, orgId),
    [zeropsMade, orgId],
  );
  const getBirth = useCallback(
    (birthId: string) => {
      const birth = sharedBirths.find(({ id }) => id === birthId);
      if (birth === undefined) return undefined;
      const { row, attention, waitsOnMaker } = sharedBirthPresentation(birth);
      return { line: row, attention, waitsOnMaker };
    },
    [sharedBirths],
  );
  // A Mate HQ is making is a row to draw before any project of its is listed (`menuTree`).
  const zeropsMenuComing = useAtomValue(menuComingAtom);
  // Whose each Mate is, for the badge on the corner of its face.
  const zeropsMateOwner = useZeropsMateOwners();
  // Until the listing may say "none", the tree says what it can instead.
  const zeropsNowMs = useNowMs();
  const zeropsPatient = useListingPatience(zeropsListing);
  const zeropsNotice = useMemo(
    () =>
      candidatesNotice(zeropsListing, ZEROPS_SIDEBAR_SURFACE, zeropsNowMs, {
        patient: zeropsPatient,
        // The page says the projects are read, once; the menu holds its rows' room quietly.
        readingSilent: true,
      }),
    [zeropsListing, zeropsNowMs, zeropsPatient],
  );
  // A Mate's conversation, from its row — the jump box opens it the same way.
  const openMate = useOpenMateAction();
  // Each project's flow — what its Mates have waiting, what its environments
  // run — drawn under the project as a timeline. What a release would put live
  // is no part of the menu: it is compared where a release is shown.
  // At a phone's width the menu is a sheet: closed, it draws no project, so it reads none of them.
  const { isMobile, openMobile, setOpen, setOpenMobile } = useSidebar();
  const zeropsMenuDrawn = !isMobile || openMobile;
  const zeropsProjectFlows = useProjectFlows(zeropsMenuDrawn ? "every" : NO_APPS).flows;
  // Each application's stops, changes and release, as the store answers them (`applicationFlow`).
  const zeropsApplicationFlows = useAtomValue(
    zeropsMenuDrawn ? shownApplicationFlowsAtom : NO_APPLICATION_FLOWS,
  );
  const zeropsApplicationFlow = useCallback(
    (groupId: string) => zeropsApplicationFlows.get(groupId),
    [zeropsApplicationFlows],
  );
  // Each application's places' lines (`placeLine`): the menu's chips and the headline read them.
  const zeropsPlaceLines = useAtomValue(zeropsMenuDrawn ? shownPlaceLinesAtom : NO_PLACE_LINES);
  const zeropsPlaceLine = useCallback(
    (groupId: string) => zeropsPlaceLines.get(groupId),
    [zeropsPlaceLines],
  );
  // Each application's places tag on its row (`projectSites`).
  const zeropsProjectSites = useAtomValue(
    zeropsMenuDrawn ? shownProjectSitesAtom : NO_PROJECT_SITES,
  );
  const zeropsSites = useCallback(
    (groupId: string) => zeropsProjectSites.get(groupId),
    [zeropsProjectSites],
  );
  // Each application's release that waits, its first production's included (`releaseWaits`).
  const releaseWaitsRead = useProjection(releaseWaits, useAccountOrgId(), NO_RELEASE_WAITS);
  const releaseApps = useMemo(() => new Map(releaseWaitsRead), [releaseWaitsRead]);
  const failedApps = useReleaseFailures();
  const zeropsSidebarFlow = useCallback(
    (groupId: string): SidebarProjectFlow | undefined => {
      const flow = zeropsProjectFlows.get(groupId);
      if (flow === undefined) return undefined;
      return {
        changeStandings: flow.changeStandings,
        environments: new Map(flow.environments.map((entry) => [entry.id, entry])),
        stageEnvironments: flow.stageEnvironments,
        // What its release mark says: HQ's one count of a release, its first production's too.
        releaseWaits: releaseApps.get(groupId),
      };
    },
    [releaseApps, zeropsProjectFlows],
  );
  const router = useRouter();
  const openGroup = useCallback(
    (groupId: string) => {
      if (isMobile) setOpenMobile(false);
      void router.navigate({ to: "/group/$groupId/settings", params: { groupId } });
    },
    [isMobile, router, setOpenMobile],
  );
  const openReview = useOpenReview();
  const zeropsSidebarFlowWithPages = useCallback(
    (groupId: string): SidebarProjectFlow | undefined => {
      const base = zeropsSidebarFlow(groupId);
      return base === undefined
        ? undefined
        : {
            ...base,
            onOpenChange: (change) => {
              openReview({ kind: "change", groupId, ...change });
            },
          };
    },
    [zeropsSidebarFlow, openReview],
  );
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  // HQ away: the menu draws the structure it last read and, past HQ's budget, says since when
  // (SPEC §6.2.3); the Mates' conversations go on without HQ.
  const zeropsHqOutage = useHqOutage(useAtomValue(shownHqListNavigationAtom), timestampFormat);
  const zeropsRetry = useAccountDataOptional()?.retry;
  const {
    projectId: activeZeropsProjectId,
    conversationKey: activeZeropsConversation,
    resolving: activeZeropsProjectResolving,
  } = useOpenMate();
  const activeSettings = useMatch({
    from: "/_chat/group/$groupId/settings",
    shouldThrow: false,
    select: ({ params, search }) => ({
      groupId: params.groupId,
      ...(search.mate === undefined ? {} : { mateKey: search.mate }),
    }),
    structuralSharing: true,
  });
  // The roster's Create button asks for the New project page beside the menu.
  const newProjectDoor = useNewProjectDoor();
  const openNewProject = useCallback(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
    void router.navigate({ to: "/zerops/new" });
  }, [isMobile, router, setOpenMobile]);

  // A Mate still coming up opens its own view, where it comes up — a New
  // project's first Mate, before the platform has made its project, by the
  // creation's own id.
  const openComingMate = useCallback(
    (projectId: string) => {
      if (isMobile) setOpenMobile(false);
      const made = zeropsMade.find((creation) => creation.birthId === projectId);
      if (
        (made !== undefined && made.projectId === null) ||
        sharedBirths.some((birth) => birth.id === projectId && birth.projectId === null)
      ) {
        void router.navigate(newProjectView(projectId));
        return;
      }
      void router.navigate(newMateView(projectId));
    },
    [isMobile, router, setOpenMobile, sharedBirths, zeropsMade],
  );

  const navigateToZeropsProjects = useCallback(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
    void router.navigate({ to: "/zerops" });
  }, [isMobile, router, setOpenMobile]);
  useOverviewKey(zeropsSignedIn ? navigateToZeropsProjects : undefined);
  const zeropsMenuProjects = useMenuProjects();
  // The Overview row: lit while the overview is open, its line the organization in one sentence.
  const zeropsOverviewOpen = useLocation({ select: (location) => location.pathname === "/zerops" });
  // While the menu is still reading, the line says nothing rather than "No projects yet".
  const zeropsHeadline = useMemo(
    () =>
      zeropsMenuComplete
        ? overviewHeadline(
            overviewProjectsOf({
              projects: zeropsMenuProjects,
              flows: zeropsProjectFlows,
              releaseFailures: failedApps,
              placeLines: zeropsPlaceLines,
            }),
          )
        : "",
    [failedApps, zeropsMenuComplete, zeropsMenuProjects, zeropsPlaceLines, zeropsProjectFlows],
  );
  // What each Mate is doing, off its attention — the one derivation the
  // projects screen reads too (`mateActivity.ts`), so a Mate says the same
  // thing in both places.
  const zeropsAgentActivity = useMatesActivity(true);
  const { actionsOf: getZeropsMateActions, dialogs: zeropsMateDialogs } =
    useSidebarMateActions(threads);
  // What a Mate's row says (`useMateRowActivity`): its attention, at rest
  // while that word is not of now.
  const zeropsRowActivity = useMateRowActivity(zeropsAgentActivity);
  // Whether a Mate's conversations are read: one with none says nothing was asked yet.
  const zeropsConversationsRead = useMateConversationsRead();
  // Whether a Mate is still in its first minutes, as the projects page says it.
  const zeropsComing = useMateComingOf(zeropsCandidates);
  // "Ask <your Mate> to fix it" from the production chip's menu (S6).
  // The person's Chief, kept out of the listing for a top of its own.
  const zeropsChief = useAtomValue(ownChiefCandidateAtom);
  // Whose Mates the menu lists (the account menu's Mine / Everyone): the
  // tree and the waiting faces read the same answer.
  const [zeropsMateScope, setZeropsMateScope] = useMateScope();
  const showEveryoneMates = useCallback(() => setZeropsMateScope("everyone"), [setZeropsMateScope]);
  const zeropsMine = useMineMates();
  // A project only Platform holds is never one of the Mates: the tree draws it as a plain row to
  // its page there, only once the person asked for them from the line under the list.
  const [zeropsPlatformProjects, setZeropsPlatformProjects] = usePlatformProjects();
  const showZeropsPlatformProjects = useCallback(
    (shown: boolean) => setZeropsPlatformProjects(shown ? "shown" : "hidden"),
    [setZeropsPlatformProjects],
  );
  const zeropsPlacementKnown = useAtomValue(hqPlacementKnownAtom);
  const zeropsPlatformProject = useCallback(
    (candidate: (typeof zeropsCandidates)[number]) =>
      isPlatformProject(candidate.project, {
        placementKnown: zeropsPlacementKnown,
        active: candidate.project.id === activeZeropsProjectId,
      }),
    [activeZeropsProjectId, zeropsPlacementKnown],
  );
  const zeropsShown = useCallback(
    (candidate: (typeof zeropsCandidates)[number]) =>
      !zeropsPlatformProject(candidate) &&
      shownInScope(
        zeropsMateScope,
        zeropsMine,
        candidate.project.id,
        candidate.project.id === activeZeropsProjectId,
      ),
    [activeZeropsProjectId, zeropsMine, zeropsMateScope, zeropsPlatformProject],
  );
  // The tree's verbs, the same functions from render to render: the tree and its rows are
  // memoised, and a streaming Mate re-renders this whole menu on every shell event.
  const onZeropsNoticeAct = useCallback(
    (...[affordance]: NoticeArgs) => {
      if (affordance.kind === "go-to-projects") navigateToZeropsProjects();
      else refreshZeropsCandidates();
    },
    [navigateToZeropsProjects, refreshZeropsCandidates],
  );
  // The menu's top row is the person's Chief: its conversation once it is listed, else the Chief
  // page, where it is set up.
  const zeropsChiefPageOpen = useLocation({ select: (location) => location.pathname === "/chief" });
  const openChiefPage = useCallback(() => {
    if (isMobile) setOpenMobile(false);
    void router.navigate({ to: "/chief" });
  }, [isMobile, router, setOpenMobile]);
  const zeropsListed = zeropsCandidates;
  // Who is coming and each row's actions: the same getters while they
  // answer the same for every Mate listed. Both are built off shared state — every Mate's link,
  // every write under way — and were rebuilt, and the whole list drawn again, three times as one
  // conversation opened.
  const zeropsListedComing = useStandingGetter(
    zeropsComing,
    zeropsListed,
    listedMateKey,
    sameAsRead,
  );
  const zeropsActionsOf = useCallback(
    (candidate: (typeof zeropsCandidates)[number]) =>
      getZeropsMateActions(candidate, zeropsRowActivity(candidate)),
    [getZeropsMateActions, zeropsRowActivity],
  );
  const zeropsListedActions = useStandingGetter(zeropsActionsOf, zeropsListed, listedMateKey);
  const chiefSetupLine = useChiefSetupLine();
  // What the top row paints before HQ says: the Chief the last visit had (it grants nothing).
  const paintedChief = usePaintedOwnChief();
  const [chiefStoodAtFirst] = useState(() => typeof paintedChief === "string");
  const onZeropsSelect = useCallback(
    (candidate: (typeof zeropsCandidates)[number]) => {
      if (isMobile) {
        setOpenMobile(false);
      }
      openMate(candidate);
    },
    [isMobile, openMate, setOpenMobile],
  );
  // What every row of the list is handed to call: the same functions for the menu's life, so
  // opening another Mate redraws the two rows whose state changed, not each row for a new handler.
  const zeropsRowVerbs = useStableHandlers({
    select: onZeropsSelect,
  });
  // What waits on the viewer (`useViewerWaits`), the overview's tab and cards read the same: the
  // Needs you row, the header's count and the rail; ⌥↓ goes to the next.
  const zeropsWaiting = useViewerWaits();
  useWaitingNext({
    items: zeropsWaiting.items,
    activeProjectId: activeZeropsProjectId,
    beforeReveal: isMobile
      ? () => {
          setOpenMobile(true);
        }
      : undefined,
    enabled: zeropsSignedIn,
  });
  const zeropsListLoading = menuDrawsLoadingRows({
    candidates: zeropsCandidates,
    coming: zeropsMenuComing,
    complete: zeropsMenuComplete,
    reading: zeropsMenuReading,
    notice: zeropsNotice,
  });
  const zeropsListHeld = useZeropsListHeld({ zeropsListLoading });
  // The words of the rail's count: the rail covered by the open menu keeps its last drawing
  // (`SidebarStage`) until they change, so its count never names what no longer waits.
  const zeropsRailWaits = useMemo(
    () =>
      zeropsListHeld || zeropsWaiting.count === 0
        ? ""
        : waitingCountWords(needsYouList(zeropsWaiting.items), zeropsWaiting.count).label,
    [zeropsListHeld, zeropsWaiting.count, zeropsWaiting.items],
  );
  // Where a Needs you row goes: a Mate's conversation, its crew's card there, an asked task, the
  // Board.
  const openAskedTask = useOpenAskedTask();
  const zeropsWaitLabels = useMemo(
    () => ({
      onOpenMate: (projectId: string, then?: (conversation: ScopedThreadRef) => void) => {
        const candidate = zeropsCandidates.find((item) => item.project.id === projectId);
        if (candidate === undefined) return;
        if (isMobile) setOpenMobile(false);
        openMate(candidate, then);
      },
      // A crew's ask is answered on its task's card, in the conversation its run reports to: the
      // Crew tab opens with the Mate and shows that card (`crewTaskCardOf`), scrolled to and rung.
      onOpenCrew: (projectId: string, crewId: string | null) => {
        const candidate = zeropsCandidates.find((item) => item.project.id === projectId);
        if (candidate === undefined) return;
        if (isMobile) setOpenMobile(false);
        openMate(candidate, (conversation) => {
          openCrewTask(conversation, crewId);
        });
      },
      onOpenAskedTask: openAskedTask,
      onOpenBoard: (appId: string, taskId: string) => {
        if (isMobile) setOpenMobile(false);
        void router.navigate({
          to: "/group/$groupId/board",
          params: { groupId: appId },
          search: { work: taskWorkKey(taskId) },
        });
      },
    }),
    [openAskedTask, isMobile, openMate, router, setOpenMobile, zeropsCandidates],
  );
  // Closed on a desktop, the menu is a rail of tiles: the same projects, in the menu's order.
  const zeropsProjectName = useCallback(
    (groupId: string) => zeropsMenuProjects.find((project) => project.id === groupId)?.name,
    [zeropsMenuProjects],
  );
  const zeropsRailTiles = useRailTiles({
    candidates: zeropsListed,
    activityOf: zeropsRowActivity,
    comingOf: zeropsListedComing,
    birthOf: getBirth,
    shown: zeropsShown,
    ownerOf: zeropsMateOwner,
    projectName: zeropsProjectName,
    waiting: zeropsWaiting.items,
    activeProjectId: activeZeropsProjectId,
  });

  // The person's Chief, as the open menu's first row or the rail's tile — once it exists or is
  // being set up. Before that the account menu offers it (`useChiefSetupEntry`). What waits on the
  // person counts in the open menu's headline, and on the rail's tile.
  const zeropsChiefShown =
    zeropsSignedIn &&
    chiefTopShown({
      // With no Chief remembered (a first visit) its row comes with the menu's fill, not alone
      // in the moment HQ's directory names it.
      own:
        zeropsListHeld && !chiefStoodAtFirst
          ? undefined
          : zeropsChief === undefined
            ? paintedChief
            : zeropsChief.project.id,
      setup: chiefSetupLine,
    });
  const zeropsChiefTop = (tile: boolean) =>
    zeropsChiefShown ? (
      <SidebarChiefTop
        chief={zeropsChief}
        coming={zeropsChief === undefined ? undefined : zeropsComing(zeropsChief)}
        conversationsRead={
          zeropsChief !== undefined && zeropsConversationsRead(zeropsChief) === true
        }
        currentMate={zeropsChief !== undefined && activeZeropsProjectId === zeropsChief.project.id}
        currentPage={zeropsChiefPageOpen}
        onOpenMate={onZeropsSelect}
        onOpenPage={openChiefPage}
        setup={chiefSetupLine}
        tile={tile}
        timestampFormat={timestampFormat}
      />
    ) : undefined;
  // The account has nothing yet: the menu draws only what it can do there.
  const zeropsFirstRun = useAccountFirstRun();
  // Search and the +, on the open menu's top row and the rail's.
  const zeropsJump = (
    <SidebarJumpButton
      onJump={() => {
        // A phone's menu steps aside for the box, and comes back
        // to show what is found in it (`SidebarRevealBridge`).
        if (isMobile) setOpenMobile(false);
        openCommandPalette();
      }}
      shortcut={shortcutLabelForCommand(keybindings, "commandPalette.toggle") ?? undefined}
    />
  );
  const zeropsCreate = zeropsSignedIn ? (
    <SidebarCreateButton
      onNewProject={newProjectDoor.kind === "offered" ? openNewProject : undefined}
      why={newProjectDoor.kind === "off" ? newProjectDoor.why : undefined}
    />
  ) : null;
  // The closed menu on a desktop; the open one stays drawn under it (`SidebarStage`).
  const zeropsRail = isMobile ? null : (
    <SidebarRail
      account={
        <SidebarZeropsAccountRow
          chiefIcon={<Building2Icon />}
          collapsed
          destinationIcon={sidebarAccountDestinationIcon}
        />
      }
      create={zeropsCreate}
      find={
        // At the account's first run there is nothing to search or narrow.
        zeropsSignedIn && !zeropsFirstRun ? (
          <>
            {zeropsJump}
            <SidebarScopeButton onScope={setZeropsMateScope} scope={zeropsMateScope} />
          </>
        ) : undefined
      }
      activeProjectId={activeZeropsProjectId}
      chief={zeropsChiefTop(true)}
      headline={zeropsHeadline}
      onFold={zeropsRailTiles.fold}
      onOpenMenu={() => {
        setOpen(true);
      }}
      onOverview={navigateToZeropsProjects}
      onOpenComing={openComingMate}
      onSelect={zeropsWaitLabels.onOpenMate}
      openShortcut={shortcutLabelForCommand(keybindings, "sidebar.toggle") ?? undefined}
      overviewCurrent={zeropsOverviewOpen}
      showMark={!(isElectron && isMacPlatform(navigator.platform))}
      tiles={zeropsRailTiles.tiles}
      verbs={zeropsWaitLabels}
      // Counted on the rail's Overview; the open menu counts it in its headline.
      waiting={zeropsListHeld ? [] : zeropsWaiting.items}
      waitingCount={zeropsListHeld ? 0 : zeropsWaiting.count}
    />
  );
  return (
    <SidebarStage
      rail={zeropsRail}
      railHolds={`${String(zeropsRailTiles.tiles.length)} ${zeropsRailWaits}`}
    >
      <SidebarChromeHeader
        brand={
          zeropsSignedIn ? (
            <>
              <SidebarOverviewLink current={zeropsOverviewOpen} />
              {/* What waits on the person, counted beside Overview: its own door to the list. */}
              {!zeropsFirstRun && !zeropsListHeld && zeropsWaiting.count > 0 ? (
                <SidebarWaitingCount
                  seat="head"
                  count={zeropsWaiting.count}
                  items={zeropsWaiting.items}
                  verbs={zeropsWaitLabels}
                />
              ) : null}
            </>
          ) : undefined
        }
        isElectron={isElectron}
        status={
          zeropsHqOutage === null ? undefined : (
            <SidebarHqStatus
              compact={zeropsSignedIn}
              kind={zeropsHqOutage.kind}
              line={zeropsHqOutage.line}
              onAgain={zeropsHqOutage.again ? zeropsRetry : undefined}
            />
          )
        }
        actions={
          zeropsSignedIn ? (
            // At the account's first run there is nothing to search or narrow: only the +.
            zeropsFirstRun ? (
              zeropsCreate
            ) : (
              <>
                <SidebarScopeButton onScope={setZeropsMateScope} scope={zeropsMateScope} />
                {zeropsJump}
                {zeropsCreate}
              </>
            )
          ) : undefined
        }
      />
      {/* At the first run the menu's empty place fills what the list leaves, its words centred there. */}
      <SidebarContent className={zeropsFirstRun ? "min-h-full" : undefined}>
        <SidebarGroup variant="list">
          {zeropsChiefTop(false)}
          {zeropsSignedIn && !zeropsFirstRun ? (
            <SidebarZeropsTree
              hold={zeropsListHeld}
              onShowEveryone={zeropsMateScope === "mine" ? showEveryoneMates : undefined}
              activeProjectId={activeZeropsProjectId}
              activeSettings={activeSettings}
              activeProjectResolving={activeZeropsProjectResolving}
              activeConversation={activeZeropsConversation}
              candidates={zeropsListed}
              complete={zeropsMenuComplete}
              notice={zeropsNotice}
              reading={zeropsMenuReading}
              onNoticeAct={onZeropsNoticeAct}
              getComing={zeropsListedComing}
              onOpenComing={openComingMate}
              onBrowseProjects={navigateToZeropsProjects}
              newProjectDoor={newProjectDoor}
              onNewProject={openNewProject}
              getFlow={zeropsSidebarFlowWithPages}
              getApplicationFlow={zeropsApplicationFlow}
              getPlaceLine={zeropsPlaceLine}
              getProjectSites={zeropsSites}
              getOwner={zeropsMateOwner}
              getMateActions={zeropsListedActions}
              getBirth={getBirth}
              stoppedCreations={stoppedCreations}
              shown={zeropsShown}
              scope={zeropsMateScope}
              platformProject={zeropsPlatformProject}
              showPlatformProjects={zeropsPlatformProjects === "shown"}
              onShowPlatformProjects={showZeropsPlatformProjects}
              timestampFormat={timestampFormat}
              onOpenGroup={openGroup}
              getActivity={zeropsRowActivity}
              keyedReadings
              getConversationsRead={zeropsConversationsRead}
              onSelect={zeropsRowVerbs.select}
            />
          ) : null}
        </SidebarGroup>
        {zeropsFirstRun ? <SidebarFirstRunHint /> : null}
      </SidebarContent>
      {/* At the first run the menu's foot says the free tier's room and what a top-up unlocks. */}
      {zeropsFirstRun ? <SidebarFreeTier /> : null}
      {/* Account notices sit above the pinned footer controls; without one,
          only the normal list-to-footer gutter remains. */}
      {zeropsSignedIn ? <AccountVoiceLine /> : null}
      <SidebarChromeFooter />
      {zeropsMateDialogs}
    </SidebarStage>
  );
}
