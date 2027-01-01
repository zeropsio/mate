/**
 * A Board task's sheet while no Draft holds its work: its card in the chat expanded, the one
 * anatomy every piece of work's sheet has (`WorkCardSheet`), drawn from the Board's row and
 * nothing more — nothing here is fetched or kept. Its head is the Board's mark where a Draft's
 * `#N` stands, its title, the person who put it (`taskAsker`), ··· and ×; under it the card's path
 * (Draft lit once a Mate has it, no stop before; none once it ended, whose outcome says it), where
 * it stands where the path does not say it, and its facts in words (`TaskSheetFacts`): who holds
 * it, which leads to its conversation, its pull request on GitHub, where it came from outside the
 * team. Then its card's line grown into
 * its steps where its host knows them (`ChangeCardExpanded`), else what waits on the reader and its
 * presses — a task nobody has taken, what it needs and Take (Edit and ··· beside it); a task its
 * Mate answered, the way to that answer in its chat, Mark done beside it; a task that ended stopped
 * or dropped, Put back in line. Its folds: Description (what its Mate
 * said it did), Files (what its Mate's copy holds while it is made), Pieces, Brief (open while
 * nobody has it), History. A task whose work is a Draft or
 * a change in Mate opens as that change's sheet, the one the chat opens (`TaskWorkSheet`).
 *
 * Its words — the title and the brief — are edited in place by whoever may (`taskEditable`) while no
 * Mate works on it: _Edit_ turns the title into a field and the brief into the field it is written
 * in, each where it stood, Save and Cancel under the brief (⌘Enter saves, Esc cancels), a refusal
 * in HQ's words over them.
 */
import type {
  ProcessInput,
  ProcessCrew,
  ProcessMate,
  PressedAct,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import { SquareKanbanIcon } from "lucide-react";
import {
  useMemo,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";

import { type CrewOnTaskSheetHeld, useCrewOnTaskSheet } from "~/zerops/crew/useBoardCrewGive";
import { useAccountOrgId } from "~/zerops/accountData";
import { useOpenReview } from "~/zerops/review";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { EmptyState } from "../../ui/empty";
import { Fact, Facts } from "../../ui/facts";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Loading } from "../../ui/loading";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { taskPastLimitWords } from "../board/boardAsk.logic";
import { BoardPersonMark, TaskOutcomeLine, useHolderMood, useTaskLife } from "../board/TaskLine";
import { sheetFacts, taskAsker, taskSheetPath } from "../board/taskLife.logic";
import { ChangeCardExpanded, WorkPath } from "../process/ChangeCard";
import { ProcessLine } from "../process/ProcessLine";
import { CopyFilesFold, type CopyHeld } from "../review/CopyFilesFold";
import { ReviewSection, useReviewFold } from "../review/ZeropsReviewSurface";
import {
  useReviewWide,
  WorkCardSheet,
  WorkSheetAskedBy,
  WorkSheetHistory,
  WorkSheetReveal,
} from "../review/WorkSheet";
import { WorkSheetFacts } from "../review/WorkSheetFacts";
import { ZeropsChangeReview } from "../review/ZeropsChangeReview";
import { TaskBrief } from "../TaskBrief";
import { crewTaskCardOf } from "../../chat/conversationCards.logic";
import { useShowCrewTask } from "../crew/useShowCrewTask";
import type { BoardVerbs, BoardView } from "./boardView";
import { faceOfRow, holderName, OpenPress, TaskLead, VerbPress } from "./BoardList";
import { useTaskSheetWork } from "./useTaskSheetWork";
import { useAppBoard } from "./ProjectAutomation";
import type { RowPress } from "./projectAutomation.logic";
import {
  brokenWords,
  refLead,
  taskVerbs,
  type BoardNeed,
  type BoardRow,
  type BoardTaskRef,
  TAKEN_TASK_PRESSES,
  LANES,
  taskSheetChange,
  type TaskVerb,
  type WordsPress,
  wordsEdit,
} from "./taskBoard.logic";
import { useKeptWords, wordsDraftOf } from "./wordsDraft";

const RESTS: RowPress = { kind: "idle" };
const WHAT_CHANGED = PROCESS_PRESS_WORDS.whatChanged.label;
const READING: WordsPress = { kind: "reading" };

/** Every row of the Board, by its task. */
export function boardRows(board: BoardView): ReadonlyMap<string, BoardRow> {
  if (board.read.state !== "known") return new Map();
  const { lanes } = board.read.board;
  return new Map(LANES.flatMap((lane) => lanes[lane.id].map((row) => [row.id, row] as const)));
}

/** The work's steps, where its host knows them: the same steps its card in the chat draws. */
export interface TaskSheetWork {
  /** Its card's moment where its page holds the card; none before (`useTaskSheetWork`). */
  readonly process: ProcessInput | undefined;
  /** What its Mate's copy holds while it is made and no Draft holds it; none otherwise. */
  readonly held?: CopyHeld | undefined;
  /** Who builds it, as its path's tips name them: its Mate, else whichever takes it. */
  readonly mate: ProcessMate;
  /** Its application's name, as its card's stops say it. */
  readonly app: string;
  readonly reader: ProcessReader;
  readonly onPress?: ((press: PressedAct) => void) | undefined;
}

export function TaskSheet({
  row,
  board,
  rows,
  onClose,
  headingRef,
  work,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  /** Every row of the Board by its task, for the tasks it needs and those waiting on it. */
  readonly rows: ReadonlyMap<string, BoardRow>;
  /** Its head's Close; absent where its holder closes it (a side panel's tab). */
  readonly onClose?: (() => void) | undefined;
  /** Its title, which takes the focus as a sheet opens it, so no press lights a ring unasked. */
  readonly headingRef?: Ref<HTMLHeadingElement> | undefined;
  readonly work: TaskSheetWork;
}) {
  const { verbs } = board;
  const wide = useReviewWide();
  const face = faceOfRow(row, board);
  const words = verbs?.wordsOf(row.id) ?? READING;
  // Its words' mark as the sheet opened: what is added while it is open is said beside its Accept.
  const [openedMark] = useState(row.wordsMark);
  // Its words' own fields say where their save stands; the foot says nothing of it meanwhile.
  const pressed = words.kind === "editing" ? RESTS : (verbs?.pressOf(row.id) ?? RESTS);
  const offer = verbs?.offerOf(row.id);
  const can = taskVerbs({ row, offer, press: pressed, openedMark });
  const press = can.press;
  const { life, holder } = useTaskLife(row, face, null, undefined, board.crewOnOf?.(row));
  // A crew of its Mate that works it: who it is, and what of its run waits on the reader.
  const crewOn = useCrewOnTaskSheet(row);
  const asker = holder ?? "Its Mate";
  const question = row.asks === null && row.answer === undefined ? null : row.question;
  const editing = words.kind === "editing" && verbs !== undefined && offer?.words === "edit";
  const draft = useWordsDraft(row);
  const changed = useReviewFold(true);
  // Nobody has it yet: its brief is what it says, open.
  const briefFold = useReviewFold(row.holder === null);
  const historyFold = useReviewFold();
  // What its Mate changed so far, open: what a press on work no Draft holds yet comes to see.
  const filesFold = useReviewFold(true);
  const holderProject = row.holder?.projectId;
  const primary = can.primary === "answer" ? null : can.primary;
  const editable = verbs !== undefined && offer?.words === "edit";
  const cancel = () => {
    draft.drop();
    verbs?.onWordsClose();
  };
  const save = () => {
    if (!editing || words.saving || !draft.ready) return;
    const request = draft.request();
    // Nothing changed: the words close as they were.
    if (request === null) cancel();
    else verbs.onSaveWords(row.id, request);
  };
  const pressesShown =
    press.kind !== "idle" ||
    (verbs !== undefined && (primary !== null || (editable && !editing) || can.putBack));
  const presses = !pressesShown ? null : (
    <Presses
      board={board}
      can={can}
      mate={face?.name ?? null}
      edit={
        editable && !editing ? (
          <Button
            onClick={() => {
              draft.open();
              verbs.onWords(row.id, "editing");
            }}
            size="sm"
            variant="secondary"
          >
            Edit
          </Button>
        ) : null
      }
      press={press}
      primary={primary}
      row={row}
      verbs={verbs}
    />
  );
  // What waits on the reader, before any other way to act: its Mate's question, why it failed, a
  // need that broke.
  const waiting =
    question !== null ? (
      <BoardTaskQuestion answer={row.answer} asker={asker} question={question} wash />
    ) : row.status === "failed" && row.why !== null ? (
      <Card size="sm" tone="failed" variant="wash">
        <Text className="text-foreground" render={<p />} role="alert" variant="description">
          {row.why}
        </Text>
      </Card>
    ) : can.dismiss ? (
      <Card size="sm" tone="attention" variant="wash">
        <Text render={<p />} variant="description">
          <span className="text-foreground">
            {row.origin.kind === "assistant"
              ? `${row.origin.full} added it.`
              : `It came from outside the team: ${row.origin.full}.`}
          </span>{" "}
          Accept puts it in line for a Mate; Dismiss stops it.
        </Text>
      </Card>
    ) : row.broken.length > 0 ? (
      <Card size="sm" tone="attention" variant="wash">
        <Text render={<p />} variant="description">
          <span className="text-foreground">{`${brokenWords(row.broken)}.`}</span> Drop the need and
          it goes on without it, or stop this task.
        </Text>
      </Card>
    ) : life.yours && crewOn?.need != null ? (
      <CrewNeedCard crewOn={crewOn} />
    ) : null;
  const briefEditor = editing ? (
    <>
      <Textarea
        aria-label="Brief"
        disabled={words.saving}
        onChange={(event) => draft.setBrief(event.target.value)}
        onKeyDown={(event) => {
          draft.keys(event, cancel, save);
        }}
        value={draft.brief}
      />
      {draft.over === null ? null : (
        <Text render={<p />} variant="error">
          {draft.over}
        </Text>
      )}
      {words.refused === null ? null : <Failure cause={words.refused} role="alert" size="line" />}
      <div className="flex items-center justify-end gap-2">
        <Text className="me-auto" render={<p />} variant="remark">
          ⌘Enter saves · Esc cancels
        </Text>
        <Button disabled={words.saving} onClick={cancel} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button disabled={words.saving || !draft.ready} onClick={save} size="sm" variant="primary">
          {words.saving ? <Spinner size="xs" /> : null}
          Save
        </Button>
      </div>
    </>
  ) : row.brief === null ? null : (
    // Markdown, as it was written for whoever takes it, as a change's description is.
    <TaskBrief surface={false} text={row.brief} />
  );
  const related = taskRelated(row, board, rows);
  const history = taskHistory(row);
  const untaken = row.holder === null;
  const process = work.process?.process === "work" ? work.process : undefined;
  const crew = process?.crew ?? crewOn?.crew;
  // What ends or hands back the work, in the head's ···.
  const menu =
    verbs === undefined
      ? undefined
      : [
          ...(can.release
            ? [{ label: TAKEN_TASK_PRESSES.release, onPress: () => verbs.onRelease(row.id) }]
            : []),
          ...(can.done
            ? [{ label: TAKEN_TASK_PRESSES.done, onPress: () => verbs.onDone(row.id) }]
            : []),
          ...(can.stop
            ? [{ label: "Stop…", destructive: true, onPress: () => verbs.onAsk(row.id) }]
            : []),
        ];
  const { asked } = row.repair ?? row.response ?? {};
  // Under its path: where it stands where the path does not say it, and its facts.
  const note = (
    <div className="grid min-w-0 gap-2">
      {life.outcome !== null ? (
        <TaskOutcomeLine outcome={life.outcome} />
      ) : (life.phase === 0 && life.reason === null) ||
        (row.status === "failed" && row.stands === undefined) ? (
        <Text render={<p />} variant={row.status === "failed" ? "error" : "description"}>
          {life.words}
        </Text>
      ) : life.reason !== null ? (
        <div className="grid min-w-0 gap-0.5">
          <Text render={<p />} variant={life.tone === "danger" ? "error" : "description"}>
            {life.words}
          </Text>
          <Text render={<p />} variant="description">
            {/* Who ends the wait is said under it (`asked`). */}
            {row.status === "failed" ? life.fact : life.reason}
          </Text>
        </div>
      ) : null}
      {asked === undefined ? null : (
        <Text render={<p />} variant="description">
          {asked}
        </Text>
      )}
      {row.refused === undefined ? null : (
        <div className="grid min-w-0 justify-items-start gap-1.5">
          <Text className="text-foreground" render={<p />} variant="description">
            {row.refused.words}
          </Text>
          {row.refused.text === null ? null : (
            <Text
              className="line-clamp-6 wrap-anywhere whitespace-pre-wrap"
              render={<blockquote />}
              variant="description"
            >
              “{row.refused.text}”
            </Text>
          )}
          {row.route === null ? null : (
            <OpenPress
              href={row.route}
              label="Open chat"
              onOpen={board.onOpen}
              size="sm"
              variant="secondary"
            />
          )}
        </div>
      )}
      <div className="flex min-w-0 items-center gap-2.5">
        <TaskSheetFacts board={board} crew={crew} row={row} />
      </div>
    </div>
  );
  // Its card's line, grown into its steps where its host knows them; else what waits on the
  // reader and its presses, each coming and going on its own, 12 px apart, the first 32 under
  // what stands over them as a card's steps are.
  const now = untaken ? (
    <div className="grid min-w-0 gap-3">
      {related}
      {waiting}
      {presses}
    </div>
  ) : waiting === null && presses === null ? null : (
    <div className="grid min-w-0 pt-1">
      <WorkSheetReveal>
        {waiting === null ? null : <div className="pt-3">{waiting}</div>}
      </WorkSheetReveal>
      <WorkSheetReveal>
        {presses === null ? null : <div className="pt-3">{presses}</div>}
      </WorkSheetReveal>
    </div>
  );
  const path = taskSheetPath(life);
  const putBy = taskAsker(row.origin);
  const facts = useMemo(() => ({ app: work.app }), [work.app]);
  const card =
    process !== undefined ? (
      <ChangeCardExpanded
        facts={facts}
        note={note}
        number={undefined}
        onPress={work.onPress ?? NO_PRESS}
        process={process}
        reader={work.reader}
        steps={(run, yours) => (
          <ProcessLine
            onPress={work.onPress}
            process={process}
            reader={work.reader}
            run={run}
            yours={yours}
          />
        )}
      />
    ) : (
      // No steps known: the card's path, lit once a Mate has it, then what waits and its presses.
      // Ended, its outcome stands in the path's place, as on its card.
      <>
        {path === null ? null : (
          <WorkPath
            app={work.app}
            at={path.at}
            failed={life.tone === "danger"}
            mate={work.mate}
            // A crew has no one face: its stop turns.
            worker={!life.pulse ? undefined : life.crew === null ? work.mate : "faceless"}
            waits={life.yours}
          />
        )}
        {note}
        {now}
      </>
    );
  return (
    <WorkCardSheet
      by={
        putBy === null ? undefined : (
          <WorkSheetAskedBy
            face={<BoardPersonMark named={putBy.named} userId={putBy.userId} />}
            words={putBy.words}
          />
        )
      }
      card={card}
      // Beside its steps, only where a press of the reader's stands: what ends the work is in ···.
      foot={
        process === undefined || press.kind === "idle" ? undefined : <PressWords press={press} />
      }
      frame={wide?.wide === true ? "wide" : "sheet"}
      headingRef={headingRef}
      menu={menu}
      // The Board's mark where a Draft's `#N` stands: no Draft holds its work yet.
      number={<SquareKanbanIcon aria-hidden="true" className="size-5 text-muted-foreground" />}
      onClose={onClose}
      onExpand={wide?.toggle}
      title={row.title}
      titleField={
        editing ? (
          <Input
            aria-label="Title"
            autoFocus
            disabled={words.saving}
            onChange={(event) => draft.setTitle(event.target.value)}
            onKeyDown={(event) => {
              draft.keys(event, cancel, save);
            }}
            size="lg"
            value={draft.title}
          />
        ) : undefined
      }
    >
      {row.result === null ? null : (
        <ReviewSection fold={changed} title={WHAT_CHANGED}>
          <TaskBrief surface={false} text={row.result} />
        </ReviewSection>
      )}
      {work.held === undefined ? null : (
        <CopyFilesFold
          fold={filesFold}
          held={work.held}
          mate={work.mate.name}
          onOpenCode={
            holderProject === undefined || board.onOpenCode === undefined
              ? undefined
              : () => {
                  onClose?.();
                  board.onOpenCode?.(holderProject);
                }
          }
        />
      )}
      <TaskFolds
        brief={briefEditor}
        briefFold={briefFold}
        history={
          history === null
            ? undefined
            : { moments: history, count: row.history.length, fold: historyFold }
        }
        related={untaken ? null : related}
      />
    </WorkCardSheet>
  );
}

const NO_PRESS = () => {};

/** A task's own folds under its work's: Brief and, where given, History. */
function TaskFolds({
  brief,
  related,
  history,
  briefFold,
}: {
  readonly brief: ReactNode;
  readonly related: ReactNode;
  readonly history?:
    | {
        readonly moments: ReactNode;
        readonly count: number;
        readonly fold: ReturnType<typeof useReviewFold>;
      }
    | undefined;
  readonly briefFold: ReturnType<typeof useReviewFold>;
}) {
  return (
    <>
      {brief === null && related === null ? null : (
        <ReviewSection fold={briefFold} title="Brief">
          {brief}
          {related}
        </ReviewSection>
      )}
      {history === undefined ? null : (
        <ReviewSection count={String(history.count)} fold={history.fold} title="History">
          {history.moments}
        </ReviewSection>
      )}
    </>
  );
}

/** What it needs and what waits on it, as facts; `null` where neither. */
function taskRelated(
  row: BoardRow,
  board: BoardView,
  rows: ReadonlyMap<string, BoardRow>,
): ReactNode {
  if (row.needs.length === 0 && row.waiters.length === 0) return null;
  return (
    <Facts>
      {row.needs.length === 0 ? null : (
        <Fact label="Needs">
          <Refs board={board} refs={row.needs} rows={rows} />
        </Fact>
      )}
      {row.waiters.length === 0 ? null : (
        <Fact label="Waiting on it">
          <Refs board={board} refs={row.waiters} rows={rows} />
        </Fact>
      )}
    </Facts>
  );
}

/** What happened to it, newest last, each with when; `null` where nothing did. */
function taskHistory(row: BoardRow): ReactNode {
  return row.history.length === 0 ? null : <WorkSheetHistory moments={row.history} />;
}

/** A task's sheet in the product: its Now read from its Mate's conversation (`useTaskSheetWork`). */
function LiveTaskSheet(props: Omit<ComponentProps<typeof TaskSheet>, "work">) {
  const work = useTaskSheetWork(props.row, faceOfRow(props.row, props.board), props.board.appId);
  return <TaskSheet {...props} work={work} />;
}

/** A change in Mate, as the sheet it is: its number in the application. */
export interface BoardChangeRef {
  readonly number: number;
}

/**
 * A change in Mate as its sheet, the one the chat opens: its Close, where its holder has one, and
 * how long its Mate worked to build it, where its task says it (`builtMs`).
 */
export type ChangeSheet = (
  change: BoardChangeRef & { readonly builtMs?: number | undefined },
  onClose: (() => void) | undefined,
) => ReactNode;

/**
 * The one sheet a Board task opens as, on the Board's page and beside a conversation alike
 * (`taskSheetChange`): once it made a change in Mate, that change's sheet, the same wherever it
 * opens, so nothing of the task stands in it (the change's card says its work; the place that
 * opened it, where it came from), where the page draws changes (`changeSheet`); else its own
 * (`LiveTaskSheet`).
 */
export function TaskWorkSheet({
  row,
  board,
  rows,
  onClose,
  headingRef,
  changeSheet,
}: Omit<ComponentProps<typeof TaskSheet>, "work"> & {
  /** Absent where the page cannot read changes (a harness): the task's own sheet stands for it. */
  readonly changeSheet?: ChangeSheet | undefined;
}) {
  const change = taskSheetChange(row);
  if (change !== undefined && changeSheet !== undefined)
    return changeSheet({ ...change, builtMs: row.workedMs }, onClose);
  return (
    <LiveTaskSheet board={board} headingRef={headingRef} onClose={onClose} row={row} rows={rows} />
  );
}

/**
 * A Board task's sheet over whatever page is open (the review's `task`): the sheet it opens as
 * (`TaskWorkSheet`) over the Board's own read (`useAppBoard`), its change's read as every change's
 * sheet reads it, overlaying the page as a Draft's does and never pushing it. A task it names
 * opens in its place; a way into a conversation closes it as the page goes. A task the Board no
 * longer holds says so.
 */
export function TaskReview({
  target,
  onClose,
}: {
  readonly target: { readonly groupId: string; readonly taskId: string };
  readonly onClose: () => void;
}) {
  const { groupId, taskId } = target;
  const { board } = useAppBoard(groupId);
  const openReview = useOpenReview();
  return (
    <TaskSheetBesideView
      board={{
        ...board,
        onPick: (id) => {
          openReview({ kind: "task", groupId, taskId: id });
        },
        onOpen: (route) => {
          onClose();
          board.onOpen(route);
        },
      }}
      changeSheet={(change) => (
        <ZeropsChangeReview
          onClose={onClose}
          target={{
            kind: "change",
            groupId,
            number: change.number,
            builtMs: change.builtMs,
          }}
          titleId={undefined}
        />
      )}
      onClose={onClose}
      taskId={taskId}
    />
  );
}

/** A task's sheet over the page, drawn from the Board's read and the way its change's sheet is read. */
function TaskSheetBesideView({
  board,
  taskId,
  changeSheet,
  onClose,
}: {
  readonly board: BoardView;
  readonly taskId: string;
  readonly changeSheet?: ChangeSheet | undefined;
  readonly onClose?: (() => void) | undefined;
}) {
  const view: BoardView = { ...board, selected: taskId };
  const rows = boardRows(view);
  const row = rows.get(taskId);
  if (row !== undefined)
    return (
      <TaskWorkSheet
        board={view}
        changeSheet={changeSheet}
        key={row.id}
        onClose={onClose}
        row={row}
        rows={rows}
      />
    );
  const { read } = view;
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col" data-zerops-surface="task-beside">
      {read.state === "reading" ? (
        <Loading label="The task" shape="room" />
      ) : read.state === "failed" ? (
        <div className="px-5 pt-5">
          <Failure
            action={
              <Button onClick={view.onReadAgain} size="sm" variant="ghost">
                Try again
              </Button>
            }
            cause={read.words}
            role="alert"
            size="line"
          />
        </div>
      ) : (
        <EmptyState mark={<SquareKanbanIcon aria-hidden="true" />}>
          {read.state === "none"
            ? "You can’t read this Board."
            : "This task is no longer on the Board."}
        </EmptyState>
      )}
    </div>
  );
}

/**
 * The words being edited (`useKeptWords`): kept until they are saved or cancelled. `request` is what
 * changed, trimmed (`null`: nothing); `over` says a field past what HQ keeps.
 */
function useWordsDraft(row: BoardRow) {
  const words = useKeptWords(wordsDraftOf(useAccountOrgId(), row.id), row);
  const title = words.title.trim();
  const brief = words.brief.trim();
  const over = taskPastLimitWords(title, brief);
  return {
    title: words.title,
    brief: words.brief,
    over,
    // A task read without its brief has only its title to edit.
    ready: title !== "" && (brief !== "" || row.brief === null) && over === null,
    open: words.open,
    drop: words.drop,
    setTitle: (next: string) => {
      words.type({ title: next });
    },
    setBrief: (next: string) => {
      words.type({ brief: next });
    },
    request: (): HqEditTaskRequest | null =>
      words.kept === null ? null : wordsEdit(words.kept.opened, words.kept),
    /** Esc cancels; ⌘Enter or Ctrl+Enter saves, and Enter in the title's one line. */
    keys: (
      event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
      cancel: () => void,
      save: () => void,
    ) => {
      if (event.key === "Escape") {
        // Esc leaves the fields and nothing else the page would close on it.
        event.preventDefault();
        event.stopPropagation();
        cancel();
        return;
      }
      if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.currentTarget instanceof HTMLInputElement) {
        event.preventDefault();
        save();
      }
    },
  };
}

/**
 * A task's facts under its sheet's stops (`WorkSheetFacts`), while no Draft holds its work. Its
 * Mate's face wears the mood the reader's menu draws it in.
 */
function TaskSheetFacts({
  row,
  board,
  crew,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  /** The crew that builds it, where its host knows its steps. */
  readonly crew?: ProcessCrew | undefined;
}) {
  const face = faceOfRow(row, board);
  const { state } = useHolderMood(row.holder?.projectId ?? null, face);
  return (
    <WorkSheetFacts
      crew={crew}
      face={face === undefined ? undefined : { ...face, state }}
      facts={sheetFacts(
        { kind: "task", row },
        // HQ says a crew works it where this reader reads none of its Mate's crews: named still.
        { mate: face?.name ?? null, crew: crew?.name ?? (row.crew === null ? null : "A crew") },
      )}
      // A refused message has its own press to the chat above.
      onOpen={row.refused !== undefined && row.route !== null ? undefined : board.onOpen}
    />
  );
}

/**
 * Tasks named beside this one, each by its mark and title: one the Board holds opens its own panel;
 * one it no longer holds is only named.
 */
function Refs({
  refs,
  rows,
  board,
}: {
  readonly refs: ReadonlyArray<BoardNeed | BoardTaskRef>;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly board: BoardView;
}) {
  return (
    <ul className="-mx-1.5 m-0 grid list-none gap-0.5 p-0">
      {refs.map((ref) => {
        const row = rows.get(ref.taskId);
        const pick = board.onPick;
        const title = ref.title ?? "A task that ended";
        const lead = (
          <TaskLead
            face={row === undefined ? undefined : faceOfRow(row, board)}
            lead={refLead("state" in ref ? ref : {}, row)}
            size={20}
          />
        );
        return (
          <li className="min-w-0" key={ref.taskId}>
            {row === undefined || pick === undefined ? (
              <Row lead={lead} size="xs" title={title} />
            ) : (
              <Row
                lead={lead}
                onClick={() => {
                  pick(row.id);
                }}
                pressable
                render={<button type="button" />}
                size="xs"
                title={title}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Its presses, at its head under where it stands: the reader's next act in the primary ink where
 * the head holds it (Take, Review, Mark done, Drop the need), Edit or Tell beside it, and on a task
 * that ended stopped or dropped, Put back in line; Put back, Mark done and Stop stand in the head's
 * ··· alone. Stop asks for confirmation in place. The question holds its own answer press. An
 * active write or HQ refusal appears under the presses.
 */
function Presses({
  row,
  board,
  verbs,
  press,
  can,
  primary,
  edit,
  mate,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly verbs: BoardVerbs | undefined;
  readonly press: RowPress;
  readonly can: ReturnType<typeof taskVerbs>;
  /** Its Mate's name, where its face is known: what the way to its reply names. */
  readonly mate: string | null;
  readonly primary: TaskVerb | null;
  readonly edit: ReactNode;
}) {
  if (press.kind === "asking" && verbs !== undefined)
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Text className="me-auto min-w-0" render={<p />} variant="description">
          {stopQuestion(row, holderName(row, faceOfRow(row, board)))}
        </Text>
        {/* One group: with no room beside the sentence both go under it. */}
        <span className="flex gap-2">
          <Button onClick={verbs.onKeep} size="sm" variant="ghost">
            Keep
          </Button>
          <Button
            onClick={() => {
              verbs.onStop(row.id);
            }}
            size="sm"
            variant="destructive"
          >
            Stop
          </Button>
        </span>
      </div>
    );
  const own = verbs !== undefined && (primary !== null || edit !== null || can.putBack);
  if (!own) return press.kind === "idle" ? null : <PressWords press={press} />;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {verbs === undefined || primary === null ? null : can.reply && row.route !== null ? (
          // Its Mate answered: what it said first, where it said it; Mark done beside it.
          <>
            <OpenPress
              href={row.route}
              label={TAKEN_TASK_PRESSES.reply(mate)}
              onOpen={board.onOpen}
              size="sm"
              variant="primary"
            />
            <VerbPress board={board} row={row} variant="secondary" verb={primary} verbs={verbs} />
          </>
        ) : (
          <VerbPress board={board} row={row} variant="primary" verb={primary} verbs={verbs} />
        )}
        {verbs !== undefined && can.dismiss ? (
          <Button
            onClick={() => {
              verbs.onDismiss(row.id);
            }}
            size="sm"
            variant="secondary"
          >
            Dismiss
          </Button>
        ) : null}
        {verbs !== undefined && can.putBack ? (
          // It ended stopped or dropped: a new task with its words goes in line; this one stays
          // as history, and the sheet moves to the new one once the Board holds it.
          <Button
            onClick={() => {
              verbs.onPutBack(row.id, (madeId) => {
                board.onPick?.(madeId);
              });
            }}
            size="sm"
            variant="secondary"
          >
            {TAKEN_TASK_PRESSES.putBack}
          </Button>
        ) : null}
        {edit}
      </div>
      <PressWords press={press} />
    </div>
  );
}

/** Where the reader's write stands: refused in HQ's words, or under way in its own. */
function PressWords({ press }: { readonly press: RowPress }) {
  if (press.kind === "refused")
    return (
      <Text render={<p />} role="alert" variant="error">
        {press.words}
      </Text>
    );
  if (press.kind === "working")
    return (
      <Text render={<p />} variant="note">
        {press.words ?? "…"}
      </Text>
    );
  return null;
}

/** What Stop asks: who stops, and what of it is lost. */
function stopQuestion(row: BoardRow, holder: string | null): string {
  if (row.lane === "queued" || row.status === "held")
    return "Stop this task? Nobody has taken it yet.";
  if (row.status === "failed") return "Stop this task? It won't be tried again.";
  if (row.holder?.kind === "person") return "Stop this task? It moves to Stopped.";
  return `Stop this task? ${holder ?? "Its Mate"} stops where it got to.`;
}

/**
 * What a task's crew waits on the reader for, by its act; its press lands on the run's card, where
 * it is answered.
 */
function CrewNeedCard({ crewOn }: { crewOn: CrewOnTaskSheetHeld }) {
  const showCrewTask = useShowCrewTask(crewOn.environmentId);
  const { need } = crewOn;
  if (need === null) return null;
  const card = crewOn.run === null ? null : crewTaskCardOf(crewOn.run);
  return (
    <Card size="sm" tone="attention" variant="wash">
      <div className="flex min-w-0 items-center gap-3">
        <Text className="min-w-0 flex-1" render={<p />} variant="description">
          <span className="text-foreground">{need.phrase}</span>
        </Text>
        {card === null ? null : (
          <Button onClick={() => showCrewTask(card)} size="sm">
            {need.word}
          </Button>
        )}
      </div>
    </Card>
  );
}
