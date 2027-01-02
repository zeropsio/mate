/**
 * A project's app bar: reads what each part says from its one owner (HQ's tasks and application
 * work, the Mate's crews and their run, the release offer), asks `mateBar` for the answer,
 * and wires each part's press for where the person stands (`here`). With a
 * current Mate it is `MateAppBar`; without one, `ProjectAppBar`. It decides nothing itself.
 */
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { useHourClock } from "../../../hooks/useHourClock";
import { useNowMs } from "~/zerops/useNowMs";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { crewMenuFailureWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import { builderPieces } from "@t3tools/client-runtime/zerops/crew/builderWork";
import {
  crewAtWorkNow,
  crewFacesAtWork,
  crewPulsePaused,
} from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewAsking, crewPiecesCounted } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  MATE_BAR_WORDS,
  mateBar,
  mateBarRelease,
  mateBarSeats,
  type BarHere,
  type MateBarAct,
  type MateBarCrewInput,
  type MateBarCrew,
  type MateBarRow,
  type ReleaseOpens,
} from "@t3tools/client-runtime/zerops/mateBar";
import { draftMark } from "@t3tools/client-runtime/data/projections/work";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useMemo,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";

import { CrewAtTask } from "~/components/ask/CrewAtTask";
import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import { useCrewRunSheet } from "~/components/ask/useCrewRunSheet";
import { useCrewTaskFrame } from "~/components/ask/useCrewTaskCard";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { useProjectMenu } from "~/components/zerops/useProjectMenu";
import { useMarkUnread } from "~/zerops/useMarkUnread";
import { crewCopies, crewLeftPieces } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { githubHoldLocation } from "~/components/zerops/gitMirror.logic";
import { placePageLocation } from "~/components/settingsNext/settingsNext.logic";
import { useWayPlaces } from "~/components/zerops/workWay/useWayPlaces";
import type { WayPlace } from "~/components/zerops/workWay/workWay.logic";
import { useCrewTry } from "~/components/zerops/crew/useCrewTry";
import { MateServicesNotBuiltMark } from "~/components/zerops/MateServicesNotBuilt";
import type { MateFaceProps } from "~/components/zerops/primitives";
import { panelDraws, panelLaunches } from "~/components/zerops/panelDoors.logic";
import { mergedGateRuns, mergedGateView } from "@t3tools/client-runtime/zerops/work/mergedGate";
import {
  SurfaceMenuItems,
  SurfaceSheetRows,
  type SurfaceAction,
} from "~/components/RightPanelTabs";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { buildThreadRouteParams } from "~/threadRoutes";
import { crewCommands } from "~/zerops/crew/crewCommands";
import { crewOfThread, openCrewTab, openCrewView } from "~/zerops/crew/crewTab";
import { useCrew, useCrewsOfMate } from "~/zerops/crew/useCrew";
import {
  useCrewCardRuns,
  useCrewsWaitFor,
  useCrewWaits,
} from "~/components/zerops/crew/crewPulseReads";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { crewFailureSentence } from "~/zerops/crew/useCrewCommand";
import { useCrewRunTask } from "~/zerops/crew/useCrewRunTask";
import { useOpenCrewSeat } from "~/zerops/crew/useOpenCrewSeat";
import { mateFace } from "~/zerops/mateFace.logic";
import { mateProjectPage, type ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useChangeAskPress } from "~/zerops/useChangeSheet";
import { placeLineAtom } from "~/zerops/applicationFlow";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useMateMainConversation } from "~/zerops/useBoardTasks";
import { useOpenCrewWork } from "~/zerops/crew/useOpenCrewWork";
import { useMateFaceFacts } from "~/zerops/useMateFace";
import { useMateHeaderCues } from "~/zerops/useMateMoments";
import { useMateReach, useMateWatching } from "~/zerops/useMateReadOnly";
import { useOpenReview } from "~/zerops/review";
import { useOpenPutLive } from "~/zerops/placeSheet";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useMateTasksAsked } from "~/zerops/mateTasksAsk";

import { ConversationOpeningAvatar } from "../ConversationOpeningStage";
import { AppBarView, type BarFace } from "./AppBar";
import { AppReleaseCard } from "./AppReleaseCard";
import { panelPageStates } from "./PanelPageStates";
import { TaskPress, type ReleaseCardShown, type TasksPanelContent } from "./TasksPanel";
import { useCloseBoard } from "~/components/zerops/projectAutomation/boardClose";
import { NewBoardTaskOver } from "~/components/zerops/projectAutomation/NewBoardTask";
import { useTaskTake } from "~/components/zerops/projectAutomation/useTaskTake";
import { NOTHING_TO_RELEASE, useProjectTaskReads } from "./projectTaskReads";
import {
  CrewmateMenuItems,
  CrewmateSheetRows,
  CrewRunSaid,
  WorkRowBusy,
  WorkRowMoving,
  WorkRowWords,
  type MatePopoverRow,
  WorkLead,
} from "./AppBarPopovers";
import { CrewRestingOver } from "~/components/zerops/crew/CrewRestingTask";
import { CrewsCard } from "./CrewsCard";
import { useStandingGate, useProjectName } from "~/zerops/projectDoor";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";
import { ZeropsChangeReview } from "~/components/zerops/review/ZeropsChangeReview";
import { MateMainPreviewPop } from "~/components/zerops/place/SitesPopovers";
import { noticeDoor } from "~/lib/notices";

/** Where a project's bar stands in its header: across it, from its start to its end. */
export function AppBarSeat({ children }: { readonly children: ReactNode }) {
  return <div className="flex min-w-0 flex-1 items-center">{children}</div>;
}

const NO_SIDE_PANEL: AppBarSidePanel = {
  actions: [],
  open: new Set(),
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

const NO_DRAFTS: never[] = [];
const NO_ROLLBACKS: Readonly<Record<string, string>> = {};

/** The Mate's face, where a conversation's opening hands its own face over. */
const openingSlot = (face: ReactElement<MateFaceProps>) => (
  <ConversationOpeningAvatar>{face}</ConversationOpeningAvatar>
);

const NO_MARK = Atom.make(undefined);

/** A Draft's row's words: its card's word, as its mark at the work door says it (`draftMark`). */
function DraftWords({ appId, number }: { readonly appId: string; readonly number: number }) {
  const orgId = useAccountOrgId();
  const mark = useProjection(draftMark, orgId === null ? null : { orgId, appId, number }, NO_MARK);
  const words = mark?.word ?? null;
  if (mark?.rung === "busy" && words !== null && words !== "") return <WorkRowBusy words={words} />;
  return <WorkRowWords words={words} />;
}

/** Beside a Draft's row's press: the work that goes on with it meanwhile, in its card's word. */
function DraftMoving({ appId, number }: { readonly appId: string; readonly number: number }) {
  const orgId = useAccountOrgId();
  const mark = useProjection(draftMark, orgId === null ? null : { orgId, appId, number }, NO_MARK);
  return mark?.word === undefined || mark.named?.status.display?.moving !== true ? null : (
    <WorkRowMoving words={mark.word} />
  );
}

/**
 * What only a row's card says of where it stands: on the row the crew's run works, the run as its
 * card counts it (`crewRun`; none while it says nothing yet); else a Draft's word, read while the
 * list is open.
 */
const cardSaidOf =
  (appId: string | null, crewRun: ReactNode) =>
  ({ open, crewRun: runs }: MateBarRow): ReactNode =>
    runs === true && crewRun !== null ? (
      crewRun
    ) : appId === null || open.kind !== "change" ? null : (
      <DraftWords appId={appId} number={open.number} />
    );

/** The crewmate whose conversation is open, and what its own menu reads its presses from. */
interface CrewmateHere {
  readonly environmentId: EnvironmentId;
  readonly crewId: string;
  readonly handle: string;
  readonly name: string;
  readonly watching: boolean;
  /** Its page in the Crew tab; `null` where this conversation's panel shows no Crew tab. */
  readonly onPage: (() => void) | null;
}

/**
 * A crewmate's own presses, in its conversation: its site while it runs one, its page in the Crew
 * tab, and a fresh start of this conversation, for a reader who may run it. Read only while its menu
 * stands, never for every Mate's bar.
 */
function useCrewmatePresses({
  environmentId,
  crewId,
  handle,
  name,
  watching,
  onPage,
}: CrewmateHere) {
  // The crewmate's own crew, read and pressed by name: a press naming none reaches the first.
  const { snapshot, current } = useCrew(environmentId, crewId);
  const access = useCrewAccess(environmentId, snapshot);
  const tries = useCrewTry(environmentId, crewId, handle);
  const runCommand = useMateCommand(crewCommands.command, { reportFailure: false });
  const [clearing, setClearing] = useState(false);
  const clear = async () => {
    setClearing(true);
    const result = await runCommand({
      environmentId,
      input: { _tag: "startFresh", handle, crewId },
    });
    setClearing(false);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      noticeDoor.add(
        noticeDoor.stacked({
          type: "error",
          title: crewMenuFailureWord("clear", name),
          description: crewFailureSentence(squashAtomCommandFailure(result)),
        }),
      );
    }
  };
  const runs = !watching && access.crewmate(handle) === null;
  return {
    onSite: !watching && tries !== null && tries.opens ? tries.press : null,
    onPage,
    onClear: runs ? () => void clear() : null,
    busy: clearing || !current || access.reading,
  };
}

/** A crewmate's own menu on the bar, its presses read while it stands. */
function MateCrewmateItems(here: CrewmateHere) {
  return <CrewmateMenuItems {...useCrewmatePresses(here)} name={here.name} />;
}

/** The same on a phone's sheet. */
function MateCrewmateRows({ close, ...here }: CrewmateHere & { readonly close: () => void }) {
  return <CrewmateSheetRows {...useCrewmatePresses(here)} close={close} name={here.name} />;
}

/** The crew at its task, read as its work's own sheet reads it (`useCrewRunSheet`). */
function MateCrewAtTask({
  crew,
  row,
  environmentId,
  onClose,
}: Pick<Parameters<typeof useCrewWaits>[0], "environmentId"> & {
  readonly crew: MateBarCrew;
  readonly row: MatePopoverRow;
  /** Closes the card: the conversation a press opens takes its place. */
  readonly onClose: () => void;
}) {
  const { read, dialog } = useCrewRunSheet({ environmentId, crewId: crew.id }, onClose);
  return (
    <>
      {read === null ? null : (
        <CrewAtTask
          actions={read.actions}
          crew={read.crew}
          refused={read.refused}
          task={{ mark: <WorkLead row={row} />, title: row.title, onOpen: row.onOpen }}
        />
      )}
      {dialog}
    </>
  );
}

/** The crews' card, whose crews' runs are read only while it stands. */
function MateCrewsCard({
  environmentId,
  projectId,
  run,
  threadRef,
  watching,
  onClose,
  ...card
}: Omit<ComponentProps<typeof CrewsCard>, "runs" | "waits" | "resting" | "atTask" | "you"> &
  Omit<Parameters<typeof useCrewWaits>[0], "mateName"> & {
    readonly projectId: string | undefined;
    readonly onClose: () => void;
  }) {
  const owner = useCrewsWaitFor(projectId, watching);
  const first = card.crews[0];
  const runs = useCrewCardRuns(environmentId, card.mateName, owner);
  const waits = useCrewWaits({ environmentId, threadRef, mateName: card.mateName, run, watching });
  const { you } = useCrewTaskFrame(environmentId);
  const cardOf = (resting: ReactNode) => (
    <CrewsCard
      {...card}
      // A crewmate's conversation takes the card's place, whichever face or row opened it.
      onFace={(crew, handle) => {
        const press = card.onFace(crew, handle);
        return press === null
          ? null
          : () => {
              onClose();
              press();
            };
      }}
      atTask={(crew, row) => (
        <MateCrewAtTask
          crew={crew}
          environmentId={environmentId}
          key={crew.id}
          onClose={onClose}
          row={row}
        />
      )}
      resting={resting}
      runs={runs}
      waits={waits}
      you={you}
    />
  );
  return first === undefined ? (
    cardOf(null)
  ) : (
    <CrewRestingOver
      crew={first}
      environmentId={environmentId}
      key={first.id}
      mateName={card.mateName}
      onCrew={card.onCrew}
      threadRef={threadRef}
    >
      {cardOf}
    </CrewRestingOver>
  );
}

/**
 * What the project's own parts read and where they go, with or without a Mate: the Board's tasks,
 * the live version and the application's release, the same on every bar, and the presses to the
 * Board (on the Board, back to the page it was opened from), the project's page (its Overview,
 * where its places stand) and a release's sheet.
 */
function useProjectParts(groupId: string | null, projectName: string | null, here: BarHere) {
  const navigate = useNavigate();
  const closeBoard = useCloseBoard(groupId);
  const projectMenu = useProjectMenu(groupId, projectName);
  const { tasks, openWork, landedWork, asks, marks, unread } = useProjectTaskReads(groupId);
  // The pill's Release segment is the Merged gate's word (`mergedGateView`), as the Board's gate.
  const gate = useStandingGate(groupId ?? "");
  const nowMs = useNowMs(false);
  const clock = useHourClock();
  const gateView = mergedGateView(gate, nowMs, clock);
  const openReview = useOpenReview();
  const openPutLive = useOpenPutLive();
  // A roll back says its own act, and on its way opens its own sheet: HQ's roll backs name where
  // each goes back to.
  const { releases } = useAtomValue(placeLineAtom(groupId ?? ""));
  const rollbacks = releases.kind === "answered" ? releases.rollbacks : NO_ROLLBACKS;
  return {
    tasks,
    openWork,
    landedWork,
    asks,
    marks,
    unread,
    // What production runs is the gate's, as its Release button is: the two turn in one step.
    live: mergedGateRuns(gate),
    // No application, nothing to release; otherwise none until its Merged gate is read.
    release: groupId === null ? NOTHING_TO_RELEASE : mateBarRelease(gate, gateView, rollbacks),
    onBoard: () => {
      if (groupId === null) return;
      if (here === "board") return closeBoard();
      void navigate({ to: "/group/$groupId/board", params: { groupId } });
    },
    onPlace: (place: WayPlace) => {
      if (groupId === null || place.page === undefined) return;
      void navigate(placePageLocation(groupId, place.page));
    },
    onProject: () => {
      if (groupId === null) return;
      void navigate({ to: "/group/$groupId/settings", params: { groupId } });
    },
    onProjectMenu: projectMenu.open,
    projectMenu: projectMenu.menu,
    onReleaseSheet: (
      opens: Exclude<ReleaseOpens, { readonly kind: "card" }>,
      from: HTMLElement | null,
    ) => {
      if (groupId === null) return;
      if (opens.kind === "put-live") return openPutLive(groupId);
      openReview({ kind: "rollback", groupId, tag: opens.tag }, { from });
    },
    // No application, no Release.
    releaseCard:
      groupId === null
        ? null
        : ({ tag, close, onChange }: ReleaseCardShown) => (
            <AppReleaseCard groupId={groupId} onChange={onChange} onClose={close} tag={tag} />
          ),
  };
}

/** No Mate, no work panel: nothing of it is drawn. */
const NO_PANEL: TasksPanelContent = {
  rowOf: (row: MateBarRow): MatePopoverRow => ({ ...row, said: null, onOpen: () => {} }),
  press: () => null,
  assign: () => null,
  detail: () => null,
  places: () => null,
  onPlace: () => {},
  onBoard: () => {},
  newTask: { press: () => null, dialog: null },
};

/** The places main and other branches build, read while the panel's drawing stands. */
function PanelPlaces({
  appId,
  draw,
}: {
  readonly appId: string;
  readonly draw: (places: ReadonlyArray<WayPlace>) => ReactNode;
}) {
  return draw(useWayPlaces(appId));
}

/** Each press's words on a row while it is on its way. */
const BUSY_WORDS: Readonly<Partial<Record<MateBarAct["press"], string>>> = {
  accept: "Accepting",
  "accept-merge": "Accepting",
  merge: "Merging",
  rebuild: "Updating",
};

/**
 * A Draft's act on its row in the tasks panel: the press its card, its sheet and its Needs you row
 * make (`useChangeAskPress`), in the word HQ's ask wears (`MateBarAct`).
 */
function DraftRowPress({
  appId,
  number,
  act,
}: {
  readonly appId: string;
  readonly number: number;
  readonly act: MateBarAct;
}) {
  const link = useMemo(() => ({ appId, number }), [appId, number]);
  const { press, pending, held, said, visible } = useChangeAskPress(link, act.press);
  if (!visible && !pending && !said) return null;
  return (
    <TaskPress
      turn={act.press === "accept" || act.press === "merge" ? "affirming" : undefined}
      busyLabel={BUSY_WORDS[act.press] ?? act.word}
      held={held}
      label={act.word}
      onPress={press}
      pending={pending}
      said={said}
    />
  );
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
  readonly here: BarHere;
}) {
  const parts = useProjectParts(groupId, projectName, here);
  const bar = mateBar({
    mateProjectId: "",
    tasks: parts.tasks,
    openWork: parts.openWork,
    asks: parts.asks,
    marks: parts.marks,
    unread: parts.unread,
    builderWork: [],
    crews: [],
    live: parts.live,
    release: parts.release,
  });
  return (
    <>
      <ReleaseAhead groupId={groupId} />
      <AppBarView
        bar={bar}
        crewPopover={null}
        here={here}
        mate={null}
        onBoard={parts.onBoard}
        onProject={parts.onProject}
        onProjectMenu={parts.onProjectMenu}
        onReleaseSheet={parts.onReleaseSheet}
        panelMenu={null}
        project={projectName === null ? null : { name: projectName }}
        releaseCard={parts.releaseCard}
        tasks={NO_PANEL}
      />
      {parts.projectMenu}
    </>
  );
}

/**
 * A Mate's pill off its conversation (the project's pages): its work is read from its
 * main conversation, the side panel press stands dimmed, and nobody starts that conversation fresh here.
 */
export function MateAppBarOffChat({
  environmentId,
  mate,
  here,
}: {
  readonly environmentId: EnvironmentId;
  readonly mate: ZeropsMateIdentity;
  readonly here: BarHere;
}) {
  const mainThread = useMateMainConversation(environmentId);
  const watching = useMateWatching(environmentId);
  return (
    <MateAppBar
      crewmateHandle={null}
      environmentId={environmentId}
      here={here}
      mate={mate}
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
}: {
  readonly environmentId: EnvironmentId;
  /** The conversation the bar stands over; off a chat, the Mate's main conversation. */
  readonly threadId: ThreadId | null;
  readonly mate: ZeropsMateIdentity;
  /** The crewmate whose conversation this is; `null` in the Mate's own. */
  readonly crewmateHandle: string | null;
  readonly watching: boolean;
  /**
   * Where the person stands: the Mate in its conversation (the default), the project or its Board
   * elsewhere. In a crewmate's conversation the person stands on neither.
   */
  readonly here?: BarHere;
  /** The side panel's pages; without them (off a conversation) the side panel press stands dimmed. */
  readonly sidePanel?: AppBarSidePanel | null;
}) {
  const navigate = useNavigate();
  const page = mateProjectPage(mate);
  const groupId = page.kind === "page" ? page.groupId : null;
  // HQ's project list names it once read; until then the Mate's own identity holds HQ's name for
  // its project, so the project stands from the pill's first frame.
  const listedName = useProjectName(groupId);
  const projectName = groupId === null ? null : (listedName ?? mate.project ?? null);
  const faceFacts = useMateFaceFacts(environmentId, mate);
  const projectParts = useProjectParts(groupId, projectName, here);
  const tasks = projectParts.tasks;
  const { snapshot } = useCrew(environmentId);
  const crews = useCrewsOfMate(environmentId);
  // The Mate's open Drafts and their branches, as the conversation already holds its application;
  // `undefined` until the application is read, when its Drafts and their standing are.
  const detail = useHeldHqAppDetail(groupId);
  const openDrafts = detail.openChanges;
  const drafts = groupId === null ? NO_DRAFTS : openDrafts;
  // Each builder's own piece, from the person's message until it lands, then while its Draft is open.
  const pieces = useMemo(
    () =>
      crews.flatMap(({ crew }) =>
        crew.snapshot === null
          ? []
          : builderPieces(crew.snapshot, mate.projectId ?? "", drafts ?? NO_DRAFTS).map(
              (piece) => ({ ...piece, working: crewAtWorkNow(crew).has(piece.builder.handle) }),
            ),
      ),
    [crews, mate.projectId, drafts],
  );

  const threadRef = threadId === null ? null : scopeThreadRef(environmentId, threadId);
  const tasksAsk = useMateTasksAsked(threadRef);
  const reach = useMateReach(environmentId);
  const opensCrewTab = panelDraws({ kind: "crew" }, reach);
  const run = useCrewRunNow({ environmentId });
  const mainThread = useMateMainConversation(environmentId);
  const openMate = useOpenMate();
  const openWork = useOpenCrewWork(environmentId, groupId);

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
      // The crew at work wears its run card's moods; every other crew whoever works in it, a builder
      // a person asked for a piece themselves among them.
      const counted =
        held.progress === undefined
          ? null
          : crewPiecesCounted(held.progress.done, held.progress.total, held.progress.review);
      const roster = working
        ? (card?.roster ?? [])
        : [...crewFacesAtWork(crew)].map((handle) => ({ handle, state: "working" }));
      return [
        {
          id: crewId,
          name: held.crew.name,
          ...(counted === null ? {} : { progress: counted }),
          ...(crewPulsePaused(held.pulse) ? { paused: true as const } : {}),
          doing: working
            ? {
                kind: "at-work",
                task:
                  runTask === null
                    ? { id: null, title: held.crew.briefTitle }
                    : { id: runTask.taskId, title: runTask.title ?? held.crew.briefTitle },
                draft: held.run?.draft?.number ?? null,
              }
            : held.upNext !== undefined
              ? {
                  kind: "up-next",
                  taskId: held.upNext.from?.task ?? null,
                  title: held.upNext.task ?? held.crew.briefTitle,
                }
              : crewCopies(held.crewmates).kind === "making"
                ? { kind: "setting-up" }
                : { kind: "free", left: crewLeftPieces(held).length },
          seats: mateBarSeats(
            held.crewmates,
            roster,
            watching ? null : crewAsking(held.attention, held.crewmates),
          ),
        },
      ];
    });
  }, [card, crewAtWork, crews, runTask, snapshot?.crewId, watching]);
  const face = mateFace(faceFacts);
  const bar = mateBar({
    mateProjectId: mate.projectId ?? "",
    tasks,
    openWork: projectParts.openWork,
    landedWork: projectParts.landedWork,
    asks: projectParts.asks,
    marks: projectParts.marks,
    unread: projectParts.unread,
    builderWork: pieces,
    crews: crewsInput,
    live: projectParts.live,
    release: projectParts.release,
  });
  // The Backlog's tasks nobody took yet, each offered to this Mate by its row's Assign.
  const backlogTaskIds = useMemo(
    () =>
      bar.backlog.flatMap((row) =>
        row.open.kind === "task" && row.word === undefined ? [row.open.taskId] : [],
      ),
    [bar.backlog],
  );
  const take = useTaskTake(groupId, { taskIds: backlogTaskIds });

  const opened = useMateHeaderCues(threadId);
  const mateBarFace: BarFace = {
    name: mate.name,
    tint: mate.tint,
    shape: mate.shape,
    state: face.state,
    cues: [...opened, ...face.cues],
    known: face.known,
    restarting: face.restarting,
  };
  const settings = useMateSettingsLocation(groupId, mate.projectId);
  const markUnread = useMarkUnread(threadRef);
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
  const crewmateHere =
    crewOfConversation === undefined || crewmateSeat === undefined
      ? null
      : {
          crewId: crewOfConversation.id,
          handle: crewmateSeat.handle,
          said: MATE_BAR_WORDS.crewmateSaid(crewmateSeat.name, crewOfConversation.name),
        };
  const openThread = (id: ThreadId | null | undefined) => {
    if (id == null) return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, id)),
    });
  };
  // Its main conversation where this tab has read it; off a chat, before the Mate's link is made
  // here, its door, which makes the link and hands over to that conversation.
  const toMate = () => {
    if (mainThread !== undefined) openThread(mainThread);
    else if (mate.projectId !== undefined) openMate({ projectId: mate.projectId });
  };
  // A face in a crew's block: its conversation in that crew, else its page in the Crew tab.
  const openFace = useOpenCrewSeat(environmentId, opensCrewTab ? threadRef : null);
  // A crew in the Crew tab, or one of its crewmates' pages there.
  const openInTab =
    opensCrewTab && threadRef !== null
      ? (crew: string, handle?: string) =>
          openCrewView(
            threadRef,
            handle === undefined ? { kind: "crew", crew } : { kind: "crewmate", handle, crew },
          )
      : null;

  // What the open crewmate's own menu reads its presses from.
  const crewmateReads = ({
    crewId,
    handle,
  }: {
    readonly crewId: string;
    readonly handle: string;
  }) => ({
    environmentId,
    crewId,
    handle,
    name: crewmateSeat?.name ?? "",
    watching,
    onPage: openInTab === null ? null : () => openInTab(crewId, handle),
  });

  // Each row goes where `mateBar` says it opens.
  const openRow = (row: MateBarRow) => {
    const open = row.open;
    if (open.kind === "piece")
      openThread(pieces.find((piece) => piece.task.id === open.taskId)?.builder.currentThreadId);
    // Its sheet over the page: a Draft's, a Board task's, a crew's own task's.
    else openWork(open);
  };
  // A work's row as both cards draw it, the Mate's work list and a crew's task in the crews':
  // what only its card says of where it stands, and where its press goes.
  const saidOf = cardSaidOf(
    groupId,
    card === null || (card.meter === null && card.phaseWords === null) ? null : (
      <CrewRunSaid meter={card.meter} word={card.phaseWords} />
    ),
  );
  const listRow = (row: MateBarRow): MatePopoverRow => ({
    ...row,
    said: saidOf(row),
    onOpen: () => openRow(row),
  });
  // How a page stands, from its owner while the menu is open: the crew at work as its card counts it.
  const pageStates = panelPageStates({
    projectId: mate.projectId,
    crew:
      card !== null && crewAtWork ? (
        <CrewRunSaid meter={card.meter} word={card.phaseWords} />
      ) : undefined,
  });
  // The Mate's own project on Platform, as its Services page opens it.
  const platform = mate.projectId === undefined ? undefined : zeropsProjectUrl(mate.projectId);
  const panelActions = sidePanel?.actions;
  const panelOpenKinds = sidePanel?.open;
  const panelSheet = useCallback(
    (close: () => void) =>
      panelActions === undefined ? null : (
        <SurfaceSheetRows
          actions={panelActions}
          onPicked={close}
          open={panelOpenKinds}
          platform={platform}
          states={pageStates}
        />
      ),
    [pageStates, panelActions, panelOpenKinds, platform],
  );

  const barCrews = bar.crew?.crews;
  return (
    <NewBoardTaskOver appId={groupId}>
      {(newTask) => (
        <>
          {groupId === null ? null : <ReleaseAhead groupId={groupId} />}
          <AppBarView
            bar={bar}
            onTasksAskTaken={tasksAsk.take}
            tasksAsked={tasksAsk.asked}
            crewPopover={
              barCrews === undefined
                ? null
                : (close) => (
                    <MateCrewsCard
                      crewmate={crewmateHere}
                      crews={barCrews}
                      environmentId={environmentId}
                      onCrew={openInTab === null ? null : (crew) => openInTab(crew)}
                      mateName={mate.name}
                      onClose={close}
                      onCrewTab={
                        opensCrewTab && threadRef !== null ? () => openCrewTab(threadRef) : null
                      }
                      onFace={openFace}
                      projectId={mate.projectId}
                      rowOf={listRow}
                      run={run}
                      threadRef={threadRef}
                      watching={watching}
                    />
                  )
            }
            crewmate={
              crewmateHere === null
                ? null
                : {
                    ...crewmateHere,
                    menu: <MateCrewmateItems {...crewmateReads(crewmateHere)} />,
                    sheet: (close) => (
                      <MateCrewmateRows close={close} {...crewmateReads(crewmateHere)} />
                    ),
                  }
            }
            mate={mateBarFace}
            notBuilt={<MateServicesNotBuiltMark projectId={mate.projectId} />}
            tasks={{
              rowOf: listRow,
              press: (row) =>
                groupId === null || row.act === undefined || row.number === undefined ? null : (
                  <>
                    <DraftMoving appId={groupId} number={row.number} />
                    <DraftRowPress
                      act={row.act}
                      appId={groupId}
                      key={row.key}
                      number={row.number}
                    />
                  </>
                ),
              assign: (row) => {
                const mateId = mate.projectId;
                if (row.open.kind !== "task" || row.word !== undefined || mateId === undefined)
                  return null;
                const { taskId } = row.open;
                const menu = take.takeMenuOf(taskId);
                const offered =
                  menu.kind === "press"
                    ? menu.mate.projectId === mateId
                    : menu.mates.some((each) => each.projectId === mateId);
                if (!offered) return null;
                const write = take.writeOf(taskId);
                return (
                  <TaskPress
                    turn="inverting"
                    busyLabel={MATE_BAR_WORDS.assigning}
                    held={undefined}
                    key={row.key}
                    label={MATE_BAR_WORDS.assign(mate.name)}
                    onPress={() => {
                      take.onTake(taskId, mateId);
                    }}
                    pending={write?.kind === "working"}
                    said={
                      write?.kind === "failed" || write?.kind === "unresolved"
                        ? { line: write.words, failed: write.kind === "failed" }
                        : undefined
                    }
                  />
                );
              },
              detail: ({ number, titleId, onBack, onClose }) =>
                groupId === null ? null : (
                  <ZeropsChangeReview
                    back={{ label: MATE_BAR_WORDS.workBack, onPress: onBack }}
                    onClose={onClose}
                    target={{ kind: "change", groupId, number }}
                    titleId={titleId}
                  />
                ),
              places: (draw) =>
                groupId === null ? draw([]) : <PanelPlaces appId={groupId} draw={draw} />,
              onPlace: projectParts.onPlace,
              onBoard: projectParts.onBoard,
              newTask,
              hold:
                bar.hold === undefined || groupId === null
                  ? undefined
                  : {
                      cause: bar.hold.cause,
                      press: bar.hold.press,
                      onPress: () => {
                        if (bar.hold !== undefined)
                          void navigate(githubHoldLocation(groupId, bar.hold));
                      },
                    },
            }}
            mateFaceSlot={openingSlot}
            onMarkUnread={markUnread}
            onSettings={settings === null ? null : () => void navigate(settings)}
            appOnMain={
              groupId === null || mate.projectId === undefined ? null : (
                <MateMainPreviewPop groupId={groupId} mateProjectId={mate.projectId} />
              )
            }
            // In a crewmate's conversation the person stands on none of the three: the Mate's part
            // goes back to its own conversation.
            here={crewmateHere === null ? here : null}
            onMate={toMate}
            onBoard={projectParts.onBoard}
            onProject={projectParts.onProject}
            onProjectMenu={projectParts.onProjectMenu}
            onReleaseSheet={projectParts.onReleaseSheet}
            releaseCard={projectParts.releaseCard}
            panelMenu={
              sidePanel !== null && panelLaunches(reach) ? (
                <SurfaceMenuItems
                  actions={sidePanel.actions}
                  open={sidePanel.open}
                  platform={platform}
                  states={pageStates}
                />
              ) : null
            }
            panelSheet={panelSheet}
            project={projectName === null ? null : { name: projectName }}
          />
          {projectParts.projectMenu}
          {run.dialog}
        </>
      )}
    </NewBoardTaskOver>
  );
}
