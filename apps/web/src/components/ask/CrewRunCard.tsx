/**
 * A crew's run read off the Mate's crew for the task's lifecycle card (`CrewChangeCard`): its
 * answer (`crewRunCard`) with its presses wired — a piece's review, the crew's commands, the run
 * dialog that raises a limit or starts again on what is left. `useCrewRunCard` reads it for a card
 * in a conversation, `useCrewRunNow` for the crew's current run, and `CrewRunChangeCard` draws
 * either as the task's card: the crew as the worker of the one card a piece of work has.
 */
import { useHourClock } from "../../hooks/useHourClock";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { CREW_PROCESS_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  crewRunOfCard,
  crewRunRead,
  type CrewStartHeld,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewRunLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { crewAtWorkLastSaid } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type CrewCommand,
  type EnvironmentId,
  type ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, use, useMemo, useRef, useState } from "react";

import { buildThreadRouteParams } from "~/threadRoutes";
import { crewRunsOnMarks } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { openCrewView } from "~/zerops/crew/crewTab";
import { useMateMainConversation } from "~/zerops/useBoardTasks";

import { useCrewmatesNow } from "~/zerops/crew/crewmatesNow";
import { useCrew, useCrewFramesOfMate, useCrewTaskHold } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useCrewMeter } from "~/zerops/crew/useCrewMeter";
import { useMateProviders } from "~/zerops/crew/useMateProviders";
import { useCrewOpenLogins } from "~/components/zerops/crew/useCrewLimit";
import { type ReviewTarget, useOpenReview, useReviewShows } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useNowMs } from "~/zerops/useNowMs";
import { useMateAppId } from "~/zerops/useTaskSession";
import { useWorkChange } from "~/zerops/useAppWork";
import { useEnvironmentProjectRef } from "~/zerops/useZeropsFeeds";
import { useHqProjectPerson, zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { crewModePressLock } from "../zerops/crew/CrewHead.logic";
import { crewCommandKey, useCrewAct, type CrewPressing } from "~/zerops/crew/crewAct";
import { CrewCardRoom, crewCardRoomKnown, useCardRoomKept } from "../chat/CrewCardRoom";
import { TimelineCrewCardsCtx, TimelineCrewEndsCtx } from "../chat/timelineContext";
import { crewRunEndKey } from "../chat/useCrewRunEnds";
import { WordsItemContext } from "../chat/chapterTask";
import {
  crewCardCrews,
  crewCardInRoom,
  crewCardKeyOf,
  crewCardProposedAgain,
  crewCardAnswers,
} from "./crewRunAsk.logic";
import type { MessagesTimelineRow } from "../chat/timelineRows/row";
import { CrewRunDialog, type CrewRunDialogAsk } from "../zerops/crew/CrewRunDialog";
import { CrewChangeCard, crewCardActions } from "./CrewChangeCard";
import { crewTaskCardId } from "../chat/conversationCards.logic";
import { SightedCard } from "./SightedCard";
import { pressDraft } from "../chat/pressDraft";
import {
  type CrewCardAct,
  type CrewCardActions,
  type CrewCopy,
  type CrewOfferAct,
  type CrewOnCardInput,
  type CrewProposal,
  crewCardSheet,
  crewOnCard,
  withCrewPress,
  crewTaskTitle,
  isCrewOfferAct,
} from "./crewOnCard.logic";
import { type CrewTaskPanelRead, useCrewTaskPanelFeed } from "./crewTaskPanel";
import { useCrewReportFaces } from "./CrewReport";
import { endedWhen } from "./EndedRunRow";
import type { CrewTaskFrameRead } from "./useCrewTaskCard";
import type { TaskWaysRead } from "../zerops/TaskHeadWays";
import {
  type CrewRunCard,
  type CrewRunNowInput,
  type CrewRunPiece,
  type CrewRunViewer,
  crewRunCard,
  crewRunCardSharer,
  crewRunNow,
} from "./crewRunCard.logic";

export interface CrewRunCardActions {
  /** A press of the run's: a piece's review, a command to the crew, the run dialog. */
  readonly onAct: (act: CrewCardAct, from: HTMLElement | null) => void;
  /** Sends what the reader wrote: a question's answer, or words for the crew's lead. */
  readonly onReply: CrewCardActions["onReply"];
  /** A piece's row: its review where it waits for this reader's. */
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** Each crewmate's face and chat, for a run only its report tells and Ask … to change it. */
  readonly faces: CrewCardActions["faces"];
  readonly onOpenChat?: CrewCardActions["onOpenChat"];
  readonly faceOpens?: CrewCardActions["faceOpens"];
  /** The crew's press under way, which the card draws working and holds the others by. */
  readonly pressing?: CrewPressing | null | undefined;
}

/** The task a card is, for its head's side panel (`crewCardSheet`). */
export interface CrewRunCardTask {
  /** The card's own key among the conversation's (its fence's, its run's), for its side panel. */
  readonly key: string;
  /** The taken Board task whose chapter the card stands in; `null` for none. */
  readonly chapterTask: string | null;
  /** The task as its Mate wrote it for the crew; `null` where the card holds none. */
  readonly brief: string | null;
}

/**
 * A crew's run in a conversation as its task's lifecycle card: the crew proposed for the task
 * (`proposal`) until the reader's press, then the crew as the card's worker from its set-up
 * (`copies`) through its run (`card`) to how it ended. A press it does not know as the run's
 * (Create, Start with, Edit, Not now) is its host's (`onPropose`).
 */
export function CrewRunChangeCard({
  frame,
  title: own,
  task,
  taskWays,
  card,
  proposal = null,
  pressed = false,
  copies = null,
  removed = false,
  upNext = null,
  missed = false,
  held = null,
  asked = false,
  unread,
  where = null,
  putOff = null,
  takenAgain = false,
  pick,
  refused = null,
  pressing = null,
  endedAt = null,
  onAct,
  onReply,
  onPiece,
  onPropose,
  faces,
  onOpenChat,
  faceOpens,
}: CrewRunCardActions & {
  /** Who the card names beside its crew (`useCrewTaskFrame`). */
  readonly frame: CrewTaskFrameRead;
  /** The task in its own words, which name it until a Draft holds its work (`crewTaskTitle`). */
  readonly title: string;
  readonly task: CrewRunCardTask;
  /** Its Board task's press and ways, where it is that task's one card in its chapter. */
  readonly taskWays?: TaskWaysRead | undefined;
  readonly card: CrewRunCard | null;
  readonly proposal?: CrewProposal | null | undefined;
  /** The proposal's press is under way (`useCrewCardStart`). */
  readonly pressed?: boolean | undefined;
  readonly copies?: { readonly rows: ReadonlyArray<CrewCopy>; readonly since?: string } | null;
  /** The crew was removed, while the task was its or since. */
  readonly removed?: boolean | undefined;
  /** Its start waits up next for another crew's turn, behind that crew where the Mate names it. */
  readonly upNext?: CrewOnCardInput["upNext"];
  /** Its start waited up next and could not begin when its turn came. */
  readonly missed?: boolean | undefined;
  /** Why its start waits on the Mate, in the crew's words (`crewStartHeld`). */
  readonly held?: CrewStartHeld | null | undefined;
  /** The Mate was asked from the card to clear it, and is at it. */
  readonly asked?: boolean | undefined;
  /**
   * The crew the card is for is still to be read, on a card that keeps its room meanwhile
   * (`CrewCardRoom`); absent for one whose room its row keeps.
   */
  readonly unread?: boolean | undefined;
  /** Where the task's work goes, where that needs saying (`crewDraftLine`). */
  readonly where?: string | null | undefined;
  /** The reader put the proposal off, in the words of how. */
  readonly putOff?: string | null | undefined;
  /** Its Board task was taken again since the card's own take (`ChapterTask.takenAgain`). */
  readonly takenAgain?: boolean | undefined;
  /** The Mate's crews the person picks among, while the card cannot tell which is meant. */
  readonly pick?: ReadonlyArray<{ readonly crewId: string; readonly name: string }> | undefined;
  /** Why the reader's last press did not take, until the next one. */
  readonly refused?: string | null | undefined;
  /** When the run ended, as its report came; `null` before the report. */
  readonly endedAt?: string | null | undefined;
  /** The proposal's own presses; absent for a card that proposes nothing. */
  readonly onPropose?: ((act: CrewOfferAct) => void) | undefined;
}) {
  const clock = useHourClock();
  const nowMs = useNowMs(false);
  const standing = useMemo(
    () =>
      crewOnCard({
        proposal,
        pressed,
        copies,
        run: card,
        short: null,
        you: frame.you,
        removed,
        upNext,
        missed,
        held,
        asked,
        where,
        putOff,
        takenAgain,
        pick,
        endedWhen: endedWhen(endedAt, nowMs, clock),
        mateName: frame.mate.name,
        task: taskWays === undefined ? undefined : { done: taskWays.done, ways: taskWays.ways },
      }),
    [
      asked,
      card,
      copies,
      endedAt,
      frame.mate.name,
      frame.you,
      nowMs,
      pick,
      pressed,
      proposal,
      putOff,
      takenAgain,
      removed,
      taskWays,
      upNext,
      missed,
      held,
      where,
    ],
  );
  const crew = standing === null ? null : withCrewPress(standing, pressing, crewCommandKey);
  // Wearing a Draft's number it is that change, named as the Draft's own card names it.
  const draft = crew?.draft ?? null;
  const work = useWorkChange(draft === null ? null : frame.appId, { number: draft ?? 0 });
  const title = crewTaskTitle({ own, draft, work });
  const act = (pressed: CrewCardAct, from: HTMLElement | null) =>
    pressed.kind === "task"
      ? taskWays?.onWay(pressed.way)
      : isCrewOfferAct(pressed)
        ? onPropose?.(pressed)
        : onAct(pressed, from);
  // Its head opens the task's side panel: its Board task's, its Draft's, else its own.
  const openReview = useOpenReview();
  const sheet = crewCardSheet({
    appId: frame.appId,
    chapterTask: task.chapterTask,
    draft: card?.draft ?? null,
    row: crew?.draft != null,
  });
  const opens: ReviewTarget =
    sheet.kind === "crew"
      ? { kind: "crew-card", key: task.key }
      : sheet.kind === "draft"
        ? { kind: "change", groupId: sheet.groupId, number: sheet.number }
        : sheet;
  const picked = useReviewShows(opens);
  const open = () => {
    if (sheet.kind !== "draft") return openReview(opens);
    // Where every press on a Draft goes (`pressDraft`): its card, else its sheet.
    pressDraft({ appId: sheet.groupId, number: sheet.number, openReview });
  };
  // The panel is handed the very answer the card draws, and its presses, while it shows it.
  const panel: CrewTaskPanelRead | null =
    !picked || sheet.kind !== "crew" || crew === null
      ? null
      : {
          title,
          crew,
          frame,
          actions: crewCardActions({ onAct: act, onReply, onPiece, faces, onOpenChat, faceOpens }),
          brief: task.brief,
          usage: card?.usage ?? [],
          refused,
        };
  useCrewTaskPanelFeed(task.key, panel);
  const boxRef = useRef<HTMLDivElement>(null);
  const [stood, setStood] = useState(false);
  if (!stood && unread !== true && crew !== null) setStood(true);
  const waits =
    crewCardInRoom({ unread, stood, end: card?.end ?? null }) && crewCardRoomKnown(task.key);
  useCardRoomKept(unread === undefined || waits || crew === null ? null : task.key, boxRef);
  if (waits) return <CrewCardRoom room={task.key} title={title} />;
  if (crew === null) return null;
  return (
    <div ref={boxRef}>
      <CrewChangeCard
        app={frame.app}
        crew={crew}
        mate={frame.mate}
        reader={frame.reader}
        faces={faces}
        onAct={act}
        faceOpens={faceOpens}
        onOpen={open}
        onOpenChat={onOpenChat}
        onPiece={onPiece}
        onReply={onReply}
        picked={picked}
        refused={refused}
        title={title}
      />
    </div>
  );
}

/**
 * What a card's press starts: the card, its conversation and Draft, what goes first through the
 * dialog's own presses (the proposal's goal saved as the brief), and what Start tells the crew once
 * its run is on.
 */
export type CrewRunCardStart = NonNullable<CrewRunDialogAsk["card"]> & {
  readonly after: CrewRunDialogAsk["after"];
};

/** What a surface's Start and Finish name: the card and its Draft, and what follows Start. */
interface CrewRunSurfaceStart {
  readonly card: NonNullable<CrewRunDialogAsk["card"]>;
  readonly after: CrewRunDialogAsk["after"];
}

/** A crew run's answer, read for one surface, with its presses wired and its dialog to mount. */
interface CrewRunSurface {
  readonly card: CrewRunCard | null;
  readonly onAct: CrewRunCardActions["onAct"];
  readonly onReply: CrewCardActions["onReply"];
  /** Why the last command did not take, until the next one. */
  readonly refused: string | null;
  /** That command was words told to the lead (`CrewAct.refusedTell`). */
  readonly refusedTell: boolean;
  readonly pressing: CrewPressing | null;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** This reader may run the crew: a press on it is theirs. */
  readonly acts: boolean;
  readonly dialog: ReactNode;
}

/**
 * A crew run read off the Mate's crew, for its card or for the conversation's header, with its
 * presses wired: a piece's review, the crew's commands, the run dialog. `ask`: the
 * card's, or `null` for the crew's current run. `start`: what Start and Finish name; `null` names
 * the card the current run names, where it names one.
 */
function useCrewRunSurface({
  environmentId,
  crewId = "",
  ask,
  start,
  derive,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  readonly ask: string | null;
  readonly start: CrewRunSurfaceStart | null;
  readonly derive: (input: CrewRunNowInput) => CrewRunCard | null;
}): CrewRunSurface {
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const mateName = mate?.name ?? MATE_WORD;
  const { snapshot, view, current, relayed = null } = useCrew(environmentId, crewId);
  const doing = useCrewmatesNow(environmentId, { snapshot, view, current, relayed });
  // The crew the feed answered for (by default the one at work): every press names it, since the
  // Mate takes a press that names no crew for its first.
  const shownCrewId = snapshot?.crewId ?? crewId;
  const access = useCrewAccess(environmentId, snapshot);
  const commands = useCrewCommand(environmentId, undefined, shownCrewId);
  const cost = useCrewMeter(environmentId, snapshot);
  const logins = useMateProviders(environmentId);
  const runsOn = useMemo(
    () => (snapshot === null ? undefined : crewRunsOnMarks(snapshot.crewmates, logins)),
    [logins, snapshot],
  );
  // What a crewmate held by its agent's usage limit can go on with (its row's press).
  const openLogins = useCrewOpenLogins(environmentId);
  const openReview = useOpenReview();
  const appId = useMateAppId(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const project = useEnvironmentProjectRef(environmentId);
  const people = useHqProjectPerson(project?.projectId ?? "");
  const owner = zeropsMateOwnerOf(people?.owner, viewerSubject);
  const [dialog, setDialog] = useState<CrewRunDialogAsk | null>(null);
  const navigate = useNavigate();
  const mainConversation = useMateMainConversation(environmentId);
  // One press of the crew's at a time, every card of the crew drawing it (`useCrewAct`).
  const crewAct = useCrewAct(`${environmentId}:${shownCrewId}`, snapshot, commands);
  const { refused, refusedTell, pressing } = crewAct;
  const send = (command: CrewCommand) => {
    crewAct.press(command);
  };
  const run = snapshot?.run ?? null;
  // The run's clock and how long a wait stood move on, by the minute, while the run works.
  const ownRun = crewRunOfCard(run, ask);
  const nowMs = useNowMs(ownRun !== null && crewRunRead(snapshot).busy);
  const clock = useHourClock();
  // A piece's row and a face claim no work the crew denies. A frame that is not current keeps its
  // words, as it last said them, and its faces work as HQ says (`relayed`), else none does (`told`).
  const told = current || relayed !== null;
  const workingKey = [...crewAtWorkLastSaid({ snapshot, view, current, relayed })].join("\n");
  const working = useMemo(
    () => new Set(workingKey === "" ? [] : workingKey.split("\n")),
    [workingKey],
  );
  const [share] = useState(crewRunCardSharer);
  const lock = crewRunLock(access);
  // Stop is every member's, as the Crew tab's head offers it; a colleague reading along has none.
  const stops = crewModePressLock("stop", run, access) === null && !access.reading;
  const viewer: CrewRunViewer =
    lock === null
      ? { kind: "runs" }
      : {
          kind: "reads",
          lock: lock.ownership,
          owner: owner === undefined || owner.isViewer ? null : owner.name,
        };
  const card = share(
    derive({
      environmentId,
      crew: snapshot,
      working,
      current: told,
      mateName,
      viewer,
      ready: current && !access.reading,
      stops,
      meter: cost.meter,
      plan: cost.plan,
      ...(runsOn === undefined ? {} : { runsOn }),
      doing,
      nowMs,
      clock,
      opensChanges: appId !== null,
      openLogins,
    }),
  );
  // Finish on the crew's current run names the card that run named, so that card follows it.
  const named: CrewRunSurfaceStart | null =
    start ??
    (run?.ask === undefined || run.from === undefined
      ? null
      : {
          card: {
            key: run.ask,
            from: run.from,
            ...(run.draft === undefined ? {} : { draft: { number: run.draft.number } }),
          },
          after: null,
        });
  const act = (press: CrewCardAct, from: HTMLElement | null) => {
    // The offer's own presses (Create, Start with, Edit) are the card's host's.
    if (isCrewOfferAct(press)) return;
    switch (press.kind) {
      case "start":
        setDialog(named === null ? { after: null } : { after: named.after, card: named.card });
        return;
      case "finish":
        // A new run on what is left, naming the card, so the card follows it.
        setDialog(
          named === null
            ? { after: null }
            : {
                after: null,
                card: {
                  key: named.card.key,
                  from: named.card.from,
                  ...(run?.draft === undefined ? {} : { draft: { number: run.draft.number } }),
                },
              },
        );
        return;
      case "review":
        openReview(
          { kind: "crew-task", environmentId, crewId: shownCrewId, taskId: press.taskId },
          { from },
        );
        return;
      case "changes":
        if (appId !== null)
          openReview(
            {
              kind: "change",
              groupId: appId,
              number: press.draft.number,
            },
            { from },
          );
        return;
      case "command":
        send(press.command);
        return;
      // A crewmate's conversation is the card's own to open (`CrewChangeCard`).
      case "chat":
        return;
      // Its page in the Crew tab of the conversation the run reports to, which opens with it.
      case "model": {
        const conversation = run?.from?.conversationId ?? mainConversation;
        if (conversation === undefined) return;
        const ref = scopeThreadRef(environmentId, ThreadId.make(conversation));
        openCrewView(ref, { kind: "crewmate", handle: press.handle, crew: shownCrewId });
        void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
        return;
      }
    }
  };
  return {
    card,
    acts: viewer.kind === "runs",
    onAct: act,
    // An answer goes to the crewmate who asked; words for a lead that stopped short, to the lead.
    onReply: (reply, text, taken) => {
      if (reply.kind === "tell") {
        crewAct.press({ _tag: "tell", text, mentions: [] }, [], taken);
      } else {
        const { handle, taskId, replyKey } = reply;
        const key = replyKey === undefined ? {} : { replyKey };
        crewAct.press({ _tag: "answer", handle, taskId, ...key, text }, [], taken);
      }
    },
    refused,
    refusedTell,
    pressing,
    onPiece: (piece, from) => {
      if (piece.opens !== null)
        openReview(
          { kind: "crew-task", environmentId, crewId: shownCrewId, taskId: piece.opens.taskId },
          { from },
        );
    },
    dialog: (
      <CrewRunDialog
        ask={dialog}
        current={current}
        environmentId={environmentId}
        hasLead={view?.lead != null}
        mateName={mateName}
        onClose={() => setDialog(null)}
        snapshot={snapshot}
      />
    ),
  };
}

/**
 * The card of a crew run in a conversation, read off the Mate's crew, with its presses wired and
 * the run dialog mounted beside the card as `dialog`. `proposal`: the run the card proposes, or
 * `null` for a card that draws only a run its own press started. `start`: what Start begins, for a
 * card that may start a run.
 */
export function useCrewRunCard({
  threadRef,
  crewId,
  picks = false,
  ask,
  proposal,
  draftHeld,
  start,
}: {
  readonly threadRef: ScopedThreadRef;
  /** The crew, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  /** The card cannot tell which crew it is for: it offers no Start and draws no crew. */
  readonly picks?: boolean;
  readonly ask: string;
  readonly proposal: { readonly why: string | null; readonly goal: string } | null;
  readonly draftHeld: string | null;
  readonly start: CrewRunCardStart;
}): CrewRunCardActions & {
  readonly card: CrewRunCard | null;
  readonly refused: string | null;
  /** When its run ended, as its report came; `null` before one. */
  readonly endedAt: string | null;
  readonly dialog: ReactNode;
} {
  const ended = useRunEnded(ask);
  const report = ended?.receipt ?? null;
  // The card's own crew's faces: Ask ‹lead› to change it opens that lead's conversation.
  const { faces, onOpenChat, faceOpens } = useCrewReportFaces(
    threadRef.environmentId,
    threadRef,
    crewId,
  );
  const { after, ...card } = start;
  const surface = useCrewRunSurface({
    environmentId: threadRef.environmentId,
    ...(crewId === undefined ? {} : { crewId }),
    ask,
    start: { card, after },
    derive: (input) =>
      crewRunCard({
        ...input,
        ...(picks ? { crew: null, picks: true as const } : {}),
        key: ask,
        proposal,
        report,
        answered: ended?.answered ?? NONE_ANSWERED,
        draftHeld,
      }),
  });
  return { ...surface, faces, onOpenChat, faceOpens, endedAt: ended?.at ?? null };
}

/**
 * The crew's current run, whichever card named it, as the conversation's header reads it
 * (`crewRunNow`), with the same presses as its card; `null` card while the crew has no run.
 */
export function useCrewRunNow({
  environmentId,
  crewId,
  runId = null,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  /** The run its card stands for in a conversation, whose report says when it ended. */
  readonly runId?: string | null;
}): CrewRunSurface & {
  /** When that run ended, as its report came; `null` before one. */
  readonly endedAt: string | null;
} {
  const ended = useRunEnded(runId === null ? null : crewRunEndKey(runId));
  const surface = useCrewRunSurface({
    environmentId,
    ...(crewId === undefined ? {} : { crewId }),
    ask: null,
    start: null,
    derive: (input) =>
      crewRunNow(
        input,
        ended === null ? null : { report: ended.receipt, answered: ended.answered },
      ),
  });
  return {
    ...surface,
    endedAt: ended?.at ?? null,
  };
}

/** A stopped piece of a crew's run as the crew's card says it: why, and its way on. */
export interface CrewPieceStopped {
  /** Where it stands, then why (its row's place and words); `null` where it did not break. */
  readonly words: string | null;
  /** Its way on (`CrewRunCard.fixes`), pressed as the crew's card presses it; `null` for none. */
  readonly fix: {
    readonly label: string;
    readonly does: string;
    readonly disabled: boolean;
    readonly onPress: (from: HTMLElement) => void;
  } | null;
}

/**
 * A stopped piece of the crew's current run, read off the run as the crew's card draws it
 * (`crewRunNow`), so a builder's conversation says of its piece what the Mate's card says, with
 * the same press: `children` draws it, `null` while the run does not hold the piece.
 */
export function CrewStoppedPiece({
  run,
  taskId,
  children,
}: {
  readonly run: Parameters<typeof useCrewRunNow>[0];
  readonly taskId: string;
  readonly children: (stopped: CrewPieceStopped | null) => ReactNode;
}) {
  const { card, onAct, pressing } = useCrewRunNow(run);
  // A review is drawn in its piece's row: the row that says this task's state.
  const piece = card?.pieces.find((each) => each.shows === taskId);
  if (card === null || piece === undefined) return children(null);
  const fix = card.fixes[taskId];
  return children({
    words: piece.tone === "failed" ? CREW_PROCESS_WORDS.pieceBroke(piece.place, piece.words) : null,
    fix:
      fix === undefined
        ? null
        : {
            label: fix.label,
            does: fix.does,
            disabled: fix.disabled || pressing !== null,
            onPress: (from) => onAct(fix, from),
          },
  });
}

/**
 * A fence's card under the key it has where it stands (`crewCardKeyOf`), by which it is found where
 * a crew's task is shown (`crewTaskCardOf`): the card is drawn from its ask with that key.
 */
export function PlacedCrewCard<Ask extends { readonly key: string }>({
  ask,
  environmentId,
  children,
}: {
  readonly ask: Ask;
  readonly environmentId: EnvironmentId;
  readonly children: (placed: Ask) => ReactNode;
}) {
  const text = ask.key;
  const item = use(WordsItemContext);
  const frames = useCrewFramesOfMate(environmentId);
  const reported = use(TimelineCrewEndsCtx).has(text);
  const key = useMemo(
    () =>
      crewCardKeyOf(
        { text, item },
        frames.map(({ crew }) => ({ snapshot: crew.snapshot })),
        reported,
      ),
    [frames, item, reported, text],
  );
  const placed = useMemo(() => ({ ...ask, key }), [ask, key]);
  return <SightedCard cardId={crewTaskCardId(key)}>{children(placed)}</SightedCard>;
}

/**
 * What holds a task's card in its conversation (`useCrewTaskHold`), by the card's key, the end
 * report there that names it, and whether a later answer there proposed its crew again
 * (`useCrewCardAnswers`): every host of a task's card reads it before it reads its crew.
 */
export function useCrewTaskCardHold(
  environmentId: EnvironmentId,
  card: {
    readonly key: string;
    /** The crew its fence names (`crewCardCrew`). */
    readonly crew: string;
    /** The answer it stands in (`WordsItemContext`); `null` outside a conversation's timeline. */
    readonly item: string | null;
  },
) {
  return useCrewTaskHold(
    environmentId,
    card.key,
    useRunEnded(card.key)?.receipt ?? null,
    crewCardProposedAgain(use(TimelineCrewCardsCtx), card),
  );
}

/** Each answer's crews, read once per answer: an answer's words are a new object when they change. */
const crewsOfAnswer = new WeakMap<object, ReadonlyArray<string>>();

const NO_CARDS: ReadonlyMap<string, ReadonlyArray<string>> = new Map();

/**
 * The Mate's answers holding a task's card for each crew in the conversation, by crew
 * (`crewCardCrews`), the newest last: the same map while no answer draws a card for a crew again,
 * so the cards reading it redraw only when one does.
 */
export function useCrewCardAnswers(
  stableRows: ReadonlyArray<MessagesTimelineRow>,
): ReadonlyMap<string, ReadonlyArray<string>> {
  const previous = useRef(NO_CARDS);
  return useMemo(() => {
    const next = crewCardAnswers(
      stableRows.flatMap((row) => {
        // A settled run's words are a row of their own; what it wrote mid-run stands in its record.
        const words =
          row.kind === "message"
            ? [row.message]
            : row.kind === "record"
              ? row.items.flatMap((item) => (item.kind === "note" ? [item.message] : []))
              : [];
        return words.flatMap((message) => {
          if (message.role !== "assistant") return [];
          let crews = crewsOfAnswer.get(message);
          if (crews === undefined) {
            crews = crewCardCrews(message.text);
            crewsOfAnswer.set(message, crews);
          }
          return crews.length === 0 ? [] : [{ id: message.id, crews }];
        });
      }),
    );
    const kept = previous.current;
    if (
      next.size !== kept.size ||
      [...next].some(([crew, ids]) => kept.get(crew)?.join("\n") !== ids.join("\n"))
    ) {
      previous.current = next;
    }
    return previous.current;
  }, [stableRows]);
}

const NONE_ANSWERED: ReadonlySet<number> = new Set();

/** A run's end report in the conversation, by its card's key or its run's (`useCrewRunEnds`). */
function useRunEnded(key: string | null) {
  const ends = use(TimelineCrewEndsCtx);
  return key === null ? null : (ends.get(key) ?? null);
}
