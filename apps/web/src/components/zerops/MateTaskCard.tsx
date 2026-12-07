/**
 * A task, as its conversation shows it: one card heads it there, in the look of every card of the
 * conversation (`ConversationCard`) — the card of the board ask that proposed it here, once taken
 * here (`TaskAskHead` at its end), else its chapter's own (`TaskChapter`): the task's title, where
 * it came from on one quiet line, where it stands, its press and ··· for the rest, its brief folded
 * under it with how long it worked and what it cost (`TaskHeadingEnd`); the same head pinned over
 * the column while its chapter is read (`MateTaskBar`); an automated Mate's question as the Mate
 * asking (`TaskQuestionView`). The words the agent got with it are its brief, never the person's,
 * so they are never drawn; what people say about the task afterwards, told to its Mate, is drawn
 * as theirs, said where (`MateTaskMessageRow`).
 */
import { taskWorkKey } from "@t3tools/shared/hqWork";
import {
  mateTaskSourceAuthor,
  mateTaskSourceLabel,
  mateTaskSourceLink,
  type EnvironmentId,
  type MateTaskMessage,
  type MateTaskSource,
} from "@t3tools/contracts";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  EllipsisIcon,
  HashIcon,
  MessagesSquareIcon,
  SquareKanbanIcon,
} from "lucide-react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { type ReactNode, use, useMemo, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import {
  pullRequestName,
  taskAskBeyondTitle,
  type ConversationTask,
} from "~/zerops/automatedMate.logic";
import { spentWords, type TaskSession } from "~/zerops/taskSession.logic";
import { endedWords, workedWords } from "~/zerops/taskStatus";
import { useMateAppId, useTaskSession } from "~/zerops/useTaskSession";
import { useOpenTaskConversation } from "~/zerops/useBoardTasks";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useCrew } from "~/zerops/crew/useCrew";
import { useRightPanelStore } from "~/rightPanelStore";
import { useHqPersonNames, usePersonNames, useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { projectNameInApp, STOP_WORDS, zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";
import { WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import {
  chapterStanding,
  type ChapterStanding,
} from "@t3tools/client-runtime/zerops/work/workCard";
import {
  isEndedLane,
  laneOf,
  putOrigin,
  TAKEN_TASK_PRESSES,
} from "./projectAutomation/taskBoard.logic";
import { taskBarScope, taskCardKey, useTaskBarCard } from "./taskCardSight";
import { taskChapterPress, taskRecordStanding } from "./taskChapter.logic";
import { TaskOutcomeLine } from "./board/TaskLine";
import { taskOutcome } from "./board/taskLife.logic";
import {
  taskMessageOrigin,
  taskMessageWords,
  type TaskMessageOrigin,
} from "./mateTaskMessage.logic";

import { cn } from "~/lib/utils";

import { TEXT_EDGE, TEXT_EDGE_OUT } from "../chat/runTray";
import { STOPS_TONE, UpNextRow } from "./process/WorkCard";
import { useChangeMoment } from "../chat/runResultFacts";
import type { UpNextTask } from "../chat/MessagesTimeline.logic";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import { Collapsible, CollapsiblePanel } from "../ui/collapsible";
import { MessageBubble } from "../ui/message-bubble";

import { GitHubIcon } from "../Icons";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { PersonAvatar } from "./primitives";
import { Button, InlineButton } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { StopGlyph, Stops } from "../ui/stops";
import { AskCard, AskFooter, ConversationCard } from "../ask/AskCard";
import { useCrewRunNow } from "../ask/CrewRunCard";
import { SightedCard } from "../ask/SightedCard";
import { taskCardId } from "../chat/conversationCards.logic";
import { type AskState, askKeyOf } from "../ask/ask.logic";
import { Text } from "~/components/ui/text";
import { LineMark } from "../chat/LineMark";
import { TaskBrief, type TaskBriefAttached } from "./TaskBrief";
import type { ChatImageAttachment } from "~/types";

/** "acme/tea-shop#12 · opened by nova-dev": where the task came from, and whose it is. */
function mateTaskCardSource(task: MateTaskSource): string {
  const where = mateTaskSourceLabel(task);
  const author = mateTaskSourceAuthor(task);
  return author === null ? where : `${where} · opened by ${author}`;
}

const NOT_KNOWN: TaskSession = {
  status: null,
  taskId: null,
  stoppable: false,
  workedMs: null,
  spentUsd: null,
  change: null,
  pullRequest: null,
};

/**
 * Where a task came from, as a mark: GitHub's, a Slack channel's, a Discord thread, a webhook, a
 * schedule, a conversation, the Board itself.
 */
/**
 * A task's mark in the conversation: the Board's, whatever sent the task there. Where it came from
 * is said in words under its title, so the faces' column holds one mark for every chapter.
 */
function TaskMark() {
  return <SquareKanbanIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
}

/** Where a task stands on its application's Board: its sheet opens there (`?work=t:<id>`). */
interface TaskOnBoard {
  readonly groupId: string;
  readonly taskId: string;
}

/** What the reader may do with a task from its conversation; each absent where it is not offered. */
export interface TaskActs {
  /** Where its panel opens on the Board; `null` while not known: nothing to press. */
  readonly board: TaskOnBoard | null;
  /** Stops it, asked first: an automated Mate's task, for an Owner or Admin while it can stop. */
  readonly onStop?: (() => void) | undefined;
  /** A task the person took: marks it done (its taker), or puts it back on the Board's queue. */
  readonly onDone?: (() => void) | undefined;
  readonly onRelease?: (() => void) | undefined;
}

const NO_ACTS: TaskActs = { board: null };

/** A task's session and its presses, as its card and its bar read them (`useTaskSession`). */
function useTaskActs(
  task: ConversationTask,
  environmentId: EnvironmentId,
  conversationId: string,
  announce = false,
): { readonly session: TaskSession; readonly appId: string | null; readonly acts: TaskActs } {
  const watching = use(ConversationWatchContext);
  const { session, appId, stop, done, release } = useTaskSession(
    task.source,
    environmentId,
    conversationId,
    task.taskId,
    !watching && announce,
  );
  return {
    session,
    appId,
    acts: {
      board:
        appId === null || session.taskId === null
          ? null
          : { groupId: appId, taskId: session.taskId },
      onStop: watching ? undefined : (stop ?? undefined),
      onDone: watching ? undefined : (done ?? undefined),
      onRelease: watching ? undefined : (release ?? undefined),
    },
  };
}

/** Where a task came from, said by the reader's client where its source names nobody it knows. */
interface TaskCardOrigin {
  readonly words: string;
  /** Who put it on the Board: their disc stands for the words, which are its tooltip. */
  readonly putBy?: string | undefined;
  /** The reader put it: its chapter says nothing of where it came from, nor who put it. */
  readonly here?: boolean;
  /** Opens the chat it was put from. */
  readonly onOpen?: () => void;
}

/**
 * The end of a task's head: where it stands, as its chapter's work card says it
 * (`chapterStanding`); its one next press (`taskChapterPress`); and ··· with the rest —
 * Mark done and Put back for a task a person took, Stop (asked first, in place), Open on the
 * Board, the chat it was put from, where it came from, its pull request. One for the task's card
 * and the bar pinning it, so both say the same words. Until where it stands is read, the word
 * keeps its room unseen.
 */
export function TaskHeadingEnd({
  task,
  session,
  standing = taskRecordStanding(session),
  acts,
  origin,
  parts,
}: {
  readonly task: MateTaskSource;
  readonly session: TaskSession;
  /** Where it stands (`useChapterStanding`); by default its record's, as no change of it is read. */
  readonly standing?: ChapterStanding | null | undefined;
  readonly acts: TaskActs;
  readonly origin?: TaskCardOrigin | undefined;
  /**
   * Lays its presses out where a card wants them, in place of the end: its one press (or, while
   * Stop is asked, the question with Keep and Stop) and ··· apart. Where the task stands is then
   * the card's own to draw.
   */
  readonly parts?:
    | ((parts: { readonly press: ReactNode; readonly menu: ReactNode }) => ReactNode)
    | undefined;
}) {
  const [asking, setAsking] = useState(false);
  const { board, onStop, onDone, onRelease } = acts;
  const press = taskChapterPress(session, onDone !== undefined);
  const link = mateTaskSourceLink(task);
  const { pullRequest } = session;
  const stopAsk =
    asking && onStop !== undefined ? (
      <span
        className="ms-auto flex min-w-0 items-center gap-1 text-prose"
        data-zerops-surface="mate-task-stop-ask"
      >
        <span className="min-w-0 truncate text-muted-foreground">
          Stop this task? Its Mate stops where it got to.
        </span>
        <Button onClick={() => setAsking(false)} size="sm" variant="ghost">
          Keep
        </Button>
        <Button
          onClick={() => {
            setAsking(false);
            onStop();
          }}
          size="sm"
          variant="destructive"
        >
          Stop
        </Button>
      </span>
    ) : null;
  const chapterPress =
    press === null ? null : (
      <Button onClick={onDone} size="xs" variant="secondary">
        {TAKEN_TASK_PRESSES.done}
      </Button>
    );
  if (stopAsk !== null && parts === undefined) return stopAsk;
  // Where the task stands, its line lit at its stop in its state's colour, and its word: what tells
  // one chapter from the next. Until it is read, the word keeps its room unseen.
  const outcome =
    session.status === null
      ? null
      : taskOutcome(
          session.status,
          session.detail ?? null,
          endedWords(session.endedAt ?? null, Date.now()) ?? "",
          session.endedAt,
        );
  const stands =
    outcome !== null ? (
      <TaskOutcomeLine outcome={outcome} />
    ) : (
      <span
        className={cn(
          "me-1.5 flex shrink-0 items-center gap-3.5",
          standing === null && "invisible",
        )}
        data-zerops-surface="mate-task-status"
      >
        {standing?.stop == null ? null : (
          <Stops
            at={standing.stop - 1}
            pulse={standing.pulse}
            said={`${WORK_PHASE_WORDS[standing.stop]}, ${standing.word}`}
            stops={
              standing.goesLive === false && standing.stop !== 4
                ? STOP_WORDS.slice(0, 3)
                : STOP_WORDS
            }
            tone={STOPS_TONE[standing.tone]}
          />
        )}
        <span
          className={cn(
            "text-prose whitespace-nowrap",
            standing?.tone === "failed" ? "text-status-failed-text" : "text-foreground",
          )}
          data-zerops-surface="mate-task-status-words"
        >
          {standing?.word ?? " "}
        </span>
      </span>
    );
  const menu = (
    <span className="flex">
      <Menu>
        <MenuTrigger
          render={<Button aria-label="The task's menu" size="icon-sm" variant="ghost" />}
        >
          <EllipsisIcon aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="end">
          {onDone === undefined || press?.kind === "done" ? null : (
            <MenuItem onClick={onDone}>{TAKEN_TASK_PRESSES.done}</MenuItem>
          )}
          {onRelease === undefined ? null : (
            <MenuItem aria-label={TAKEN_TASK_PRESSES.releaseName} onClick={onRelease}>
              {TAKEN_TASK_PRESSES.release}
            </MenuItem>
          )}
          {onStop === undefined ? null : <MenuItem onClick={() => setAsking(true)}>Stop…</MenuItem>}
          {onDone === undefined && onRelease === undefined && onStop === undefined ? null : (
            <MenuSeparator />
          )}
          {board === null ? null : (
            <MenuItem
              render={
                <Link
                  params={{ groupId: board.groupId }}
                  search={{ work: taskWorkKey(board.taskId) }}
                  to="/group/$groupId/board"
                />
              }
            >
              Open on the Board
            </MenuItem>
          )}
          {origin?.onOpen === undefined ? null : (
            <MenuItem onClick={origin.onOpen}>Open the chat</MenuItem>
          )}
          {link === null ? null : (
            <MenuItem render={<a href={link.url} rel="noreferrer" target="_blank" />}>
              {link.words}
            </MenuItem>
          )}
          {pullRequest === null ? null : (
            <MenuItem render={<a href={pullRequest.url} rel="noreferrer" target="_blank" />}>
              {`${pullRequestName(pullRequest)} on GitHub`}
            </MenuItem>
          )}
        </MenuPopup>
      </Menu>
    </span>
  );
  if (parts !== undefined)
    return parts({ press: stopAsk ?? chapterPress, menu: stopAsk === null ? menu : null });
  // Its Mark done stands on the task's own card too, right after the word it answers: no box
  // under the answer carries it.
  return (
    <span className="ms-auto flex shrink-0 items-center gap-1.5 text-prose">
      {stands}
      {chapterPress}
      {menu}
    </span>
  );
}

/**
 * A task taken into this Mate that waits its turn: its folded Up next row (`UpNextRow`) on the
 * column's edges, its title opening the task's sheet beside the conversation: the brief, and Put
 * back. Where it was put from is its chapter's to say once its turn starts.
 */
export function TaskUpNext({
  task,
  threadRef,
}: {
  readonly task: UpNextTask;
  /** The conversation the sheet opens beside; `null` where none stands. */
  readonly threadRef: ScopedThreadRef | null;
}) {
  return (
    <div className={TEXT_EDGE_OUT} data-waiting-task={task.id}>
      <UpNextRow
        onOpen={
          threadRef === null
            ? undefined
            : () =>
                useRightPanelStore
                  .getState()
                  .openTask(threadRef, { groupId: task.groupId, taskId: task.id })
        }
        title={task.title}
      />
    </div>
  );
}

/**
 * A chapter's heading, as every other line of the conversation stands: its mark in the faces'
 * column (where it came from), its title on the names' edge, and what is said of it right after
 * the title (where it stands), never stranded at the column's far end.
 */
export function ChapterHeading({
  mark,
  title,
  brief,
  children,
}: {
  readonly mark: ReactNode;
  readonly title: string;
  /** What was asked beyond the title, folded under the heading: its fold, right after the title. */
  readonly brief?: ChapterBrief | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <div className={cn(TEXT_EDGE, "group/task flex min-h-7 min-w-0 items-center gap-2")}>
      <LineMark>{mark}</LineMark>
      <Text className="min-w-0 truncate" render={<h3 />} variant="headline">
        {title}
      </Text>
      {brief === undefined ? null : <BriefFold brief={brief} />}
      {children}
    </div>
  );
}

/** A chapter's brief as its heading folds it: whether it is open, and the press that turns it. */
export interface ChapterBrief {
  readonly open: boolean;
  readonly onToggle: () => void;
}

/** A chapter's brief, shut at first; `undefined` where there is nothing to fold. */
export function useChapterBrief(foldable: boolean): ChapterBrief | undefined {
  const [open, setOpen] = useState(false);
  return foldable ? { open, onToggle: () => setOpen((value) => !value) } : undefined;
}

/**
 * A conversation's task over the top of its column: the task of the chapter the top of the view
 * stands in, while that chapter's heading is out of view (`taskBarCard`, as the timeline says it)
 * and the task is live (any not Done) — pinned under the app bar as a capsule (`MateTaskBarView`).
 * Over a turn of no task there is none. It overlays the timeline and moves nothing in it; it fades
 * and rises in, and is gone again once its heading is in view. A refusal of
 * a task's stop is said here, once: the bar's watch stands for every task of the conversation,
 * its heading mounted or not.
 */
export function MateTaskBar({
  tasks,
  environmentId,
  conversationId,
}: {
  /** Every task the conversation carried, oldest first (`conversationTasks`). */
  readonly tasks: ReadonlyArray<ConversationTask>;
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
}) {
  const named = useTaskBarCard(taskBarScope(environmentId, conversationId));
  // The crew's run waits on the reader (its card's one `waits`) and reports to this conversation:
  // the task it was started for wears the attention's ink with it.
  const crew = useCrewRunNow({ environmentId, threadRef: null, opensTab: false });
  const from = useCrew(environmentId).snapshot?.run?.from;
  const crewWaits = crew.card?.waits != null && from?.conversationId === conversationId;
  return tasks.map((task) => {
    const key = taskCardKey({ environmentId, conversationId, ...task });
    return (
      <TaskBarWatch
        acts={{ environmentId, conversationId, task }}
        crewAsks={crewWaits && (from?.task === undefined || from.task === task.taskId)}
        key={key}
        named={key === named}
      />
    );
  });
}

/** One task's watch: its session read (and its stop's refusal said), and its bar while named. */
function TaskBarWatch({
  acts: { task, environmentId, conversationId },
  crewAsks,
  named,
}: {
  readonly acts: {
    readonly task: ConversationTask;
    readonly environmentId: EnvironmentId;
    readonly conversationId: string;
  };
  readonly crewAsks: boolean;
  readonly named: boolean;
}) {
  const { session } = useTaskActs(task, environmentId, conversationId, true);
  const { standing, worked } = useChapterStanding(session, environmentId);
  const { status } = session;
  // Its work's moment keeps the capsule through Merged, the release and Live; a task with no work
  // under way leaves once its lane ends.
  if (!named || status === null || (!worked && isEndedLane(laneOf(status)))) return null;
  return (
    <MateTaskBarView crewAsks={crewAsks} session={session} standing={standing} task={task.source} />
  );
}

/**
 * The capsule under the app bar: the chapter's stop as its glyph and its title,
 * standing where its head stands (`chapterStanding`), in the attention's ink there or while its
 * crew asks the reader.
 */
export function MateTaskBarView({
  task,
  session = NOT_KNOWN,
  standing = taskRecordStanding(session),
  crewAsks = false,
}: {
  readonly task: MateTaskSource;
  readonly session?: TaskSession;
  /** Where it stands (`useChapterStanding`); by default its record's, as no change of it is read. */
  readonly standing?: ChapterStanding | null | undefined;
  /** The crew building it waits on the reader. */
  readonly crewAsks?: boolean;
}) {
  // Its line where it stands at a stop; work that ended any other way has none.
  const line = standing?.stop == null ? null : { ...standing, stop: standing.stop };
  const attention = crewAsks || standing?.tone === "attention";
  return (
    // `data-task-bar`: the list beside it fades below it while it stands (`conversation-scroll-fade`).
    <div
      className="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center px-3 sm:px-5"
      data-task-bar=""
    >
      <div
        className="pointer-events-auto inline-flex h-8 max-w-full min-w-0 items-center gap-2.5 rounded-full bg-card ps-3 pe-3.5 shadow-composer inset-ring-1 inset-ring-foreground/12 motion-safe:animate-task-bar-in"
        data-zerops-surface="mate-task-bar"
      >
        {line === null ? null : (
          <StopGlyph
            label={WORK_PHASE_WORDS[line.stop]}
            stop={line.stop}
            tone={line.tone === "failed" ? "failed" : attention ? "attention" : "own"}
          />
        )}
        <Text className="min-w-0" render={<h3 />} truncate variant="heading">
          {task.title}
        </Text>
      </div>
    </div>
  );
}

/**
 * A task at the start of its turn, as the chapter it opens: its heading and its brief folded under
 * it — its own task's, by its id: live while its Mate is on it, settled after.
 */
export function TaskChapter({
  task,
  taskId,
  text,
  images,
  environmentId,
  conversationId,
}: {
  readonly task: MateTaskSource;
  /** HQ's id of the task, as its brief says; `null`: the one the conversation's id names. */
  readonly taskId: string | null;
  /** What its asker wrote; the brief shows what it says beyond the title (`taskAskBeyondTitle`). */
  readonly text: string;
  /** The pictures its brief's message carries (`TaskBrief`'s `attached`). */
  readonly images: ReadonlyArray<ChatImageAttachment>;
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
}) {
  const head = useTaskHead({ task, taskId, environmentId, conversationId });
  const chapter = (
    <TaskChapterView
      acts={head.acts}
      attached={{ environmentId, images }}
      origin={head.origin}
      session={head.session}
      standing={head.standing}
      task={task}
      text={text}
    />
  );
  return taskId === null ? (
    chapter
  ) : (
    <SightedCard cardId={taskCardId(taskId)}>{chapter}</SightedCard>
  );
}

/** A task's head where it is read: the task, its id, and where its conversation stands. */
export interface TaskHeadOf {
  readonly task: MateTaskSource;
  /** HQ's id of the task, as its brief says; `null`: the one the conversation's id names. */
  readonly taskId: string | null;
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
}

/** What a task's head says and offers: its session, where it stands, its presses, where it came from. */
function useTaskHead({ task, taskId, environmentId, conversationId }: TaskHeadOf) {
  const { session, acts } = useTaskActs({ source: task, taskId }, environmentId, conversationId);
  const { standing } = useChapterStanding(session, environmentId);
  const origin = usePutOrigin(task);
  return { session, standing, acts, origin };
}

/**
 * Where a task's chapter stands (`chapterStanding`): the moment of the change HQ links to it, as
 * that change's work card reads it (`useChangeMoment`), else what its record says.
 */
function useChapterStanding(
  session: TaskSession,
  environmentId: EnvironmentId,
): { readonly standing: ChapterStanding | null; readonly worked: boolean } {
  const { process, reader, goesLive } = useChangeMoment(environmentId, session.change);
  return useMemo(() => {
    const standing = chapterStanding(process, taskRecordStanding(session), reader);
    return {
      standing: standing === null ? null : { ...standing, goesLive },
      worked: process !== null,
    };
  }, [goesLive, process, reader, session]);
}

/**
 * The presses of the card of the board ask that proposed a task in this conversation, once the
 * task was taken here (`BoardAskCardView`'s `press` and `menu`): the card is the task's one element
 * here; its line says where the task stands, and `children` lays out its press and ···
 * (`TaskHeadingEnd`'s `parts`).
 */
export function TaskAskHead({
  children,
  ...props
}: TaskHeadOf & {
  readonly children: (parts: { readonly press: ReactNode; readonly menu: ReactNode }) => ReactNode;
}) {
  const head = useTaskHead(props);
  return (
    <TaskHeadingEnd
      acts={head.acts}
      origin={head.origin}
      parts={children}
      session={head.session}
      standing={head.standing}
      task={props.task}
    />
  );
}

/**
 * Where a task a person put on the Board came from, in the reader's words: who put it, and for one
 * put from a chat whose chat it was, with the way back to that chat where the reader's list holds
 * its Mate; a New task put on the Board itself has none. `undefined` for every other source, which
 * names itself.
 */
function usePutOrigin(task: MateTaskSource): TaskCardOrigin | undefined {
  const session = useZeropsSessionOptional();
  const personName = useHqPersonNames(session?.activeOrganization?.id);
  const named = usePersonNames(session?.activeOrganization?.id);
  const { listing } = useZeropsCandidates();
  const openConversation = useOpenTaskConversation();
  if (task.kind !== "conversation" && task.kind !== "board") return undefined;
  const mate =
    task.kind === "board"
      ? undefined
      : heldCandidates(listing).rows.find((row) => row.project.id === task.mateProjectId)?.project;
  const origin = putOrigin(task, {
    viewerId: session?.user?.id,
    personName,
    mateName: () => (mate === undefined ? undefined : projectNameInApp(mate)),
  });
  const { conversation } = origin;
  return {
    words: origin.full,
    putBy: named(task.putBy) ?? origin.putBy ?? undefined,
    here: task.putBy === session?.user?.id,
    ...(conversation === null ? {} : { onOpen: () => openConversation(conversation) }),
  };
}

/**
 * The chapter's opening, a task taken into this conversation that was not proposed here: its card
 * in the look of every card of the conversation (`ConversationCard`) — the Board's mark, its title
 * with its brief's fold, where it came from on one quiet line, and at its end where it stands, its
 * press and ··· (`TaskHeadingEnd`); the brief folded under its title — what its asker wrote beyond
 * the title, how long it worked and what it cost.
 */
export function TaskChapterView({
  task,
  origin,
  attached,
  text = "",
  session = NOT_KNOWN,
  standing,
  acts = NO_ACTS,
}: {
  readonly task: MateTaskSource;
  /** Where it stands (`TaskHeadingEnd`'s `standing`). */
  readonly standing?: ChapterStanding | null | undefined;
  /** Its presses, at its card's end (`TaskHeadingEnd`). */
  readonly acts?: TaskActs;
  /** Where it came from in the reader's words, a Put on board's (`usePutOrigin`); else its source's. */
  readonly origin?: TaskCardOrigin | undefined;
  readonly text?: string;
  /** The pictures its brief's message carries in its Mate's conversation (`TaskBrief`). */
  readonly attached?: TaskBriefAttached | undefined;
  /** Where it stands now (`taskSession`); not known: its word keeps its room, unseen. */
  readonly session?: TaskSession;
}) {
  const said = taskAskBeyondTitle(task.title, text);
  const facts = [
    session.workedMs === null ? null : `Worked ${workedWords(session.workedMs)}`,
    session.spentUsd === null ? null : spentWords(session.spentUsd),
  ].filter((fact): fact is string => fact !== null);
  const brief = useChapterBrief(said !== "" || facts.length > 0);
  // Put by the reader, where it came from goes without saying; put by someone else, who put it
  // stands among the heading's facts, where it came from its tooltip; any other source says itself
  // on the quiet line under the title.
  const words = origin?.here === true ? null : (origin?.words ?? mateTaskCardSource(task));
  const putter =
    words === null || origin?.putBy === undefined ? null : { name: origin.putBy, words };
  return (
    <article className="grid min-w-0" data-zerops-surface="mate-task-chapter">
      <ConversationCard
        end={
          <>
            {putter === null ? null : (
              <Tooltip>
                <TooltipTrigger
                  aria-label={putter.words}
                  render={<span className="me-2 flex" role="img" />}
                >
                  <PersonAvatar name={putter.name} size={20} />
                </TooltipTrigger>
                <TooltipPopup>{putter.words}</TooltipPopup>
              </Tooltip>
            )}
            <TaskHeadingEnd
              acts={acts}
              origin={origin}
              session={session}
              standing={standing}
              task={task}
            />
          </>
        }
        heading
        lines={
          words === null || putter !== null ? null : (
            <Text className="col-start-2 truncate" render={<p />} variant="remark">
              {words}
            </Text>
          )
        }
        mark={<TaskMark />}
        title={task.title}
        more={brief === undefined ? undefined : <BriefFold brief={brief} />}
        folded={brief === undefined ? undefined : !brief.open}
        told={false}
      >
        {brief === undefined ? null : (
          <>
            {said === "" ? null : <TaskBrief attached={attached} text={said} />}
            {facts.length === 0 ? null : (
              <Text render={<p />} variant="meta" data-zerops-surface="mate-task-facts">
                {facts.join(" · ")}
              </Text>
            )}
          </>
        )}
      </ConversationCard>
    </article>
  );
}

/** The press that folds a heading's brief open and shut, at its card's end beside its presses. */
function BriefFold({ brief }: { readonly brief: ChapterBrief }) {
  return (
    <InlineButton
      aria-expanded={brief.open}
      aria-label="Brief"
      onClick={brief.onToggle}
      tone="muted"
    >
      <ChevronDownIcon aria-hidden="true" className={brief.open ? "rotate-180" : undefined} />
    </InlineButton>
  );
}

/**
 * A chapter's caption, under its heading: where the task came from, and the brief its heading
 * folds (`ChapterHeading`'s `brief`) once that is open. Nothing to say of where it came from and
 * nothing open: no line at all.
 */
export function ChapterCaption({
  words,
  open,
  children,
}: {
  /** Where it came from; `null` where the reader put it from this very conversation. */
  readonly words: string | null;
  /** The heading's fold is open: the brief stands under the caption. */
  readonly open: boolean;
  /** The brief; `null` where the heading says all of it. */
  readonly children: ReactNode;
}) {
  return (
    <>
      {/* Under its heading's title, on that title's edge: the heading's mark is the chapter's.
          The indent stands inside the row, where the text edge's own padding cannot override it. */}
      {words === null ? null : (
        <Text className={cn(TEXT_EDGE, "flex min-w-0")} render={<div />} variant="voice">
          <span className="min-w-0 truncate ps-7">{words}</span>
        </Text>
      )}
      {children === null ? null : (
        // The brief eases open and shut under the caption in the kit's height transition.
        <Collapsible open={open}>
          <CollapsiblePanel>
            <div className={cn(TEXT_EDGE, "min-w-0 pt-3 pb-1")}>
              <div className="grid min-w-0 gap-2 ps-7">{children}</div>
            </div>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </>
  );
}

/**
 * An automated Mate's question to a person, its agent's last `QUESTION:` line (`taskQuestionOf`),
 * as the one card of an ask: "Raya asks", the question, and while the task still waits on it,
 * Answer on the Board. Once the task no longer waits, the question is the Mate's words again
 * (`said`): the answer follows it, said by whoever gave it where they gave it
 * (`MateTaskMessageRow`), or a line says its task ended unanswered. The card is the latest turn's;
 * an earlier turn's question is words in its answer (`AssistantWords`).
 */
export function TaskQuestionCard({
  mateName,
  question,
  said,
  task,
  taskId,
  environmentId,
  conversationId,
}: {
  readonly mateName: string;
  readonly question: string;
  /** The question as the Mate's words, drawn once its task no longer waits on it. */
  readonly said: ReactNode;
  readonly task: MateTaskSource;
  readonly taskId: string | null;
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
}) {
  const watching = use(ConversationWatchContext);
  const { session, appId } = useTaskSession(task, environmentId, conversationId, taskId);
  const { status } = session;
  return (
    <TaskQuestionView
      board={
        watching || appId === null || session.taskId === null
          ? null
          : { groupId: appId, taskId: session.taskId }
      }
      mateName={mateName}
      question={question}
      said={said}
      status={
        status === null || status === "waiting"
          ? "waiting"
          : status === "failed" || status === "stopped"
            ? "ended"
            : "answered"
      }
    />
  );
}

export function TaskQuestionView({
  mateName,
  question,
  said,
  status,
  board = null,
}: {
  readonly mateName: string;
  readonly question: string;
  /** The question as the Mate's words, drawn once its task no longer waits on it. */
  readonly said: ReactNode;
  /** `waiting` while its task waits on the answer (or that is read); then answered, or ended. */
  readonly status: "waiting" | "answered" | "ended";
  /** Where its task's panel opens on the Board, to answer there; `null` while not known. */
  readonly board?: TaskOnBoard | null;
}) {
  if (status !== "waiting")
    return (
      <div className={cn(TEXT_EDGE, "grid min-w-0 gap-1.5")}>
        {said}
        {status === "ended" ? (
          <Text render={<p />} variant="voice">
            Its task ended unanswered
          </Text>
        ) : null}
      </div>
    );
  const state: AskState = { kind: "waiting" };
  return (
    <AskCard
      askId={`task-question:${askKeyOf(question)}`}
      footer={
        <AskFooter
          also={
            board === null ? (
              // Its room is held while where its task stands is read.
              <span aria-hidden="true" className="invisible" inert>
                <Button render={<span />} size="sm" variant="primary">
                  Answer on the Board
                </Button>
              </span>
            ) : (
              <Button
                render={
                  <Link
                    params={{ groupId: board.groupId }}
                    search={{ work: taskWorkKey(board.taskId) }}
                    to="/group/$groupId/board"
                  />
                }
                size="sm"
                variant="primary"
              >
                Answer on the Board
              </Button>
            )
          }
          state={state}
        />
      }
      kind="question"
      label={`${mateName} asks`}
      state={state.kind}
      title={question}
      where={null}
    />
  );
}

/**
 * Something said about a task after its Mate took it, told to it in the task's conversation: who
 * said it — "You" for the reader — and where, that place a link (`taskMessageOrigin`); never drawn
 * as the viewer's own message.
 */
export function MateTaskMessageRow({
  message,
  source,
  taskId,
  environmentId,
}: {
  readonly message: MateTaskMessage;
  /** The task it is of, as its brief brought it; `null` where the conversation does not hold it. */
  readonly source: MateTaskSource | null;
  readonly taskId: string | null;
  readonly environmentId: EnvironmentId;
}) {
  const session = useZeropsSessionOptional();
  const called = useViewerCalled();
  const fullName = session?.user == null ? null : zeropsAccountDisplay(session.user).fullName;
  const viewer = [called, fullName].filter((name): name is string => name != null);
  const appId = useMateAppId(environmentId);
  return (
    <MateTaskMessageRowView
      board={appId === null || taskId === null ? null : { groupId: appId, taskId }}
      message={message}
      origin={taskMessageOrigin(message, source, viewer)}
    />
  );
}

export function MateTaskMessageRowView({
  message,
  origin,
  board = null,
}: {
  readonly message: MateTaskMessage;
  readonly origin: TaskMessageOrigin;
  /** Where the task's panel opens on the Board, for an answer given there; `null`: not known. */
  readonly board?: TaskOnBoard | null;
}) {
  const { lead, place } = taskMessageWords(origin);
  const { to } = origin;
  const where =
    to.kind === "url" ? (
      <InlineButton render={<a href={to.url} rel="noreferrer" target="_blank" />}>
        {place}
        <ArrowUpRightIcon aria-hidden="true" className="ms-0.5" />
      </InlineButton>
    ) : to.kind === "board" && board !== null ? (
      <InlineButton
        render={
          <Link
            params={{ groupId: board.groupId }}
            search={{ work: taskWorkKey(board.taskId) }}
            to="/group/$groupId/board"
          />
        }
      >
        {place}
      </InlineButton>
    ) : (
      place
    );
  const words = (
    <p className="max-h-60 min-w-0 overflow-y-auto break-words whitespace-pre-wrap">
      {message.text}
    </p>
  );
  // What the reader said stands on their side, wherever they said it: their bubble, and over it
  // where they said it.
  if (origin.by.kind === "you") {
    return (
      <div
        className="flex min-w-0 flex-col items-end gap-1"
        data-zerops-surface="mate-task-message"
      >
        <div className="flex max-w-4/5 min-w-0">
          <MessageBubble>{words}</MessageBubble>
        </div>
        <Text render={<p />} variant="note">
          {lead} {where}
        </Text>
      </div>
    );
  }
  // Anyone else is a voice as any: the place's mark and who on one line, with where, their words
  // under it on the same edge.
  return (
    <SpeakerTurn
      face={<PlaceMark where={origin.where} />}
      meta={
        <>
          {origin.act} {where}
        </>
      }
      name={origin.by.kind === "named" ? origin.by.name : "Someone"}
      other={{}}
      surface="mate-task-message"
    >
      <div className="min-w-0 text-prose text-foreground">{words}</div>
    </SpeakerTurn>
  );
}

/** Where a follow-up was said, as the mark its task's source wears. */
function PlaceMark({ where }: { readonly where: TaskMessageOrigin["where"] }) {
  const className = "size-4 shrink-0";
  switch (where) {
    case "issue":
    case "change":
      return <GitHubIcon aria-hidden="true" className={className} />;
    case "slack-thread":
      return <HashIcon aria-hidden="true" className={className} />;
    case "discord-thread":
      return <MessagesSquareIcon aria-hidden="true" className={className} />;
    case "board":
    case "task":
      return <SquareKanbanIcon aria-hidden="true" className={className} />;
  }
}
