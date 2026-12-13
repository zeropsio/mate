/**
 * A project's app bar: reads what each part says from its one owner (HQ's tasks and application
 * work, the Mate's crews and their run, the release offer), asks `mateBar` for the answer,
 * and wires each part's press as `pillParts` answers for where the person stands (`here`). With a
 * current Mate it is `MateAppBar`; without one, `ProjectAppBar`. It decides nothing itself.
 */
import { useHourClock } from "../../../hooks/useHourClock";
import { useNowMs } from "~/zerops/useNowMs";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { appWorkActiveRows, appWorkIsReading } from "@t3tools/client-runtime/data";
import {
  productionPlace,
  type ProductionPlace,
} from "@t3tools/client-runtime/data/projections/place";
import { crewMenuFailureWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import { builderPieces } from "@t3tools/client-runtime/zerops/crew/builderWork";
import { crewSeatOpens } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewAsking, crewPiecesCounted } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  MATE_BAR_WORDS,
  mateBar,
  mateBarSeats,
  projectPartOpens,
  type MateBarCrew,
  type MateBarCrewInput,
  type MateBarRow,
  type ProjectSheet,
} from "@t3tools/client-runtime/zerops/mateBar";
import { releaseMeter, rolloutStepsOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import {
  draftMark,
  draftMarks,
  unreadChanges,
  type DraftMark,
} from "@t3tools/client-runtime/data/projections/work";
import type { PillHere } from "@t3tools/client-runtime/zerops/pillParts";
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

import { useCrewRunNow } from "~/components/ask/CrewRunCard";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { crewCopies } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { githubHoldLocation } from "~/components/zerops/gitMirror.logic";
import { useCrewReviewer } from "~/components/zerops/crew/useCrewReader";
import { useCrewTry } from "~/components/zerops/crew/useCrewTry";
import { useProjectMarkFaces } from "~/components/zerops/useProjectMarkFaces";
import type { MateFaceProps } from "~/components/zerops/primitives";
import { panelDraws, panelLaunches } from "~/components/zerops/panelDoors.logic";
import { mergedGateView } from "@t3tools/client-runtime/zerops/work/mergedGate";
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
import { useAppWork } from "~/zerops/useAppWork";
import { placeLineAtom } from "~/zerops/applicationFlow";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { unreadChangesWords } from "@t3tools/client-runtime/zerops/phaseWords";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useMateMainConversation, useOpenAskedTask } from "~/zerops/useBoardTasks";
import { useMateFaceFacts } from "~/zerops/useMateFace";
import { useMateHeaderCues } from "~/zerops/useMateMoments";
import { useMateReach, useMateWatching } from "~/zerops/useMateReadOnly";
import { useOpenReview } from "~/zerops/review";
import { useOpenPutLive } from "~/zerops/placeSheet";
import { usePutLiveStanding } from "~/zerops/putLive";
import { PRODUCTION_SLOT_WORDS, putLiveMeter } from "~/zerops/putLive.logic";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";

import { ConversationOpeningAvatar } from "../ConversationOpeningStage";
import { AppBarView, type BarFace } from "./AppBar";
import {
  CrewPopover,
  MatePopover,
  WorkRowWords,
  type CrewPopoverCrewmate,
  type MatePopoverGroup,
} from "./AppBarPopovers";
import { useMergedGate, useProjectName } from "~/zerops/projectDoor";
import {
  MateNextReleaseBarLine,
  showsNextRelease,
  useNextReleaseLinks,
} from "~/components/zerops/place/NextReleaseLinks";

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

const NO_PRODUCTION = Atom.make<ProductionPlace | undefined>(undefined);
/** A first Put it live that runs: the project's mark breathes with its steps (`ReleaseMark`). */
const PUT_LIVE_PILL = {
  word: PRODUCTION_SLOT_WORDS.releasing,
  tone: "info",
  pulse: true,
  press: "release",
} as const;
/** Every change HQ sent was read, until a held detail says otherwise. */
const ALL_READ = Atom.make(0);
const NO_MARKS = Atom.make<Readonly<Record<string, DraftMark>>>({});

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

/** A stop's rows of the Mate's work list, each with where its press goes. */
interface WorkGroup {
  readonly stop: 1 | 2;
  readonly rows: ReadonlyArray<{ readonly row: MateBarRow; readonly onOpen: () => void }>;
}

/** A row as the list draws it, with what its card says of where it stands. */
const listed = (
  groups: ReadonlyArray<WorkGroup>,
  wordsOf: (row: MateBarRow) => ReactNode,
): ReadonlyArray<MatePopoverGroup> =>
  groups.map(({ stop, rows }) => ({
    stop,
    rows: rows.map(({ row, onOpen }) => ({
      key: row.key,
      title: row.title,
      stop: row.stop,
      waits: row.waits,
      ...(row.failed === undefined ? {} : { failed: row.failed }),
      ...(row.number === undefined ? {} : { number: row.number }),
      // A row the list's hold line speaks for keeps its mark alone (`MateBar.hold`).
      words:
        row.held === true ? null : row.word === undefined ? (
          wordsOf(row)
        ) : (
          <WorkRowWords words={row.word} />
        ),
      onOpen,
      ...(row.open.kind === "task" ? { onBoard: true as const } : {}),
    })),
  }));

const NO_MARK = Atom.make(undefined);

/** A Draft's row's words: its card's word, as its mark at the work door says it (`draftMark`). */
function DraftWords({ appId, number }: { readonly appId: string; readonly number: number }) {
  const orgId = useAccountOrgId();
  const mark = useProjection(draftMark, orgId === null ? null : { orgId, appId, number }, NO_MARK);
  return <WorkRowWords words={mark?.word ?? null} />;
}

/** The words of a row of the Mate's work list: a Draft's are read while the list is open. */
const draftWordsOf =
  (appId: string | null) =>
  ({ open }: MateBarRow): ReactNode =>
    appId === null || open.kind !== "change" ? null : (
      <DraftWords appId={appId} number={open.number} />
    );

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
  // The crewmate's own crew, read and pressed by name: a press naming none reaches the first.
  const { snapshot, current } = useCrew(environmentId, crewId ?? "");
  const access = useCrewAccess(environmentId, snapshot);
  const tries = useCrewTry(environmentId, crewId ?? "", handle);
  const runCommand = useAtomCommand(crewCommands.command, { reportFailure: false });
  const [clearing, setClearing] = useState(false);
  if (handle === null || crewId === null) return null;
  const clear = async () => {
    setClearing(true);
    const result = await runCommand({
      environmentId,
      input: { _tag: "startFresh", handle, crewId },
    });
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

/**
 * What the project's own parts read and where they go, with or without a Mate: the Board's tasks,
 * the live version and the release offer, what the project's part opens (`projectPartOpens`), and
 * the presses to the Board, the project's page (its Overview, where its places stand) and a
 * release's sheet.
 */
function useProjectParts(groupId: string | null) {
  const navigate = useNavigate();
  const tasksRead = useAppTaskSource("hqAppTasks", groupId).read.setting;
  // No application, nothing to read: its stops count nothing.
  const tasks = groupId === null ? NO_TASKS : tasksRead.state === "known" ? tasksRead.held : null;
  const work = useAppWork(groupId);
  // HQ's open Work of the application, once read: In progress and In review.
  const openWork = useMemo(() => {
    if (groupId === null) return NO_TASKS;
    if (appWorkIsReading(work)) return null;
    const { making, checked } = appWorkActiveRows(work);
    return [...making, ...checked];
  }, [groupId, work]);
  // The pill's Release segment is the Merged gate's word (`mergedGateView`), as the Board's gate.
  const gate = useMergedGate(groupId ?? "");
  const nowMs = useNowMs(false);
  const clock = useHourClock();
  const gateView = mergedGateView(gate, nowMs, clock);
  const openReview = useOpenReview();
  // A first Put it live that runs is the project's mark, as a release on its way is: its steps,
  // and its sheet one press away.
  const putLive = usePutLiveStanding(groupId ?? "");
  const openPutLive = useOpenPutLive();
  // A roll back on its way opens its own sheet: the place door names where it goes back to. What
  // production runs is the same door's chip, as the menu and the project's places say it.
  const { rollsBackTo, production: productionChip } = useAtomValue(placeLineAtom(groupId ?? ""));
  const orgId = useAccountOrgId();
  const production = useProjection(
    productionPlace,
    orgId === null || groupId === null ? null : { orgId, appId: groupId },
    NO_PRODUCTION,
  );
  // Where each open Draft's card stands: whether its row failed or waits on the reader.
  const marks = useProjection(
    draftMarks,
    orgId === null || groupId === null ? null : { orgId, appId: groupId },
    NO_MARKS,
  );
  // HQ sent changes this build could not read: the stops' counts are not whole.
  const unread = unreadChangesWords(
    useProjection(
      unreadChanges,
      orgId === null || groupId === null ? null : { orgId, appId: groupId },
      ALL_READ,
    ),
  );
  return {
    tasks,
    openWork,
    marks,
    unread,
    live: productionChip?.version ?? null,
    // No application, nothing to release; otherwise unread until its Merged gate is.
    release:
      putLive.kind === "going"
        ? {
            pill: PUT_LIVE_PILL,
            said: PRODUCTION_SLOT_WORDS.releasing,
            progress: putLiveMeter(putLive, production?.release?.steps),
          }
        : groupId !== null && gateView === null
          ? null
          : {
              pill: gateView?.pill ?? null,
              said: gateView?.head ?? null,
              progress: releaseMeter(
                rolloutStepsOf(production?.release, gate.g === "releasing" ? gate.version : null),
              ),
            },
    onBoard: () => {
      if (groupId === null) return;
      void navigate({ to: "/group/$groupId/board", params: { groupId } });
    },
    onProject: () => {
      if (groupId === null) return;
      void navigate({ to: "/group/$groupId/settings", params: { groupId } });
    },
    opens: projectPartOpens(gate.g, rollsBackTo, putLive.kind === "going"),
    onRelease: (sheet: ProjectSheet, from: HTMLElement) => {
      if (groupId === null) return;
      if (sheet.kind === "put-live") return openPutLive(groupId);
      openReview(
        sheet.kind === "release"
          ? { kind: "release", groupId }
          : { kind: "rollback", groupId, tag: sheet.tag },
        { from },
      );
    },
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
  const parts = useProjectParts(groupId);
  const mark = useProjectMarkFaces(groupId);
  const bar = mateBar({
    mateProjectId: "",
    tasks: parts.tasks,
    openWork: parts.openWork,
    marks: parts.marks,
    unread: parts.unread,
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
      opens={parts.opens}
      panelMenu={null}
      panelOpen={false}
      project={projectName === null ? null : { name: projectName, ...mark }}
    />
  );
}

/**
 * A Mate's pill off its conversation (the Board, the project's pages): its work is read from its
 * main conversation, the side panel press stands dimmed, and nobody starts that conversation fresh here.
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
   * Where the person stands: the Mate in its conversation (the default), the Board or the project
   * elsewhere. In a crewmate's conversation the person stands on none of the three.
   */
  readonly here?: PillHere;
  /** The side panel's pages; without them (off a conversation) the side panel press stands dimmed. */
  readonly sidePanel?: AppBarSidePanel | null;
}) {
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const page = mateProjectPage(mate);
  const groupId = page.kind === "page" ? page.groupId : null;
  // HQ's project list names it once read; until then the Mate's own identity holds HQ's name for
  // its project, so the project stands from the pill's first frame.
  const listedName = useProjectName(groupId);
  const projectName = groupId === null ? null : (listedName ?? mate.project ?? null);
  const faceFacts = useMateFaceFacts(environmentId, mate);
  const projectParts = useProjectParts(groupId);
  const tasks = projectParts.tasks;
  const { snapshot } = useCrew(environmentId);
  const reviewer = useCrewReviewer(mate.projectId);
  const crews = useCrewsOfMate(environmentId);
  // The Mate's open Drafts and their branches, as the conversation already holds its application;
  // `undefined` until the application is read, when its Drafts and their standing are.
  const detail = useHeldHqAppDetail(groupId);
  // Its one link, under its name in its card: the next release.
  const nextRelease = useNextReleaseLinks(groupId, mate.projectId);
  const openDrafts = detail.openChanges;
  const drafts = groupId === null ? NO_DRAFTS : openDrafts;
  // Each builder's own piece, from the person's message until it lands, then while its Draft is open.
  const pieces = useMemo(
    () =>
      crews.flatMap(({ crew }) =>
        crew.snapshot === null
          ? []
          : builderPieces(crew.snapshot, mate.projectId ?? "", drafts ?? NO_DRAFTS),
      ),
    [crews, mate.projectId, drafts],
  );

  const threadRef = threadId === null ? null : scopeThreadRef(environmentId, threadId);
  const reach = useMateReach(environmentId);
  const opensCrewTab = panelDraws({ kind: "crew" }, reach);
  const run = useCrewRunNow({ environmentId, threadRef, opensTab: opensCrewTab });
  const mainThread = useMateMainConversation(environmentId);
  const openMate = useOpenMate();
  const openTask = useOpenAskedTask();

  const card = run.card;
  const crewAtWork = card !== null && AT_WORK.has(card.phase);
  // A crewmate of the crew at work whose agent's plan is used up: the card's line and its press.
  const heldWait = card?.waits?.kind === "held" ? card.waits : null;
  const crewHeld =
    heldWait === null || snapshot === null
      ? null
      : {
          crewId: snapshot.crewId,
          words: heldWait.detail ?? heldWait.words,
          press:
            card?.press == null
              ? null
              : {
                  label: card.press.label,
                  onPress: (from: HTMLElement) => run.onAct(card.press!, from),
                },
        };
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
  const face = mateFace(faceFacts);
  const bar = mateBar({
    mateProjectId: mate.projectId ?? "",
    tasks,
    openWork: projectParts.openWork,
    marks: projectParts.marks,
    unread: projectParts.unread,
    builderWork: pieces,
    crews: crewsInput,
    live: projectParts.live,
    release: projectParts.release,
  });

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
  const settings = useMateSettingsLocation(groupId, mate.projectId);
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
        // Its sheet over the page, as a Draft's row opens its own.
        if (groupId !== null) openTask({ taskId: open.taskId, appId: groupId });
        return;
    }
  };
  const rowOf = (row: MateBarRow) => ({ row, onOpen: () => openRow(row) });
  const groups: ReadonlyArray<WorkGroup> = [
    { stop: 1, rows: (bar.inProgress ?? []).map(rowOf) },
    { stop: 2, rows: (bar.inReview ?? []).map(rowOf) },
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
              held={crewHeld}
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
        mateLine={
          groupId === null || !showsNextRelease(nextRelease) ? undefined : (
            <MateNextReleaseBarLine groupId={groupId} links={nextRelease} />
          )
        }
        matePopover={
          <MatePopover
            groups={listed(groups, draftWordsOf(groupId))}
            hold={
              bar.hold === undefined || groupId === null
                ? undefined
                : {
                    cause: bar.hold.cause,
                    press: bar.hold.press,
                    onPress: () => {
                      if (bar.hold !== undefined)
                        void navigate(githubHoldLocation(groupId, bar.hold));
                    },
                  }
            }
            mateName={mate.name}
            queued={bar.queued}
            unread={bar.unread}
          />
        }
        mateFaceSlot={openingSlot}
        onSettings={settings === null ? null : () => void navigate(settings)}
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
        opens={projectParts.opens}
        panelMenu={
          sidePanel !== null && panelLaunches(reach) ? (
            <SurfaceMenuItems actions={sidePanel.actions} open={sidePanel.open} />
          ) : null
        }
        panelSheet={panelSheet}
        panelOpen={sidePanel?.isOpen ?? false}
        panelShortcut={sidePanel?.shortcut}
        project={projectName === null ? null : { name: projectName, ...mark }}
      />
      {run.dialog}
    </>
  );
}
