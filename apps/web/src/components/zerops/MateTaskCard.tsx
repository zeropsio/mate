/**
 * A task, as its conversation shows it: one card heads it there, in the look of every card of the
 * conversation (`ConversationCard`) — the card of the board ask that proposed it here, once taken
 * here (`TaskAskHead` at its end), else its chapter's own (`TaskChapter`): the task's title, where
 * it came from on one quiet line, where it stands, its press and ··· for the rest, its brief folded
 * under it with how long it worked and what it cost (`TaskHeadingEnd`); an automated Mate's question as the Mate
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
import { Link, useNavigate } from "@tanstack/react-router";
import { Fragment, type ReactNode, use, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import {
  pullRequestName,
  taskAskBeyondTitle,
  type ConversationTask,
} from "~/zerops/automatedMate.logic";
import { spentWords, type TaskSession } from "~/zerops/taskSession.logic";
import { workedWords } from "~/zerops/taskStatus";
import { useMateAppId, useTaskSession } from "~/zerops/useTaskSession";
import { useOpenTaskConversation } from "~/zerops/useBoardTasks";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useOpenReview } from "~/zerops/review";
import { useHqPersonNames, usePersonNames, useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { zeropsAccountDisplay } from "@t3tools/client-runtime/zerops";
import { useMateRow } from "~/zerops/useMateRow";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { putOrigin, TAKEN_TASK_PRESSES } from "./projectAutomation/taskBoard.logic";
import { type TaskHeadWay, taskChapterPress, taskHeadWays } from "./taskChapter.logic";
import {
  taskMessageOrigin,
  taskMessageWords,
  type TaskMessageOrigin,
} from "./mateTaskMessage.logic";

import { cn } from "~/lib/utils";

import { TEXT_EDGE, TEXT_EDGE_OUT } from "../chat/runTray";
import { UpNextRow } from "./process/UpNextRow";
import type { UpNextTask } from "../chat/MessagesTimeline.logic";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import { Collapsible, CollapsiblePanel } from "../ui/collapsible";
import { MessageBubble } from "../ui/message-bubble";

import { GitHubIcon } from "../Icons";
import { BoardPersonMark } from "./board/TaskLine";
import { Button, InlineButton } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { AskCard, AskFooter, ConversationCard } from "../ask/AskCard";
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
  /** Their user id: their face is the one every surface draws for them (`BoardPersonMark`). */
  readonly putter?: string | undefined;
  /** The reader put it: its chapter says nothing of where it came from, nor who put it. */
  readonly here?: boolean;
  /** Opens the chat it was put from. */
  readonly onOpen?: () => void;
}

/**
 * The end of a task's head: its one next press (`taskChapterPress`) and ··· with the rest — Mark
 * done and Put back for a task a person took, Stop (asked first, in place), Open on the Board, the
 * chat it was put from, where it came from, its pull request. Where the task stands is its Draft's
 * card's to say: the head stays where the task came in, and a stop or a word there went stale.
 */
export function TaskHeadingEnd({
  task,
  session,
  acts,
  origin,
  renderParts,
}: {
  readonly task: MateTaskSource;
  readonly session: TaskSession;
  readonly acts: TaskActs;
  readonly origin?: TaskCardOrigin | undefined;
  /**
   * Lays its presses out where a card wants them, in place of the end: its one press (or, while
   * Stop is asked, the question with Keep and Stop) and ··· apart.
   */
  readonly renderParts?:
    | ((parts: { readonly press: ReactNode; readonly menu: ReactNode }) => ReactNode)
    | undefined;
}) {
  const [asking, setAsking] = useState(false);
  const { board, onStop, onDone, onRelease } = acts;
  const press = taskChapterPress(session, onDone !== undefined);
  const ways = taskWaysOf(task, session, acts, origin, press);
  const stopAsk =
    asking && onStop !== undefined ? (
      <span
        className="flex min-w-0 flex-wrap items-center gap-2"
        data-zerops-surface="mate-task-stop-ask"
      >
        <span className="min-w-0 truncate text-muted-foreground">
          Stop this task? Its Mate stops where it got to.
        </span>
        <Button onClick={() => setAsking(false)} size="md" variant="ghost">
          Keep
        </Button>
        <Button
          onClick={() => {
            setAsking(false);
            onStop();
          }}
          size="md"
          variant="destructive"
        >
          Stop
        </Button>
      </span>
    ) : null;
  const chapterPress =
    press === null ? null : (
      <Button onClick={onDone} size="md" variant="secondary">
        {TAKEN_TASK_PRESSES.done}
      </Button>
    );
  if (stopAsk !== null && renderParts === undefined) return stopAsk;
  const menu = (
    <span className="flex">
      <Menu>
        <MenuTrigger
          render={<Button aria-label="The task's menu" size="icon-sm" variant="ghost" />}
        >
          <EllipsisIcon aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="end">
          {ways.map(({ label, way }, index) => {
            // The task's own acts, then a rule, then where it is read elsewhere.
            const rule =
              index > 0 && ACTS.has(ways[index - 1]!.way.kind) && !ACTS.has(way.kind) ? (
                <MenuSeparator />
              ) : null;
            const item = (() => {
              switch (way.kind) {
                case "done":
                  return <MenuItem onClick={onDone}>{label}</MenuItem>;
                case "release":
                  return (
                    <MenuItem aria-label={TAKEN_TASK_PRESSES.releaseName} onClick={onRelease}>
                      {label}
                    </MenuItem>
                  );
                case "stop":
                  return <MenuItem onClick={() => setAsking(true)}>{label}</MenuItem>;
                case "board":
                  return board === null ? null : (
                    <MenuItem
                      render={
                        <Link
                          params={{ groupId: board.groupId }}
                          search={{ work: taskWorkKey(board.taskId) }}
                          to="/group/$groupId/board"
                        />
                      }
                    >
                      {label}
                    </MenuItem>
                  );
                case "chat":
                  return <MenuItem onClick={origin?.onOpen}>{label}</MenuItem>;
                case "link":
                  return (
                    <MenuItem render={<a href={way.url} rel="noreferrer" target="_blank" />}>
                      {label}
                    </MenuItem>
                  );
              }
            })();
            return (
              <Fragment key={label}>
                {rule}
                {item}
              </Fragment>
            );
          })}
        </MenuPopup>
      </Menu>
    </span>
  );
  if (renderParts !== undefined)
    return renderParts({ press: stopAsk ?? chapterPress, menu: stopAsk === null ? menu : null });
  return (
    <span className="ms-auto flex shrink-0 items-center gap-1.5 text-prose">
      {chapterPress}
      {menu}
    </span>
  );
}

/** The task's own acts among its ways: a rule stands between them and the rest. */
const ACTS: ReadonlySet<TaskHeadWay["kind"]> = new Set(["done", "release", "stop"]);

/** A task's ways behind ··· (`taskHeadWays`), from its session, its acts and where it came from. */
function taskWaysOf(
  task: MateTaskSource,
  session: TaskSession,
  acts: TaskActs,
  origin: TaskCardOrigin | undefined,
  press: ReturnType<typeof taskChapterPress>,
) {
  const link = mateTaskSourceLink(task);
  const { pullRequest } = session;
  return taskHeadWays({
    press,
    done: acts.onDone !== undefined,
    release: acts.onRelease !== undefined,
    stop: acts.onStop !== undefined,
    board: acts.board !== null,
    chat: origin?.onOpen !== undefined,
    links: [
      ...(link === null ? [] : [link]),
      ...(pullRequest === null
        ? []
        : [{ url: pullRequest.url, words: `${pullRequestName(pullRequest)} on GitHub` }]),
    ],
  });
}

/** A taken task's head, as a crew's card in its chapter carries it (`TaskHeadWays`). */
export interface TaskWaysRead {
  /** Mark done is the head's one press: done by hand, its Mate replied without a change. */
  readonly done: boolean;
  /** Its ways behind ···, but Stop, which asks first on the task's own head and sheet. */
  readonly ways: ReadonlyArray<{ readonly label: string; readonly way: TaskHeadWay }>;
  readonly onWay: (way: TaskHeadWay) => void;
}

/**
 * A taken task's press and ways, for a crew's card in its chapter that is the task's one card
 * there (`crewCardTasks`): its chapter's heading draws nothing, so the card carries them.
 */
export function TaskHeadWays({
  children,
  ...props
}: TaskHeadOf & { readonly children: (ways: TaskWaysRead) => ReactNode }) {
  const head = useTaskHead(props);
  const navigate = useNavigate();
  const { acts, origin, session } = head;
  const press = taskChapterPress(session, acts.onDone !== undefined);
  const ways = taskWaysOf(props.task, session, acts, origin, press).filter(
    ({ way }) => way.kind !== "stop",
  );
  const onWay = (way: TaskHeadWay) => {
    switch (way.kind) {
      case "done":
        return acts.onDone?.();
      case "release":
        return acts.onRelease?.();
      case "stop":
        return;
      case "board":
        if (acts.board !== null)
          void navigate({
            to: "/group/$groupId/board",
            params: { groupId: acts.board.groupId },
            search: { work: taskWorkKey(acts.board.taskId) },
          });
        return;
      case "chat":
        return origin?.onOpen?.();
      case "link":
        window.open(way.url, "_blank", "noreferrer");
        return;
    }
  };
  return children({ done: press?.kind === "done", ways, onWay });
}

/**
 * A task taken into this Mate that waits its turn: its folded Up next row (`UpNextRow`) on the
 * column's edges, its title opening the task's sheet over the conversation: the brief, and Put
 * back. Where it was put from is its chapter's to say once its turn starts.
 */
export function TaskUpNext({
  task,
  threadRef,
}: {
  readonly task: UpNextTask;
  /** The conversation the sheet opens over; `null` where none stands. */
  readonly threadRef: ScopedThreadRef | null;
}) {
  const openReview = useOpenReview();
  return (
    <div className={TEXT_EDGE_OUT} data-waiting-task={task.id}>
      <UpNextRow
        onOpen={
          threadRef === null
            ? undefined
            : () => openReview({ kind: "task", groupId: task.groupId, taskId: task.id })
        }
        crewOn={task.crewOn}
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
 * Every task the conversation carried, watched for HQ's refusal of its stop: said once as it
 * lands, whatever is scrolled, as this watch stands for every task of the conversation, its
 * heading mounted or not. It draws nothing.
 */
export function MateTaskWatch({
  tasks,
  environmentId,
  conversationId,
}: {
  /** Every task the conversation carried, oldest first (`conversationTasks`). */
  readonly tasks: ReadonlyArray<ConversationTask>;
  readonly environmentId: EnvironmentId;
  readonly conversationId: string;
}) {
  return tasks.map((task) => (
    <TaskWatch
      acts={{ environmentId, conversationId, task }}
      key={task.taskId ?? task.source.title}
    />
  ));
}

/** One task's watch: its session read, and its stop's refusal said. */
function TaskWatch({
  acts: { task, environmentId, conversationId },
}: {
  readonly acts: {
    readonly task: ConversationTask;
    readonly environmentId: EnvironmentId;
    readonly conversationId: string;
  };
}) {
  useTaskActs(task, environmentId, conversationId, true);
  return null;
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
  const origin = usePutOrigin(task);
  return { session, acts, origin };
}

/**
 * The presses of the card of the board ask that proposed a task in this conversation, once the
 * task was taken here (`BoardAskCardView`'s `press` and `menu`): the card is the task's one element
 * here; its line says where the task stands, and `children` lays out its press and ···
 * (`TaskHeadingEnd`'s `renderParts`).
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
      renderParts={children}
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
function usePutOrigin(task: MateTaskSource): TaskCardOrigin | undefined {
  const session = useZeropsSessionOptional();
  const personName = useHqPersonNames(session?.activeOrganization?.id);
  const named = usePersonNames(session?.activeOrganization?.id);
  const { listing } = useZeropsCandidates();
  const openConversation = useOpenTaskConversation();
  const mate = useMateRow(task.kind === "conversation" ? task.mateProjectId : undefined);
  if (task.kind !== "conversation" && task.kind !== "board") return undefined;
  const held =
    task.kind === "conversation" &&
    heldCandidates(listing).rows.some((row) => row.project.id === task.mateProjectId);
  const origin = putOrigin(task, {
    viewerId: session?.user?.id,
    personName,
    mateName: () => (held ? mate.name : undefined),
  });
  const { conversation } = origin;
  return {
    words: origin.full,
    putBy: named(task.putBy) ?? origin.putBy ?? undefined,
    putter: task.putBy,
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
  acts = NO_ACTS,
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
    words === null || origin?.putBy === undefined
      ? null
      : { name: origin.putBy, userId: origin.putter ?? null };
  return (
    <article className="grid min-w-0" data-zerops-surface="mate-task-chapter">
      <TaskHeadingEnd
        acts={acts}
        origin={origin}
        renderParts={({ press, menu }) => (
          <ConversationCard
            end={press}
            heading
            lines={
              words === null ? null : (
                <Text className="flex min-w-0 items-center gap-1.5" render={<p />} variant="remark">
                  {putter === null ? null : (
                    <span aria-hidden="true" className="flex shrink-0">
                      <BoardPersonMark named={putter.name} userId={putter.userId} />
                    </span>
                  )}
                  <span className="min-w-0 truncate">{words}</span>
                </Text>
              )
            }
            mark={<TaskMark />}
            title={task.title}
            more={
              <>
                {brief === undefined ? null : <BriefFold brief={brief} />}
                {menu}
              </>
            }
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
        )}
        session={session}
        task={task}
      />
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
                <Button render={<span />} size="md" variant="primary">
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
                size="md"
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
