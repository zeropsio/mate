import { useOpenReview } from "~/zerops/review";
import { ownChiefCandidateAtom } from "~/zerops/useZeropsCandidates";
import { useOpenAskedTask } from "../zerops/useBoardTasks";
import { shownHqListNavigationAtom, shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Building2Icon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocation, useRouter } from "@tanstack/react-router";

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
import { newMateView, useAddAutomatedMates, useAddMate } from "../zerops/newMate";
import { useNewProjectDoor } from "../zerops/addMateDoor";
import { useOpenPutLive } from "../zerops/putLive";
import { applicationOperationsAtom } from "../zerops/useEnvironmentOperation";
import { useNeedsYou } from "~/zerops/useNeedsYou";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { releaseProgressOf } from "~/zerops/putLive.logic";
import { useAddEnvironment } from "../zerops/useAddEnvironment";
import { useTeamOffers } from "../zerops/usePlatformCapabilities";
import { useCreations } from "../zerops/creations";
import { newProjectView } from "../zerops/newProjectBirth";
import { useSharedBirths } from "../zerops/sharedBirths";
import {
  useMateComingOf,
  useMateConversationsRead,
  useMateRowActivity,
} from "../zerops/useMenuMateReadings";
import { useAskMateToFix } from "../zerops/fixRequest";
import { useZeropsCandidates } from "../zerops/useZeropsCandidates";
import { useMenuRows } from "../zerops/useMenuRows";
import { menuComingAtom } from "../zerops/menuRows";
import { useZeropsMateOwners } from "../zerops/useZeropsMateOwners";
import { useZeropsSession } from "../zerops/ZeropsSessionProvider";
import { AccountVoiceLine } from "./zerops/AccountVoiceLine";
import { useListingPatience } from "../zerops/useListingPatience";
import { useHqOutage } from "../zerops/hqNavigation";
import { useAccountDataOptional } from "../zerops/ZeropsAccountData";
import { useNowMs } from "../zerops/useNowMs";
import {
  SidebarHqStatus,
  SidebarZeropsTree,
  type SidebarProjectFlow,
  type SidebarZeropsTreeProps,
} from "./zerops/SidebarZeropsTree";
import { rollbacksOf } from "./zerops/SidebarProductionChip.logic";
import { useMatesActivity } from "../zerops/useZeropsAgentActivity";
import { useSidebarMateMenus } from "./zerops/mateActions/useSidebarMateMenus";
import { menuDrawsLoadingRows } from "./zerops/SidebarProjects.logic";
import { SidebarWaitingCount } from "./zerops/SidebarWaiting";
import { useViewerWaits, useWaitingNext } from "./zerops/useSidebarWaiting";
import { shownInScope, useMateScope } from "../zerops/mateScope";
import {
  hqPlacementKnownAtom,
  isPlatformProject,
  usePlatformProjects,
} from "../zerops/platformProjects";
import { SidebarScopeButton } from "./zerops/SidebarScopeButton";
import { SidebarJumpButton } from "./zerops/SidebarJumpButton";
import { openCrewTab } from "../zerops/crew/crewTab";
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
import type { CanonicalEnvironmentRow } from "@t3tools/client-runtime/zerops";
import { candidatesNotice, heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useZeropsListHeld } from "./useZeropsListHeld";
import { SidebarFirstRunHint } from "./zerops/SidebarFirstRunHint";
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
type TreeVerbArgs<K extends "onNoticeAct" | "onSetUp" | "onAskToFix"> = Parameters<
  NonNullable<SidebarZeropsTreeProps<never>[K]>
>;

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
  // A Mate HQ is making is a row to draw before any project of its is listed (`menuTree`).
  const zeropsMenuComing = useAtomValue(menuComingAtom);
  // Whose each Mate is, for the badge on the corner of its face.
  const zeropsMateOwner = useZeropsMateOwners();
  // Each container's health, as the container store holds it — the tree's
  // "some Mate in the group is up" part of *Put it live*'s gate.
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
  const zeropsProjectFlows = useProjectFlows("every").flows;
  // Production being made by Put it live is released by it: no row or header asks for a release
  // meanwhile (the onboarding run's "Release 2" beside "Making production").
  const applicationOperations = useAtomValue(applicationOperationsAtom);
  const { items: needsItems } = useNeedsYou();
  const releaseApps = useMemo(
    () =>
      new Set(
        needsItems.flatMap((item) =>
          item.kind === "release" && item.action === "release" ? [item.appId] : [],
        ),
      ),
    [needsItems],
  );
  const zeropsSidebarFlow = useCallback(
    (groupId: string): SidebarProjectFlow | undefined => {
      const flow = zeropsProjectFlows.get(groupId);
      if (flow === undefined) return undefined;
      const putLive = applicationOperations.get(groupId);
      const rollbacks = rollbacksOf(flow.releases);
      return {
        pullRequests: flow.pullRequests,
        changeStandings: flow.changeStandings,
        // The pull requests that have landed on `main`: without it `groupFlow`
        // never sees a group's own merged code, so it read `main` as empty.
        merged: flow.merged,
        environments: new Map(flow.environments.map((entry) => [entry.id, entry])),
        ladder: flow.ladder,
        stageEnvironments: flow.stageEnvironments,
        releaseOffered: releaseApps.has(groupId),
        // What a release would put in front of people: the count the
        // chips' menus say waits for production.
        releaseContents: flow.release.contents,
        releaseSummary: flow.release.summary,
        releaseUntold: flow.release.untold,
        mateTier: flow.mateTier,
        outside: flow.outside,
        // Until HQ answers the releases, production's chip says only what the platform says.
        releasesKnown: flow.releasesKnown,
        // The release that did not go through, which turns the chip amber.
        releaseFailure: flow.releaseFailure,
        // HQ's roll backs: production's chip says one on its way by what it goes back to.
        releaseRollbacks: rollbacks,
        releaseProgress: releaseProgressOf({ putLive, rollbacks, inFlight: flow.release.inFlight }),
        // What the project menu's *Add stage* and *Put it live* are offered from.
        recipeRead: flow.recipeRead,
        recipeTiers: flow.recipeTiers,
        // The version a release would tag.
        releaseTag: flow.release.suggestion,
        // The release on its way, which production's chip and menu say.
        releaseInFlight: flow.release.inFlight,
      };
    },
    [applicationOperations, releaseApps, zeropsProjectFlows],
  );
  const router = useRouter();
  const { isMobile, setOpen, setOpenMobile } = useSidebar();
  /** A stop's page, in place of the thread — the sidebar stays where it is. */
  const openStop = useCallback(
    (groupId: string, row: CanonicalEnvironmentRow) => {
      void router.navigate({
        to: "/group/$groupId/$projectId",
        params: { groupId, projectId: row.id },
      });
    },
    [router],
  );
  const openGroup = useCallback(
    (groupId: string) => {
      void router.navigate({ to: "/group/$groupId/settings", params: { groupId } });
    },
    [router],
  );
  const openReview = useOpenReview();
  const zeropsSidebarFlowWithPages = useCallback(
    (groupId: string): SidebarProjectFlow | undefined => {
      const base = zeropsSidebarFlow(groupId);
      return base === undefined
        ? undefined
        : {
            ...base,
            onOpenStop: (row) => {
              openStop(groupId, row);
            },
            onOpenChange: (change) => {
              openReview({ kind: "change", groupId, ...change });
            },
          };
    },
    [zeropsSidebarFlow, openStop, openReview],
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
  // The roster's Create button asks for the New project page beside the menu.
  const newProjectDoor = useNewProjectDoor();
  const openNewProject = useCallback(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
    void router.navigate({ to: "/zerops/new" });
  }, [isMobile, router, setOpenMobile]);

  // A project's menu asks for a Mate in that project: the New Mate
  // dialog opens over whatever is on screen (`ZeropsNewMateHost`).
  const addMate = useAddMate();
  // "Add stage": the projects page's own form, opened there; "Put it live": its sheet, here.
  const addEnvironment = useAddEnvironment();
  const openPutLive = useOpenPutLive();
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
  // A project's ··· brings people into it: the invitation, the project picked.
  const teamOffered = useTeamOffers();
  const inviteToProject = useCallback(
    (groupId: string) => {
      if (isMobile) setOpenMobile(false);
      void router.navigate({ to: "/settings/team/invite", search: { project: groupId } });
    },
    [isMobile, router, setOpenMobile],
  );

  const zeropsMenuProjects = useMenuProjects();
  useHqAppDetailHold(
    zeropsMenuProjects.map(({ id }) => id),
    "hqAppWork",
  );
  const addAutomatedMates = useAddAutomatedMates();
  const onZeropsNewAutomatedMates = useCallback(
    (groupId: string) => {
      if (isMobile) setOpenMobile(false);
      addAutomatedMates(groupId);
    },
    [addAutomatedMates, isMobile, setOpenMobile],
  );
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
              candidates: zeropsCandidates,
            }),
          )
        : "",
    [zeropsCandidates, zeropsMenuComplete, zeropsMenuProjects, zeropsProjectFlows],
  );
  // What each Mate is doing, off its attention — the one derivation the
  // projects screen reads too (`mateActivity.ts`), so a Mate says the same
  // thing in both places.
  const zeropsAgentActivity = useMatesActivity(true);
  // Each Mate's own menu: the projects screen's verbs, and this viewer's own.
  const zeropsMateMenus = useSidebarMateMenus({ threads });
  // What a Mate's row says (`useMateRowActivity`): its attention, at rest
  // while that word is not of now.
  const zeropsRowActivity = useMateRowActivity(zeropsAgentActivity);
  // Whether a Mate's conversations are read: one with none says nothing was asked yet.
  const zeropsConversationsRead = useMateConversationsRead();
  // Whether a Mate is still in its first minutes, as the projects page says it.
  const zeropsComing = useMateComingOf(zeropsCandidates);
  // "Ask <your Mate> to fix it" from the production chip's menu (S6).
  const askMateToFix = useAskMateToFix();
  // The person's Chief, kept out of the listing for a top of its own.
  const zeropsChief = useAtomValue(ownChiefCandidateAtom);
  // Whose Mates the menu lists (the account menu's Mine / Everyone): the
  // tree and the waiting faces read the same answer.
  const [zeropsMateScope, setZeropsMateScope] = useMateScope();
  const showEveryoneMates = useCallback(() => setZeropsMateScope("everyone"), [setZeropsMateScope]);
  const zeropsPersonFacts = useAtomValue(shownHqPersonFactsAtom);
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
        zeropsPersonFacts[candidate.project.id]?.mine,
        candidate.project.id === activeZeropsProjectId,
      ),
    [activeZeropsProjectId, zeropsPersonFacts, zeropsMateScope, zeropsPlatformProject],
  );
  // The tree's verbs, the same functions from render to render: the tree and its rows are
  // memoised, and a streaming Mate re-renders this whole menu on every shell event.
  const onZeropsNoticeAct = useCallback(
    (...[affordance]: TreeVerbArgs<"onNoticeAct">) => {
      if (affordance.kind === "go-to-projects") navigateToZeropsProjects();
      else refreshZeropsCandidates();
    },
    [navigateToZeropsProjects, refreshZeropsCandidates],
  );
  const onZeropsSetUp = useCallback(
    (...[groupId, tier]: TreeVerbArgs<"onSetUp">) => {
      if (isMobile) setOpenMobile(false);
      // Production is put live over what is on screen; a stage is the projects page's form.
      if (tier === "production") {
        openPutLive(groupId);
        return;
      }
      addEnvironment(groupId, tier);
    },
    [addEnvironment, isMobile, openPutLive, setOpenMobile],
  );
  const onZeropsAskToFix = useCallback(
    (...[mateProjectId, problem]: TreeVerbArgs<"onAskToFix">) => {
      if (isMobile) setOpenMobile(false);
      askMateToFix(mateProjectId, problem);
    },
    [askMateToFix, isMobile, setOpenMobile],
  );
  // The menu's top row is the person's Chief: its conversation once it is listed, else the Chief
  // page, where it is set up.
  const zeropsChiefPageOpen = useLocation({ select: (location) => location.pathname === "/chief" });
  const openChiefPage = useCallback(() => {
    if (isMobile) setOpenMobile(false);
    void router.navigate({ to: "/chief" });
  }, [isMobile, router, setOpenMobile]);
  const zeropsListed = zeropsCandidates;
  // Who is coming, and each row's menu, as the list is handed them: the same getters while they
  // answer the same for every Mate listed. Both are built off shared state — every Mate's link,
  // every write under way — and were rebuilt, and the whole list drawn again, three times as one
  // conversation opened.
  const zeropsListedComing = useStandingGetter(
    zeropsComing,
    zeropsListed,
    listedMateKey,
    sameAsRead,
  );
  const getZeropsMateActions = zeropsMateMenus.getMateActions;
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
  const onZeropsOpenCrew = useCallback(
    (candidate: (typeof zeropsCandidates)[number], setUp: boolean) => {
      if (isMobile) setOpenMobile(false);
      openMate(candidate, (conversation) => {
        openCrewTab(conversation, { setUp });
      });
    },
    [isMobile, openMate, setOpenMobile],
  );
  // What every row of the list is handed to call: the same functions for the menu's life, so
  // opening another Mate redraws the two rows whose state changed, not each row for a new handler.
  const zeropsRowVerbs = useStableHandlers({
    select: onZeropsSelect,
    openCrew: onZeropsOpenCrew,
    askToFix: onZeropsAskToFix,
  });
  // What waits on the viewer (`useViewerWaits`), the overview's tab and cards read the same: the
  // Waiting on you row, the header's count and the rail; ⌥↓ goes to the next.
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
  // What the Waiting on you list asks of the menu: a Mate's conversation, and its fix request.
  const openAskedTask = useOpenAskedTask();
  const zeropsWaitLabels = useMemo(
    () => ({
      onOpenMate: (projectId: string) => {
        const candidate = zeropsCandidates.find((item) => item.project.id === projectId);
        if (candidate !== undefined) onZeropsSelect(candidate);
      },
      onOpenCrew: (projectId: string) => {
        const candidate = zeropsCandidates.find((item) => item.project.id === projectId);
        if (candidate !== undefined) onZeropsOpenCrew(candidate, false);
      },
      onOpenAskedTask: openAskedTask,
      onOpenBoard: (appId: string, taskId: string) => {
        if (isMobile) setOpenMobile(false);
        void router.navigate({
          to: "/group/$groupId/board",
          params: { groupId: appId },
          search: { task: taskId },
        });
      },
      onAskToFix: onZeropsAskToFix,
    }),
    [
      openAskedTask,
      isMobile,
      onZeropsAskToFix,
      onZeropsOpenCrew,
      onZeropsSelect,
      router,
      setOpenMobile,
      zeropsCandidates,
    ],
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
    birthOf: zeropsMateMenus.getBirth,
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
      waitingCounts={zeropsWaiting.counts}
    />
  );
  return (
    <SidebarStage rail={zeropsRail} railHolds={zeropsRailTiles.tiles.length}>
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
                  counts={zeropsWaiting.counts}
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
      <SidebarContent>
        <SidebarGroup variant="list">
          {zeropsChiefTop(false)}
          {zeropsSignedIn && !zeropsFirstRun ? (
            <SidebarZeropsTree
              hold={zeropsListHeld}
              onShowEveryone={zeropsMateScope === "mine" ? showEveryoneMates : undefined}
              activeProjectId={activeZeropsProjectId}
              activeProjectResolving={activeZeropsProjectResolving}
              activeConversation={activeZeropsConversation}
              candidates={zeropsListed}
              complete={zeropsMenuComplete}
              notice={zeropsNotice}
              reading={zeropsMenuReading}
              onNoticeAct={onZeropsNoticeAct}
              onAddMate={addMate}
              onAddAutomatedMates={onZeropsNewAutomatedMates}
              onInvite={teamOffered.invite ? inviteToProject : undefined}
              onSetUp={onZeropsSetUp}
              getComing={zeropsListedComing}
              onOpenComing={openComingMate}
              onBrowseProjects={navigateToZeropsProjects}
              newProjectDoor={newProjectDoor}
              onNewProject={openNewProject}
              onAskToFix={zeropsRowVerbs.askToFix}
              getFlow={zeropsSidebarFlowWithPages}
              getOwner={zeropsMateOwner}
              getMateActions={zeropsListedActions}
              getBirth={zeropsMateMenus.getBirth}
              shown={zeropsShown}
              platformProject={zeropsPlatformProject}
              showPlatformProjects={zeropsPlatformProjects === "shown"}
              onShowPlatformProjects={showZeropsPlatformProjects}
              timestampFormat={timestampFormat}
              onOpenGroup={openGroup}
              getActivity={zeropsRowActivity}
              keyedReadings
              getConversationsRead={zeropsConversationsRead}
              onSelect={zeropsRowVerbs.select}
              onOpenCrew={zeropsRowVerbs.openCrew}
            />
          ) : null}
          {zeropsFirstRun ? <SidebarFirstRunHint /> : null}
          {/* The dialogs a Mate's own menu opens: rename, hand over, move. */}
          {zeropsSignedIn ? zeropsMateMenus.dialogs : null}
        </SidebarGroup>
      </SidebarContent>
      {/* Account notices sit above the pinned footer controls; without one,
          only the normal list-to-footer gutter remains. */}
      {zeropsSignedIn ? <AccountVoiceLine /> : null}
      <SidebarChromeFooter />
    </SidebarStage>
  );
}
