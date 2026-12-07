/**
 * A Mate's app bar over its conversation: reads what each part says from its one owner (HQ's
 * tasks and application work, the Mate's standing, its crew's run, the release offer), asks
 * `mateBar` for the answer, and wires each part's press; the project's part opens the project's
 * places (`ProjectPlacesPopover`). It decides nothing itself.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops";
import { builderPieces } from "@t3tools/client-runtime/zerops/crew/builderWork";
import { crewPiecesCounted } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { workLadder } from "@t3tools/client-runtime/zerops/work/workLadder";
import {
  mateBar,
  workSiteOf,
  type MateBarCrewInput,
  type MateBarRow,
  type MateBarWork,
} from "@t3tools/client-runtime/zerops/mateBar";
import { releaseMeterOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";

import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import { CrewmateMenu } from "~/components/zerops/crew/CrewmateMenu";
import { ProjectPlacesPopover } from "~/components/zerops/ProjectPlaces";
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
import { buildThreadRouteParams } from "~/threadRoutes";
import { openCrewView } from "~/zerops/crew/crewTab";
import { useCrew, useCrewsOfMate } from "~/zerops/crew/useCrew";
import { useCrewRunTask } from "~/zerops/crew/useCrewRunTask";
import { mateFace } from "~/zerops/mateFace.logic";
import { mateProjectPage, type ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useAppWork } from "~/zerops/useAppWork";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { useAppsEnvironments } from "~/zerops/projectFlows";
import { useMateMainConversation, useOpenAskedTask } from "~/zerops/useBoardTasks";
import { useMateFaceFacts } from "~/zerops/useMateFace";
import { useMateHeaderCues } from "~/zerops/useMateMoments";
import { useOpenReview } from "~/zerops/review";
import { useOpenAddress } from "~/zerops/openInMatePanel";
import { useRightPanelStore } from "~/rightPanelStore";
import { useAppTaskSource, useBoardWaits } from "~/zerops/useTaskSourceSettings";

import { ConversationOpeningAvatar } from "../ConversationOpeningStage";
import { AppBarView, type BarFace } from "./AppBar";
import { CrewPopover, MatePopover, type MatePopoverRow } from "./AppBarPopovers";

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
const noEdit = () => undefined;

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
          onEditJob={noEdit}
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
 * that site answers (`workSiteOf`). The application's addresses are read only while it is open.
 */
function MateWorkPopover({
  groupId,
  mateProjectId,
  mateName,
  groups,
  threadRef,
  onStartFresh,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly mateName: string;
  readonly groups: ReadonlyArray<{ readonly stop: 1 | 2; readonly rows: ReadonlyArray<WorkRow> }>;
  readonly threadRef: ScopedThreadRef | null;
  readonly onStartFresh: (() => void) | null;
}) {
  const application = useApplicationPlaces(groupId);
  const { addresses } = useApplicationAddresses(groupId, application);
  const openAddress = useOpenAddress();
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
  return <MatePopover groups={sited} mateName={mateName} onStartFresh={onStartFresh} />;
}

/** Where a standing line stands on the pill: In progress (1), In review (2), or not there. */
function barStop(line: MateStandingLine): 1 | 2 | null {
  // Where HQ stands its Work, as the Board lights it; before HQ's Work row is read, its standing's rung.
  const state = line.step.state;
  if (state !== undefined) return state === "making" ? 1 : state === "checked" ? 2 : null;
  const { current } = workLadder(line.step);
  return current === "working-on" ? 1 : current === "checked" ? 2 : null;
}

export function MateAppBar({
  environmentId,
  threadId,
  mate,
  crewmateHandle,
  watching,
  sidePanel,
  onEditJob,
  onStartFresh,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly mate: ZeropsMateIdentity;
  /** The crewmate whose conversation this is; `null` in the Mate's own. */
  readonly crewmateHandle: string | null;
  readonly watching: boolean;
  readonly sidePanel: AppBarSidePanel;
  readonly onEditJob: (handle: string) => void;
  /** Archive the Mate's conversation and start a fresh one; `null` where this person may not. */
  readonly onStartFresh: (() => void) | null;
}) {
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const page = mateProjectPage(mate);
  const groupId = page.kind === "page" ? page.groupId : null;
  const projectName = page.kind === "page" ? (page.projectName ?? null) : null;
  const faceFacts = useMateFaceFacts(environmentId, mate);
  const tasksRead = useAppTaskSource("hqAppTasks", groupId).read.setting;
  // No application, nothing to read: its stops count nothing.
  const tasks = groupId === null ? NO_TASKS : tasksRead.state === "known" ? tasksRead.held : null;
  const work = useAppWork(groupId);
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
  const standing = useZeropsMateStanding(mate, "pill");
  const { view, snapshot } = useCrew(environmentId);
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
  // work wears its run's moods, the others their crewmates at rest.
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
              : { kind: "free" },
          seats: held.crewmates.map((crewmate) => {
            const face = roster.find((row) => row.handle === crewmate.handle)?.state;
            return {
              handle: crewmate.handle,
              name: crewmate.displayName,
              tint: crewmate.tint,
              lead: crewmate.kind === "lead",
              working: face === "working" || face === "coming",
              asks: face === "asks",
            };
          }),
        },
      ];
    });
  }, [card, crewAtWork, crews, runTask, snapshot?.crewId]);
  const answer = work.answer;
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
          })),
    looseWork:
      standing.inventory?.rows.map((row) => ({
        key: row.key,
        branch: row.branch,
        taskId: row.taskId,
      })) ?? NO_LOOSE_WORK,
    builderWork: pieces,
    crews: crewsInput,
    live: answer?.live?.tag ?? null,
    release: {
      offered: offer.offered,
      releasing: offer.releasing,
      failed,
      carries: answer?.release.carries?.length ?? 0,
      tag: offer.inFlight ?? offer.tag ?? null,
      progress: releaseMeterOf(production?.jobs ?? [], offer.inFlight ?? null),
    },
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
  const crewmate =
    crewmateHandle === null
      ? null
      : (view?.crewmates.find((row) => row.crewmate.handle === crewmateHandle)?.crewmate ?? null);
  const crewmateFace: BarFace | null =
    crewmate === null
      ? null
      : {
          name: crewmate.displayName,
          tint: crewmate.tint,
          state:
            card?.roster.find((row) => row.handle === crewmate.handle)?.state === "asks"
              ? "needs"
              : "idle",
        };
  const openThread = (id: ThreadId | null | undefined) => {
    if (id == null) return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, id)),
    });
  };
  // A crewmate's conversation, from whichever of the Mate's crews seats it.
  const openCrewmate = (handle: string) =>
    openThread(
      crews
        .flatMap(({ crew }) => crew.view?.crewmates ?? [])
        .find((row) => row.crewmate.handle === handle)?.crewmate.currentThreadId,
    );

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
  const mateProjectId = mate.projectId;
  const projectPopover = useMemo(
    () =>
      groupId === null || projectName === null
        ? undefined
        : (press: ReactElement, face: ReactNode) => (
            <ProjectPlacesPopover
              align="center"
              groupId={groupId}
              ownMate={mateProjectId}
              projectName={projectName}
              surface="app-bar-project"
              trigger={press}
            >
              {face}
            </ProjectPlacesPopover>
          ),
    [groupId, mateProjectId, projectName],
  );
  const { actions: panelActions, open: panelOpenKinds } = sidePanel;
  const panelSheet = useCallback(
    (close: () => void) => (
      <SurfaceSheetRows actions={panelActions} onPicked={close} open={panelOpenKinds} />
    ),
    [panelActions, panelOpenKinds],
  );
  const crewmateMenu: ReactNode =
    crewmate === null || watching ? null : (
      <CrewmateMenu
        environmentId={environmentId}
        handle={crewmate.handle}
        mateName={mate.name}
        onEditJob={onEditJob}
      />
    );

  return (
    <>
      <AppBarView
        bar={bar}
        crewPopover={
          bar.crew === null ? null : (
            <CrewPopover
              crews={bar.crew.crews}
              mateName={mate.name}
              onOpenCrew={
                opensCrewTab && threadRef !== null
                  ? (crew) => openCrewView(threadRef, { kind: "crew", crew })
                  : undefined
              }
              onOpenSeat={openCrewmate}
            />
          )
        }
        crewmate={crewmateFace}
        crewmateMenu={crewmateMenu}
        mate={mateBarFace}
        matePopover={
          groupId === null || mate.projectId === undefined ? (
            <MatePopover groups={groups} mateName={mate.name} onStartFresh={onStartFresh} />
          ) : (
            <MateWorkPopover
              groupId={groupId}
              groups={groups}
              mateName={mate.name}
              mateProjectId={mate.projectId}
              onStartFresh={onStartFresh}
              threadRef={threadRef}
            />
          )
        }
        mateFaceSlot={openingSlot}
        onBack={() => openThread(mainThread)}
        onBoard={() => {
          if (groupId === null) return;
          void navigate({ to: "/group/$groupId/board", params: { groupId } });
        }}
        onRelease={offer.onReview}
        panelMenu={<SurfaceMenuItems actions={sidePanel.actions} open={sidePanel.open} />}
        panelSheet={panelSheet}
        panelOpen={sidePanel.isOpen}
        panelShortcut={sidePanel.shortcut}
        project={projectName === null ? null : { name: projectName, ...mark }}
        projectPopover={projectPopover}
      />
      {run.dialog}
    </>
  );
}
