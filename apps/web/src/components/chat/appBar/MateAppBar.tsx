/**
 * A Mate's app bar over its conversation: reads what each part says from its one owner (HQ's
 * tasks and application work, the Mate's standing, its crew's run, the release offer), asks
 * `mateBar` for the answer, and wires each part's press; the project's part opens the project's
 * places (`ProjectPlacesPopover`). It decides nothing itself.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops";
import { builderPieces } from "@t3tools/client-runtime/zerops/crew/builderWork";
import { workLadder } from "@t3tools/client-runtime/zerops/work/workLadder";
import {
  builderPieceSeat,
  mateBar,
  workSiteOf,
  type MateBarSeat,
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
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useCrew, useCrewsOfMate } from "~/zerops/crew/useCrew";
import { useCrewRunTask } from "~/zerops/crew/useCrewRunTask";
import { mateFace } from "~/zerops/mateFace.logic";
import { mateProjectPage, type ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useAppWork } from "~/zerops/useAppWork";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { useAppsEnvironments } from "~/zerops/projectFlows";
import { useMateMainConversation } from "~/zerops/useBoardTasks";
import { useMateFaceFacts } from "~/zerops/useMateFace";
import { useMateHeaderCues } from "~/zerops/useMateMoments";
import { useOpenReview } from "~/zerops/review";
import { useOpenAddress } from "~/zerops/openInMatePanel";
import { useAppTaskSource, useBoardWaits } from "~/zerops/useTaskSourceSettings";

import { ConversationOpeningAvatar } from "../ConversationOpeningStage";
import { AppBarView, type BarFace } from "./AppBar";
import { CrewPopover, MatePopover, type MatePopoverRow } from "./AppBarPopovers";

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

/** The Mate's face, where a conversation's opening hands its own face over. */
const openingSlot = (face: ReactElement<MateFaceProps>) => (
  <ConversationOpeningAvatar>{face}</ConversationOpeningAvatar>
);

/** A row of the Mate's popover, with the change whose Draft's site its press opens. */
type WorkRow = MatePopoverRow & {
  readonly change: { readonly repo: string; readonly number: number } | null;
};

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
  const tasks = tasksRead.state === "known" ? tasksRead.held : NO_TASKS;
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
  // The Mate's open Drafts and their branches, as the conversation already holds its application.
  const openDrafts = useHeldHqAppDetail(groupId).openChanges ?? NO_DRAFTS;
  // Each builder's own piece, from the person's message until it lands, then while its Draft is open.
  const pieces = useMemo(
    () =>
      crews.flatMap(({ crew }) =>
        crew.snapshot === null
          ? []
          : builderPieces(crew.snapshot, mate.projectId ?? "", openDrafts).map((piece) => ({
              ...piece,
              crewName: crew.snapshot?.crew?.name ?? "",
              ...(piece.draft === undefined ? {} : { drafted: true as const }),
            })),
      ),
    [crews, mate.projectId, openDrafts],
  );

  const threadRef = threadId === null ? null : scopeThreadRef(environmentId, threadId);
  const run = useCrewRunNow({
    environmentId,
    threadRef,
    opensTab: panelDraws({ kind: "crew" }, watching),
  });
  const mainThread = useMateMainConversation(environmentId);
  const person = useZeropsSessionOptional()?.user;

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
  const seats = useMemo(
    (): ReadonlyArray<MateBarSeat> =>
      card === null
        ? []
        : card.roster.map((face, index) => ({
            handle: face.handle,
            name: face.name,
            tint: face.tint,
            lead: index === 0 && snapshot?.crewmates[0]?.kind === "lead",
            working: face.state === "working" || face.state === "coming",
            asks: face.state === "asks",
          })),
    [card, snapshot],
  );
  const runTask = useCrewRunTask(environmentId, snapshot?.run ?? null);
  const crewTask =
    !crewAtWork || snapshot?.crew == null
      ? null
      : runTask === null
        ? { id: null, title: snapshot.crew.briefTitle }
        : { id: runTask.taskId, title: runTask.title ?? snapshot.crew.briefTitle };
  const meter =
    card?.progress == null ? null : { done: card.progress.inCode, total: card.progress.total };
  const answer = work.answer;
  const bar = mateBar({
    mateProjectId: mate.projectId ?? "",
    tasks,
    works: lines.map(({ line, stop }): MateBarWork => ({
      key: `${line.repository}#${String(line.number)}`,
      stop,
      waits: line.asks,
    })),
    looseWork: standing.inventory?.rows.length ?? 0,
    builderWork: pieces,
    crew:
      snapshot?.crew == null ? null : { name: snapshot.crew.name, task: crewTask, meter, seats },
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

  // A Draft that carries a builder's own piece stands with its builder's face beside the Mate's.
  const pieceOfDraft = (repo: string, number: number) =>
    pieces.find((piece) => piece.draft?.repo === repo && piece.draft.number === number);
  const rowOf = ({ line, stop }: (typeof lines)[number]): WorkRow => {
    const piece = pieceOfDraft(line.repository, line.number);
    return {
      change: { repo: line.repository, number: line.number },
      key: `${line.repository}#${String(line.number)}`,
      title: line.title,
      stop,
      waits: line.asks,
      need: line.asks ? (line.need ?? NEEDS_YOU_WORD) : null,
      face: mateBarFace,
      crew:
        piece === undefined
          ? null
          : { name: piece.crewName, seats: [builderPieceSeat(piece)], meter: null },
      onSite: null,
      onOpen: () => {
        if (groupId === null) return;
        openReview({
          kind: "change",
          groupId,
          repository: line.repository,
          number: line.number,
        });
      },
    };
  };
  // The crew's run as its row; builders at work on their own pieces stand in their pieces' rows.
  const crewTaskOfBar = bar.crew?.task ?? null;
  const crewRow: WorkRow | null =
    bar.crew === null || crewTaskOfBar === null
      ? null
      : {
          change: null,
          key: `crew:${crewTaskOfBar.id ?? bar.crew.name}`,
          title: crewTaskOfBar.title,
          stop: 1,
          waits: bar.inProgress.waits && bar.crew.seats.some((seat) => seat.asks),
          need: bar.crew.seats.some((seat) => seat.asks) ? NEEDS_YOU_WORD : null,
          face: mateBarFace,
          crew: { name: bar.crew.name, seats: bar.crew.seats, meter: bar.crew.meter },
          onSite: null,
          onOpen: () => run.onOpen?.(),
        };
  // The Mate leads each builder's own piece, as all its work; the builder's face stands beside it.
  const pieceRows = pieces.flatMap((piece): ReadonlyArray<WorkRow> =>
    piece.draft !== undefined
      ? []
      : [
          {
            change: null,
            key: `piece:${piece.task.id}`,
            title: piece.task.title,
            stop: 1,
            waits: false,
            need: null,
            face: mateBarFace,
            crew: { name: piece.crewName, seats: [builderPieceSeat(piece)], meter: null },
            onSite: null,
            onOpen: () => openThread(piece.builder.currentThreadId),
          },
        ],
  );
  const groups = [
    {
      stop: 1 as const,
      rows: [
        ...(crewRow === null ? [] : [crewRow]),
        ...pieceRows,
        ...lines.filter((entry) => entry.stop === 1).map(rowOf),
      ],
    },
    { stop: 2 as const, rows: lines.filter((entry) => entry.stop === 2).map(rowOf) },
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
              crew={bar.crew}
              onOpenSeat={(handle) =>
                openThread(
                  view?.crewmates.find((row) => row.crewmate.handle === handle)?.crewmate
                    .currentThreadId,
                )
              }
              onOpenTab={run.onOpen}
              onOpenTask={() => run.onOpen?.()}
              you={
                snapshot?.crewmates.some((row) => row.kind === "reader") === true || person == null
                  ? null
                  : { name: person.fullName ?? person.email }
              }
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
