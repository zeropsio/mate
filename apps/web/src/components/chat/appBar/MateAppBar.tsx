/**
 * A project's app bar: reads what each part says from its one owner (HQ's tasks and application
 * work, the Mate's standing, its crew's run, the release offer), asks `mateBar` for the answer,
 * and wires each part's press as `pillParts` answers for where the person stands (`here`). With a
 * current Mate it is `MateAppBar`; without one, `ProjectAppBar`. It decides nothing itself.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops";
import { crewMenuFailureWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import { builderPieces } from "@t3tools/client-runtime/zerops/crew/builderWork";
import { crewSeatOpens } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewAsking, crewPiecesCounted } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { workLadder } from "@t3tools/client-runtime/zerops/work/workLadder";
import {
  MATE_BAR_WORDS,
  mateBar,
  mateBarSeats,
  workSiteOf,
  type MateBarCrew,
  type MateBarCrewInput,
  type MateBarRow,
  type MateBarWork,
} from "@t3tools/client-runtime/zerops/mateBar";
import { releaseMeterOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { PillHere } from "@t3tools/client-runtime/zerops/pillParts";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useMemo,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";

import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import { mateSettingsOf } from "~/components/settingsNext/mates/mates.logic";
import { crewCopies } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { useCrewReviewer } from "~/components/zerops/crew/useCrewReader";
import { useCrewTry } from "~/components/zerops/crew/useCrewTry";
import { ProjectPlacesPopover } from "~/components/zerops/ProjectPlaces";
import { panelLaunches } from "~/components/zerops/watcherPanel.logic";
import { useProjectMarkFaces } from "~/components/zerops/useProjectMarkFaces";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import type { MateFaceProps } from "~/components/zerops/primitives";
import {
  useZeropsMateStanding,
  type MateStandingLine,
} from "~/components/zerops/SidebarProjectReview.logic";
import { panelDraws } from "~/components/zerops/watcherPanel.logic";
import { useReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import {
  SurfaceMenuItems,
  SurfaceSheetRows,
  type SurfaceAction,
} from "~/components/RightPanelTabs";
import { stackedThreadToast, toastManager } from "~/lib/toasts";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import { crewCommands } from "~/zerops/crew/crewCommands";
import { crewOfThread, openCrewTab, openCrewView } from "~/zerops/crew/crewTab";
import { useCrew, useCrewsOfMate } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { crewFailureSentence } from "~/zerops/crew/useCrewCommand";
import { useCrewRunTask } from "~/zerops/crew/useCrewRunTask";
import { mateFace } from "~/zerops/mateFace.logic";
import { mateProjectPage, type ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAppWork } from "~/zerops/useAppWork";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { useAppsEnvironments } from "~/zerops/projectFlows";
import { useMateMainConversation, useOpenAskedTask } from "~/zerops/useBoardTasks";
import { useMateFaceFacts } from "~/zerops/useMateFace";
import { useMateHeaderCues } from "~/zerops/useMateMoments";
import { useMateWatching } from "~/zerops/useMateReadOnly";
import { useOpenReview } from "~/zerops/review";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useOpenAddress } from "~/zerops/openInMatePanel";
import { useRightPanelStore } from "~/rightPanelStore";
import { useAppTaskSource, useBoardWaits } from "~/zerops/useTaskSourceSettings";

import { ConversationOpeningAvatar } from "../ConversationOpeningStage";
import { AppBarView, type BarFace } from "./AppBar";
import {
  CrewPopover,
  MatePopover,
  type CrewPopoverCrewmate,
  type MatePopoverRow,
} from "./AppBarPopovers";

/**
 * Where a Mate's pill stands in its header: centred on the header's whole width. Below md the
 * menu's opener holds the corner, so the pill starts where the header's words do.
 */
export function AppBarSeat({ children }: { readonly children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center max-md:ps-(--workspace-titlebar-content-left) md:items-start md:pt-3">
      {children}
    </div>
  );
}

const NO_SIDE_PANEL: AppBarSidePanel = {
  actions: [],
  open: new Set(),
  isOpen: false,
  shortcut: null,
};
/**
 * A Mate's pill while its conversation is on its way (`MateLinkStage`): what is known without the
 * conversation stands from the first frame, held still until the conversation takes over.
 */
export function MateAppBarStandIn({
  environmentId,
  mate,
  watching,
}: {
  readonly environmentId: EnvironmentId;
  readonly mate: ZeropsMateIdentity;
  readonly watching: boolean;
}) {
  return (
    <AppBarSeat>
      <span className="contents" inert>
        <MateAppBar
          crewmateHandle={null}
          environmentId={environmentId}
          mate={mate}
          onStartFresh={null}
          sidePanel={NO_SIDE_PANEL}
          threadId={null}
          watching={watching}
        />
      </span>
    </AppBarSeat>
  );
}

/** What the side panel press lists and whether the panel stands open (ChatView's). */
export interface AppBarSidePanel {
  readonly actions: readonly SurfaceAction[];
  /** The pages standing open in the panel, by kind. */
  readonly open: ReadonlySet<string>;
  readonly isOpen: boolean;
  readonly shortcut: string | null;
}

/** A crew run that works now, or is getting ready to: its faces stand on the pill. */
const AT_WORK = new Set([
  "starting",
  "late",
  "planning",
  "running",
  "paused",
  "limit",
  "finishing",
]);

const NO_TASKS: never[] = [];
const NO_DRAFTS: never[] = [];
const NO_LOOSE_WORK: never[] = [];

/** The Mate's face, where a conversation's opening hands its own face over. */
const openingSlot = (face: ReactElement<MateFaceProps>) => (
  <ConversationOpeningAvatar>{face}</ConversationOpeningAvatar>
);

/** A row of the Mate's popover, with the change whose Draft's site its press opens. */
type WorkRow = MatePopoverRow & {
  readonly change: { readonly repo: string; readonly number: number } | null;
};

/** The row's change, where it is a Draft's or a change's. */
const changeOf = ({ open }: MateBarRow) =>
  open.kind === "change" ? { repo: open.repo, number: open.number } : null;

/**
 * The Mate's popover as it opens: each work's row offers its Draft's site beside the chat where
 * that site answers (`workSiteOf`), and its head opens the Mate's settings page. The application's
 * addresses and the menu's Mates are read only while it is open.
 */
function MateWorkPopover({
  groupId,
  mateProjectId,
  mateName,
  groups,
  threadRef,
  onMarkUnread,
  onStartFresh,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly mateName: string;
  readonly groups: ReadonlyArray<{ readonly stop: 1 | 2; readonly rows: ReadonlyArray<WorkRow> }>;
  readonly threadRef: ScopedThreadRef | null;
  readonly onMarkUnread: (() => void) | undefined;
  readonly onStartFresh: (() => void) | null;
}) {
  const application = useApplicationPlaces(groupId);
  const { addresses } = useApplicationAddresses(groupId, application);
  const openAddress = useOpenAddress();
  const navigate = useNavigate();
  const settings = mateSettingsOf(useAtomValue(menuTreeAtom).groups, groupId, mateProjectId);
  const sited = groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) => {
      const site =
        row.change === null ? undefined : workSiteOf(addresses, mateProjectId, row.change);
      return site === undefined
        ? row
        : { ...row, onSite: () => openAddress(groupId, site.tab, site.url, threadRef) };
    }),
  }));
  return (
    <MatePopover
      groups={sited}
      mateName={mateName}
      onMarkUnread={onMarkUnread}
      onSettings={settings === null ? null : () => void navigate(settings)}
      onStartFresh={onStartFresh}
    />
  );
}

/**
 * A crewmate's own presses in the crews' popover, in its conversation: its site while it runs one,
 * its page in the Crew tab, and a fresh start of this conversation, for a reader who may run it.
 */
function useCrewmatePresses({
  environmentId,
  crewId,
  handle,
  name,
  watching,
  onPage,
}: {
  readonly environmentId: EnvironmentId;
  readonly crewId: string | null;
  readonly handle: string | null;
  readonly name: string;
  readonly watching: boolean;
  readonly onPage: ((handle: string, crewId: string) => void) | null;
}): CrewPopoverCrewmate | null {
  const { snapshot, current } = useCrew(environmentId);
  const access = useCrewAccess(environmentId, snapshot);
  const tries = useCrewTry(environmentId, handle);
  const runCommand = useAtomCommand(crewCommands.command, { reportFailure: false });
  const [clearing, setClearing] = useState(false);
  if (handle === null || crewId === null) return null;
  const clear = async () => {
    setClearing(true);
    const result = await runCommand({ environmentId, input: { _tag: "startFresh", handle } });
    setClearing(false);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: crewMenuFailureWord("clear", name),
          description: crewFailureSentence(squashAtomCommandFailure(result)),
        }),
      );
    }
  };
  const runs = !watching && access.crewmate(handle) === null;
  return {
    crewId,
    handle,
    name,
    onSite: !watching && tries !== null && tries.opens ? tries.press : null,
    onPage: onPage === null ? null : () => onPage(handle, crewId),
    onClear: runs ? () => void clear() : null,
    busy: clearing || !current || access.reading,
  };
}

/**
 * The crews' popover with the open crewmate's own presses: its reads (the crewmate's site, its
 * access, its Clear) run only while the popover's content stands, never for every Mate's bar.
 */
function MateCrewPopover({
  environmentId,
  watching,
  crewmate,
  ...popover
}: Omit<ComponentProps<typeof CrewPopover>, "crewmate"> & {
  readonly environmentId: EnvironmentId;
  readonly watching: boolean;
  readonly crewmate: {
    readonly crewId: string | null;
    readonly handle: string | null;
    readonly name: string;
    readonly onPage: ((handle: string, crewId: string) => void) | null;
  };
}) {
  const presses = useCrewmatePresses({ environmentId, watching, ...crewmate });
  return <CrewPopover {...popover} crewmate={presses} />;
}

/** Where a standing line stands on the pill: In progress (1), In review (2), or not there. */
function barStop(line: MateStandingLine): 1 | 2 | null {
  // Where HQ stands its Work, as the Board lights it; before HQ's Work row is read, its standing's rung.
  const state = line.step.state;
  if (state !== undefined) return state === "making" ? 1 : state === "checked" ? 2 : null;
  const { current } = workLadder(line.step);
  return current === "working-on" ? 1 : current === "checked" ? 2 : null;
}

/**
 * What the project's own parts read and where they go, with or without a Mate: the Board's tasks,
 * the live version and the release offer, and the presses to the Board, the project's page, its
 * places and the release's review.
 */
function useProjectParts(
  groupId: string | null,
  projectName: string | null,
  ownMate: string | undefined,
) {
  const navigate = useNavigate();
  const tasksRead = useAppTaskSource("hqAppTasks", groupId).read.setting;
  // No application, nothing to read: its stops count nothing.
  const tasks = groupId === null ? NO_TASKS : tasksRead.state === "known" ? tasksRead.held : null;
  const answer = useAppWork(groupId).answer;
  const offer = useReleaseOffer(groupId ?? "");
  const environments = useAppsEnvironments(
    useMemo(() => (groupId === null ? [] : [groupId]), [groupId]),
  );
  const production = (groupId === null ? undefined : environments[groupId])?.environments?.find(
    (environment) => environment.tier === "production",
  );
  const failed = useBoardWaits(groupId ?? undefined).items.some(
    (item) => item.kind === "release-failed",
  );
  const projectPopover = useMemo(
    () =>
      groupId === null || projectName === null
        ? undefined
        : (press: ReactElement, face: ReactNode) => (
            <ProjectPlacesPopover
              align="center"
              groupId={groupId}
              ownMate={ownMate}
              projectName={projectName}
              surface="app-bar-project"
              trigger={press}
            >
              {face}
            </ProjectPlacesPopover>
          ),
    [groupId, ownMate, projectName],
  );
  return {
    tasks,
    live: answer?.live?.tag ?? null,
    release: {
      offered: offer.offered,
      releasing: offer.releasing,
      failed,
      carries: answer?.release.carries?.length ?? 0,
      tag: offer.inFlight ?? offer.tag ?? null,
      progress: releaseMeterOf(production?.jobs ?? [], offer.inFlight ?? null),
    },
    projectPopover,
    onBoard: () => {
      if (groupId === null) return;
      void navigate({ to: "/group/$groupId/board", params: { groupId } });
    },
    onProject: () => {
      if (groupId === null) return;
      void navigate({ to: "/group/$groupId/settings", params: { groupId } });
    },
    onRelease: offer.onReview,
  };
}

/**
 * A project's app bar with no current Mate (a reader, a link from elsewhere, a new device): the
 * Board, the project and Release in their places, and no Mate's part.
 */
export function ProjectAppBar({
  groupId,
  projectName,
  here,
}: {
  readonly groupId: string;
  readonly projectName: string | null;
  readonly here: PillHere;
}) {
  const parts = useProjectParts(groupId, projectName, undefined);
  const mark = useProjectMarkFaces(groupId);
  const bar = mateBar({
    mateProjectId: "",
    tasks: parts.tasks,
    works: [],
    looseWork: NO_LOOSE_WORK,
    builderWork: [],
    crews: [],
    live: parts.live,
    release: parts.release,
  });
  return (
    <AppBarView
      bar={bar}
      crewPopover={null}
      here={here}
      mate={null}
      matePopover={null}
      onBoard={parts.onBoard}
      onProject={parts.onProject}
      onRelease={parts.onRelease}
      panelMenu={null}
      panelOpen={false}
      project={projectName === null ? null : { name: projectName, ...mark }}
      projectPopover={parts.projectPopover}
    />
  );
}

/**
 * A Mate's pill off its conversation (the Board, the project's pages): its work is read from its
 * main conversation, no side panel press stands, and nobody starts that conversation fresh here.
 */
export function MateAppBarOffChat({
  environmentId,
  mate,
  here,
}: {
  readonly environmentId: EnvironmentId;
  readonly mate: ZeropsMateIdentity;
  readonly here: PillHere;
}) {
  const mainThread = useMateMainConversation(environmentId);
  const watching = useMateWatching(environmentId);
  return (
    <MateAppBar
      crewmateHandle={null}
      environmentId={environmentId}
      here={here}
      mate={mate}
      onStartFresh={null}
      threadId={mainThread ?? null}
      watching={watching}
    />
  );
}

export function MateAppBar({
  environmentId,
  threadId,
  mate,
  crewmateHandle,
  watching,
  here = "mate",
  sidePanel = null,
  onMarkUnread,
  onStartFresh,
}: {
  readonly environmentId: EnvironmentId;
  /** The conversation the bar stands over; off a chat, the Mate's main conversation. */
  readonly threadId: ThreadId | null;
  readonly mate: ZeropsMateIdentity;
  /** The crewmate whose conversation this is; `null` in the Mate's own. */
  readonly crewmateHandle: string | null;
  readonly watching: boolean;
  /**
   * Where the person stands: the Mate in its conversation (the default), the Board or the project
   * elsewhere. In a crewmate's conversation the person stands on none of the three.
   */
  readonly here?: PillHere;
  /** The side panel's pages; without them (off a conversation) no side panel press stands. */
  readonly sidePanel?: AppBarSidePanel | null;
  readonly onMarkUnread?: (() => void) | undefined;
  /** Archive the Mate's conversation and start a fresh one; `null` where this person may not. */
  readonly onStartFresh: (() => void) | null;
}) {
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const page = mateProjectPage(mate);
  const groupId = page.kind === "page" ? page.groupId : null;
  const projectName = page.kind === "page" ? (page.projectName ?? null) : null;
  const faceFacts = useMateFaceFacts(environmentId, mate);
  const projectParts = useProjectParts(groupId, projectName, mate.projectId);
  const tasks = projectParts.tasks;
  const standing = useZeropsMateStanding(mate, "pill");
  const { snapshot } = useCrew(environmentId);
  const reviewer = useCrewReviewer(mate.projectId);
  const crews = useCrewsOfMate(environmentId);
  // The Mate's open Drafts and their branches, as the conversation already holds its application;
  // `undefined` until the application is read, when its Drafts and their standing are.
  const openDrafts = useHeldHqAppDetail(groupId).openChanges;
  const drafts = groupId === null ? NO_DRAFTS : openDrafts;
  // Each builder's own piece, from the person's message until it lands, then while its Draft is open.
  const pieces = useMemo(
    () =>
      crews.flatMap(({ crew }) =>
        crew.snapshot === null
          ? []
          : builderPieces(crew.snapshot, mate.projectId ?? "", drafts ?? NO_DRAFTS).map(
              (piece) => ({ ...piece, crewName: crew.snapshot?.crew?.name ?? "" }),
            ),
      ),
    [crews, mate.projectId, drafts],
  );

  const threadRef = threadId === null ? null : scopeThreadRef(environmentId, threadId);
  const opensCrewTab = panelDraws({ kind: "crew" }, watching);
  const run = useCrewRunNow({ environmentId, threadRef, opensTab: opensCrewTab });
  const mainThread = useMateMainConversation(environmentId);
  const openMate = useOpenMate();
  const openTask = useOpenAskedTask();

  const lines = useMemo(
    () =>
      standing.rows.flatMap((line) => {
        const stop = barStop(line);
        return stop === null ? [] : [{ line, stop }];
      }),
    [standing.rows],
  );
  const card = run.card;
  const crewAtWork = card !== null && AT_WORK.has(card.phase);
  const runTask = useCrewRunTask(environmentId, snapshot?.run ?? null);
  // The Mate's crews as the Crew tab reads them, once every crew's feed has answered; the crew at
  // work wears its run's moods, the others their crewmates at rest, a builder whose copy is being
  // made at work.
  const crewsInput = useMemo((): ReadonlyArray<MateBarCrewInput> | null => {
    if (crews.some(({ crew }) => crew.status === null)) return null;
    return crews.flatMap(({ crewId, crew }): ReadonlyArray<MateBarCrewInput> => {
      const held = crew.snapshot;
      if (held?.crew == null) return [];
      const working = crewAtWork && held.crewId === snapshot?.crewId;
      const roster = working ? (card?.roster ?? []) : [];
      return [
        {
          id: crewId,
          name: held.crew.name,
          doing: working
            ? {
                kind: "at-work",
                task:
                  runTask === null
                    ? { id: null, title: held.crew.briefTitle }
                    : { id: runTask.taskId, title: runTask.title ?? held.crew.briefTitle },
                meter:
                  card?.progress == null
                    ? null
                    : crewPiecesCounted(card.progress.inCode, card.progress.total),
              }
            : held.upNext !== undefined
              ? { kind: "up-next", title: held.upNext.task ?? held.crew.briefTitle }
              : crewCopies(held.crewmates).kind === "stand"
                ? { kind: "free" }
                : { kind: "setting-up" },
          seats: mateBarSeats(
            held.crewmates,
            roster,
            watching ? null : crewAsking(held.attention, held.crewmates),
          ),
        },
      ];
    });
  }, [card, crewAtWork, crews, runTask, snapshot?.crewId, watching]);
  const bar = mateBar({
    mateProjectId: mate.projectId ?? "",
    tasks,
    works:
      drafts === undefined
        ? null
        : lines.map(({ line, stop }): MateBarWork => ({
            change: { repo: line.repository, number: line.number },
            title: line.title,
            stop,
            waits: line.asks,
            need: line.asks ? (line.need ?? NEEDS_YOU_WORD) : null,
            failed: line.step.tone === "failed",
          })),
    looseWork:
      standing.inventory?.rows.map((row) => ({
        key: row.key,
        branch: row.branch,
        taskId: row.taskId,
        crew: row.crew,
      })) ?? NO_LOOSE_WORK,
    builderWork: pieces,
    crews: crewsInput,
    live: projectParts.live,
    release: projectParts.release,
  });

  const face = mateFace(faceFacts);
  const opened = useMateHeaderCues({ environmentId, currentThreadId: threadId });
  const mateBarFace: BarFace = {
    name: mate.name,
    tint: mate.tint,
    shape: mate.shape,
    state: face.state,
    cues: [...opened, ...face.cues],
    known: face.known,
    restarting: face.restarting,
  };
  const mark = useProjectMarkFaces(groupId, { projectId: mate.projectId, face: mateBarFace });
  // In a crewmate's conversation, its seat in the crew whose conversation it is.
  const crewOfConversation =
    crewmateHandle === null
      ? undefined
      : bar.crew?.crews.find(
          (crew) =>
            crew.id === crewOfThread(threadId ?? "") &&
            crew.seats.some((seat) => seat.handle === crewmateHandle),
        );
  const crewmateSeat = crewOfConversation?.seats.find((seat) => seat.handle === crewmateHandle);
  const crewmateFace =
    crewOfConversation === undefined || crewmateSeat === undefined
      ? null
      : {
          name: crewmateSeat.name,
          tint: crewmateSeat.tint,
          shape: crewmateSeat.shape,
          state: crewmateSeat.asks ? ("needs" as const) : ("idle" as const),
          said: MATE_BAR_WORDS.crewmateSaid(crewmateSeat.name, crewOfConversation.name),
        };
  const openThread = (id: ThreadId | null | undefined) => {
    if (id == null) return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, id)),
    });
  };
  // A face in a crew's block: its conversation in that crew, else its page in the Crew tab.
  const openPage =
    opensCrewTab && threadRef !== null
      ? (handle: string, crew: string) =>
          openCrewView(threadRef, { kind: "crewmate", handle, crew })
      : null;
  const openFace = (crew: MateBarCrew, handle: string) => {
    const opens = crewSeatOpens(crew, handle);
    if (opens.kind === "conversation") openThread(opens.thread);
    else openPage?.(opens.handle, opens.crewId);
  };

  // Each row goes where `mateBar` says it opens.
  const openRow = (row: MateBarRow) => {
    const open = row.open;
    switch (open.kind) {
      case "change":
        if (groupId !== null)
          openReview({
            kind: "change",
            groupId,
            repository: open.repo,
            number: open.number,
          });
        return;
      case "crew-run":
        run.onOpen?.();
        return;
      case "piece":
        openThread(pieces.find((piece) => piece.task.id === open.taskId)?.builder.currentThreadId);
        return;
      case "task":
        if (groupId !== null) openTask({ taskId: open.taskId, appId: groupId });
        return;
      case "code":
        if (threadRef !== null) useRightPanelStore.getState().open(threadRef, "git");
        return;
    }
  };
  const rowOf = (row: MateBarRow): WorkRow => ({
    ...row,
    change: changeOf(row),
    face: mateBarFace,
    onSite: null,
    onOpen: () => openRow(row),
  });
  const groups = [
    { stop: 1 as const, rows: (bar.inProgress ?? []).map(rowOf) },
    { stop: 2 as const, rows: (bar.inReview ?? []).map(rowOf) },
  ];
  const panelActions = sidePanel?.actions;
  const panelOpenKinds = sidePanel?.open;
  const panelSheet = useCallback(
    (close: () => void) =>
      panelActions === undefined ? null : (
        <SurfaceSheetRows actions={panelActions} onPicked={close} open={panelOpenKinds} />
      ),
    [panelActions, panelOpenKinds],
  );

  return (
    <>
      <AppBarView
        bar={bar}
        crewPopover={
          bar.crew === null ? null : (
            <MateCrewPopover
              crewmate={{
                crewId: crewOfConversation?.id ?? null,
                handle: crewmateSeat?.handle ?? null,
                name: crewmateSeat?.name ?? "",
                onPage: openPage,
              }}
              crews={bar.crew.crews}
              environmentId={environmentId}
              watching={watching}
              mateName={mate.name}
              onCrewTab={
                opensCrewTab && threadRef !== null ? () => openCrewTab(threadRef) : undefined
              }
              onFace={openFace}
              you={reviewer}
            />
          )
        }
        crewmate={crewmateFace}
        mate={mateBarFace}
        matePopover={
          groupId === null || mate.projectId === undefined ? (
            <MatePopover
              groups={groups}
              mateName={mate.name}
              onMarkUnread={onMarkUnread}
              onStartFresh={onStartFresh}
            />
          ) : (
            <MateWorkPopover
              groupId={groupId}
              groups={groups}
              mateName={mate.name}
              mateProjectId={mate.projectId}
              onMarkUnread={onMarkUnread}
              onStartFresh={onStartFresh}
              threadRef={threadRef}
            />
          )
        }
        mateFaceSlot={openingSlot}
        // In a crewmate's conversation the person stands on none of the three: the Mate's part
        // goes back to its own conversation.
        here={crewmateFace === null ? here : null}
        // Its main conversation where this tab has read it; off a chat, before the Mate's link is
        // made here, its door, which makes the link and hands over to that conversation.
        onMate={() => {
          if (mainThread !== undefined) openThread(mainThread);
          else if (mate.projectId !== undefined) openMate({ projectId: mate.projectId });
        }}
        onBoard={projectParts.onBoard}
        onProject={projectParts.onProject}
        onRelease={projectParts.onRelease}
        panelMenu={
          sidePanel !== null && panelLaunches(watching) ? (
            <SurfaceMenuItems actions={sidePanel.actions} open={sidePanel.open} />
          ) : null
        }
        panelSheet={panelSheet}
        panelOpen={sidePanel?.isOpen ?? false}
        panelShortcut={sidePanel?.shortcut}
        project={projectName === null ? null : { name: projectName, ...mark }}
        projectPopover={projectParts.projectPopover}
      />
      {run.dialog}
    </>
  );
}
