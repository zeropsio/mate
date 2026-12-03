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
import { Link } from "@tanstack/react-router";
import { type ReactNode, use, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import {
  pullRequestName,
  taskAskBeyondTitle,
  type ConversationTask,
} from "~/zerops/automatedMate.logic";
import { spentWords, type TaskSession } from "~/zerops/taskSession.logic";
import { isLiveStatus, type TaskTone, workedWords } from "~/zerops/taskStatus";
import { useMateAppId, useTaskSession } from "~/zerops/useTaskSession";
import { useOpenTaskConversation } from "~/zerops/useBoardTasks";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useHqPersonNames, useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { projectNameInApp, zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { taskHeading, putOrigin, TAKEN_TASK_PRESSES } from "./projectAutomation/taskBoard.logic";
import { taskBarScope, taskCardKey, useTaskBarCard } from "./taskCardSight";
import { type TaskChapterPress, taskChapterPress } from "./taskChapter.logic";
import {
  taskMessageOrigin,
  taskMessageWords,
  type TaskMessageOrigin,
} from "./mateTaskMessage.logic";

import { cn } from "~/lib/utils";

import { TEXT_EDGE } from "../chat/runTray";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import { MessageBubble } from "../ui/message-bubble";

import { GitHubIcon } from "../Icons";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button, InlineButton } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Separator } from "../ui/separator";
import { AskCard, AskFooter, ConversationCard } from "../ask/AskCard";
import { type AskState, askKeyOf } from "../ask/ask.logic";
import { Text } from "~/components/ui/text";
import { LineMark } from "../chat/LineMark";
import { TaskBrief, type TaskBriefAttached } from "./TaskBrief";
import { ANSWERED_WORDS } from "./board/taskLife.logic";
import type { ChatImageAttachment } from "~/types";

/** "acme/tea-shop#12 · opened by nova-dev": where the task came from, and whose it is. */
function mateTaskCardSource(task: MateTaskSource): string {
  const where = mateTaskSourceLabel(task);
  const author = mateTaskSourceAuthor(task);
  return author === null ? where : `${where} · opened by ${author}`;
}

/** A status's dot: finished and quiet are both neutral, the words beside it tell them apart. */
const TASK_DOT: Readonly<Record<TaskTone, BadgeTone>> = {
  working: "success",
  needs: "warning",
  review: "info",
  finished: "neutral",
  failed: "danger",
  quiet: "neutral",
};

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

/** Where a task stands on its application's Board: its panel opens there (`?task=`). */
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
  /** The reader put it from this very conversation: its chapter says nothing of where it came from. */
  readonly here?: boolean;
  /** Opens the chat it was put from. */
  readonly onOpen?: () => void;
}

/**
 * The end of a task's head: where it stands, in the word of the lane its Board stands it in and
 * that lane's tone (`taskHeading`); its one next press (`taskChapterPress`); and ··· with the rest —
 * Mark done and Put back for a task a person took, Stop (asked first, in place), Open on the
 * Board, the chat it was put from, where it came from, its pull request. One for the task's card
 * and the bar pinning it, so both say the same words. Until where it stands is read, the word
 * keeps its room unseen.
 */
export function TaskHeadingEnd({
  task,
  session,
  acts,
  origin,
  onOpenChange,
  quiet = false,
  parts,
}: {
  readonly task: MateTaskSource;
  readonly session: TaskSession;
  readonly acts: TaskActs;
  readonly origin?: TaskCardOrigin | undefined;
  readonly onOpenChange?: (() => void) | undefined;
  /**
   * The task's own card (its chapter's, or the proposal's that heads it): its Review is the
   * chapter's body there (the box of its change, which waits on the reader); the bar pinning the
   * card offers it, with the body out of sight.
   */
  readonly quiet?: boolean;
  /**
   * Lays its presses out where a card wants them, in place of the end: its one press (or, while
   * Stop is asked, the question with Keep and Stop) and ··· apart. Where the task stands is then
   * the card's own to draw.
   */
  readonly parts?:
    | ((parts: { readonly press: ReactNode; readonly menu: ReactNode }) => ReactNode)
    | undefined;
}) {
  const { status } = session;
  // Answered without a change, a taken task waits for its taker's Mark done: it says so.
  const state =
    status === null && session.failure === undefined
      ? null
      : session.answered === true && session.failure === undefined
        ? { words: ANSWERED_WORDS, tone: "needs" as const }
        : taskHeading(
            status ?? "failed",
            session.briefQueued === true,
            session.linkedStanding,
            session.failure,
          );
  const [asking, setAsking] = useState(false);
  const { board, onStop, onDone, onRelease } = acts;
  const press = taskChapterPress(session, onOpenChange !== undefined, onDone !== undefined);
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
    quiet && press?.kind !== "done" ? null : (
      <ChapterPress onDone={onDone} onOpenChange={onOpenChange} press={press} />
    );
  if (stopAsk !== null && parts === undefined) return stopAsk;
  // Where the task stands, in its state's colour: what tells one chapter from the next.
  const standing = (
    <span
      className={cn("flex shrink-0", state === null && "invisible")}
      data-zerops-surface="mate-task-status"
    >
      {/* Its blue is a change to look at, not work under way: it does not breathe. */}
      <Badge dot pulse={false} tone={state === null ? "neutral" : TASK_DOT[state.tone]}>
        <span data-zerops-surface="mate-task-status-words">
          {state === null ? " " : state.words}
        </span>
      </Badge>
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
                  search={{ task: board.taskId }}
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
          {pullRequest === null || press?.kind === "pull-request" ? null : (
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
      {standing}
      {chapterPress}
      {menu}
    </span>
  );
}

/**
 * A task taken for this Mate whose brief waits behind the turn under way, on a quiet line on the
 * text edge: "Up next:" and its title, which opens it on its application's Board where the task's
 * id and the Mate's application are known. Where it was put from is its chapter's to say once its
 * turn starts.
 */
export function TaskUpNext({
  task,
  taskId,
  environmentId,
}: {
  readonly task: MateTaskSource;
  /** HQ's id of the task, as its brief says; `null` where it carries none. */
  readonly taskId: string | null;
  readonly environmentId: EnvironmentId;
}) {
  const appId = useMateAppId(environmentId);
  return (
    <Text
      className={cn(TEXT_EDGE, "flex min-w-0")}
      data-waiting-task=""
      render={<p />}
      variant="voice"
    >
      <span className="shrink-0 whitespace-pre">{"Up next: "}</span>
      {appId === null || taskId === null ? (
        <span className="min-w-0 truncate font-medium text-foreground">{task.title}</span>
      ) : (
        <InlineButton
          className="min-w-0"
          render={
            <Link
              params={{ groupId: appId }}
              search={{ task: taskId }}
              to="/group/$groupId/board"
            />
          }
          tone="plain"
        >
          <span className="min-w-0 truncate">{task.title}</span>
        </InlineButton>
      )}
    </Text>
  );
}

/** The heading's one press, its next act (`taskChapterPress`); nothing while there is none. */
function ChapterPress({
  press,
  onOpenChange,
  onDone,
}: {
  readonly press: TaskChapterPress;
  readonly onOpenChange?: (() => void) | undefined;
  readonly onDone: (() => void) | undefined;
}) {
  if (press === null) return null;
  if (press.kind === "done")
    return (
      <Button onClick={onDone} size="xs" variant="secondary">
        {TAKEN_TASK_PRESSES.done}
      </Button>
    );
  if (press.kind === "change")
    return (
      <Button onClick={onOpenChange} size="sm" variant="primary">
        Review
      </Button>
    );
  return (
    <Button
      render={<a href={press.url} rel="noreferrer" target="_blank" />}
      size="sm"
      variant="primary"
    >
      Review on GitHub
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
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
 * The heading as the bar pins it: where the task came from as a mark, its title on one line (cut
 * only at its end), where it stands and its next press (`TaskHeadingEnd`).
 */
function TaskBarRow(props: Parameters<typeof TaskHeadingEnd>[0]) {
  return (
    <div className={cn(TEXT_EDGE, "flex min-h-8 min-w-0 items-center gap-2.5")}>
      <TaskMark />
      <Text className="min-w-0 flex-1" render={<h3 />} truncate variant="headline">
        {props.task.title}
      </Text>
      <TaskHeadingEnd {...props} />
    </div>
  );
}

/**
 * A conversation's task over the top of its column, while no task's heading is in view: the
 * heading of the chapter being read, the task whose heading stands nearest above what is read
 * (`taskBarCard`, as the timeline says it), while that task is live (any not Done) — the chapter's
 * own heading pinned (`TaskHeadingEnd`). It overlays the timeline on the page's ground and moves
 * nothing in it; it fades and rises in, and is gone again once a heading is in view. A refusal of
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
  return tasks.map((task) => {
    const key = taskCardKey({ environmentId, conversationId, ...task });
    return (
      <TaskBarWatch
        acts={{ environmentId, conversationId, task }}
        key={key}
        named={key === named}
      />
    );
  });
}

/** One task's watch: its session read (and its stop's refusal said), and its bar while named. */
function TaskBarWatch({
  acts: { task, environmentId, conversationId },
  named,
}: {
  readonly acts: {
    readonly task: ConversationTask;
    readonly environmentId: EnvironmentId;
    readonly conversationId: string;
  };
  readonly named: boolean;
}) {
  const { session, acts } = useTaskActs(task, environmentId, conversationId, true);
  const { status } = session;
  if (!named || status === null || (!isLiveStatus(status) && status !== "review")) return null;
  return <MateTaskBarView acts={acts} session={session} task={task.source} />;
}

/**
 * The bar itself: the chapter's heading pinned over the top of the conversation's column, on the
 * page's ground with the heading's rule under it, on the timeline's text edge.
 */
export function MateTaskBarView({
  task,
  session = NOT_KNOWN,
  acts = NO_ACTS,
}: {
  readonly task: MateTaskSource;
  readonly session?: TaskSession;
  readonly acts?: TaskActs;
}) {
  return (
    // The timeline's own gutters, so the heading stands where the chapter's does.
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 px-3 sm:px-5">
      <div
        className="pointer-events-auto mx-auto w-full max-w-3xl bg-background pt-1.5 motion-safe:animate-task-bar-in"
        data-zerops-surface="mate-task-bar"
      >
        <div className="pb-1.5">
          <TaskBarRow acts={acts} session={session} task={task} />
        </div>
        <Separator />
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
  onOpenChange,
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
  readonly onOpenChange?: (change: {
    readonly appId: string;
    readonly repo: string;
    readonly number: number;
  }) => void;
}) {
  const head = useTaskHead({ task, taskId, environmentId, conversationId, onOpenChange });
  return (
    <TaskChapterView
      acts={head.acts}
      attached={{ environmentId, images }}
      origin={head.origin}
      session={head.session}
      task={task}
      text={text}
      {...(head.onOpenChange === undefined ? {} : { onOpenChange: head.onOpenChange })}
    />
  );
}

/** A task's head where it is read: the task, its id, and where its conversation stands. */
export interface TaskHeadOf {
  readonly task: MateTaskSource;
  /** HQ's id of the task, as its brief says; `null`: the one the conversation's id names. */
  readonly taskId: string | null;
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
  readonly onOpenChange?:
    | ((change: { readonly appId: string; readonly repo: string; readonly number: number }) => void)
    | undefined;
}

/** What a task's head says and offers: its session, its presses, where it came from. */
function useTaskHead({ task, taskId, environmentId, conversationId, onOpenChange }: TaskHeadOf) {
  const { session, appId, acts } = useTaskActs(
    { source: task, taskId },
    environmentId,
    conversationId,
  );
  const origin = usePutOrigin(task, conversationId);
  const change = session.change;
  return {
    session,
    acts,
    origin,
    onOpenChange:
      onOpenChange === undefined || appId === null || change === null
        ? undefined
        : () => onOpenChange({ appId, ...change }),
  };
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
      onOpenChange={head.onOpenChange}
      origin={head.origin}
      parts={children}
      quiet
      session={head.session}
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
function usePutOrigin(task: MateTaskSource, conversationId: string): TaskCardOrigin | undefined {
  const session = useZeropsSessionOptional();
  const personName = useHqPersonNames(session?.activeOrganization?.id);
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
    here:
      task.kind === "conversation" &&
      task.conversationId === conversationId &&
      task.putBy === session?.user?.id,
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
  acts = NO_ACTS,
  onOpenChange,
}: {
  readonly task: MateTaskSource;
  /** Its presses, at its card's end (`TaskHeadingEnd`). */
  readonly acts?: TaskActs;
  /** Where it came from in the reader's words, a Put on board's (`usePutOrigin`); else its source's. */
  readonly origin?: TaskCardOrigin | undefined;
  readonly text?: string;
  /** The pictures its brief's message carries in its Mate's conversation (`TaskBrief`). */
  readonly attached?: TaskBriefAttached | undefined;
  /** Where it stands now (`taskSession`); not known: its word keeps its room, unseen. */
  readonly session?: TaskSession;
  readonly onOpenChange?: (() => void) | undefined;
}) {
  const said = taskAskBeyondTitle(task.title, text);
  const facts = [
    session.workedMs === null ? null : `Worked ${workedWords(session.workedMs)}`,
    session.spentUsd === null ? null : spentWords(session.spentUsd),
  ].filter((fact): fact is string => fact !== null);
  const brief = useChapterBrief(said !== "" || facts.length > 0);
  // Put by the reader from this very conversation, where it came from goes without saying.
  const words = origin?.here === true ? null : (origin?.words ?? mateTaskCardSource(task));
  return (
    <article className="grid min-w-0" data-zerops-surface="mate-task-chapter">
      <ConversationCard
        end={
          <TaskHeadingEnd
            acts={acts}
            onOpenChange={onOpenChange}
            origin={origin}
            quiet
            session={session}
            task={task}
          />
        }
        heading
        lines={
          words === null ? null : (
            <Text className="col-start-2 truncate" render={<p />} variant="remark">
              {words}
            </Text>
          )
        }
        mark={<TaskMark />}
        title={task.title}
        more={brief === undefined ? undefined : <BriefFold brief={brief} />}
        told={false}
      >
        {brief?.open === true ? (
          <>
            {said === "" ? null : <TaskBrief attached={attached} text={said} />}
            {facts.length === 0 ? null : (
              <Text render={<p />} variant="meta" data-zerops-surface="mate-task-facts">
                {facts.join(" · ")}
              </Text>
            )}
          </>
        ) : null}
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
      {open && children !== null ? (
        <div className={cn(TEXT_EDGE, "min-w-0 pt-3 pb-1")}>
          <div className="grid min-w-0 gap-2 ps-7">{children}</div>
        </div>
      ) : null}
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
      density="full"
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
                    search={{ task: board.taskId }}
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
          density="full"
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
            search={{ task: board.taskId }}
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
