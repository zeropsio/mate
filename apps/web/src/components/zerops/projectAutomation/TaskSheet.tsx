/**
 * A Board task's sheet: the one sheet of its work (`WorkSheet`), drawn from the Board's row and
 * nothing more — nothing here is fetched or kept. Under its stops, its facts in words
 * (`TaskFacts`): who holds it, which leads to its conversation, its change, its pull request on
 * GitHub, who put it. A task nobody has taken holds its brief, Now with Take (Edit and ··· beside
 * it) and its history (P6, P9); one a Mate has holds Now — the work's process block where its host
 * knows the work's steps, else what waits on the reader and its presses, and no Now where nothing
 * does — then its folds: What changed (what its Mate said it did), Brief, History. A task
 * whose work is a Draft or a change in Mate is that change's sheet, its task's folds after the
 * change's own (`ZeropsChangeReview`'s `task`).
 *
 * Its words — the title and the brief — are edited in place by whoever may (`taskEditable`) while no
 * Mate works on it: _Edit_ turns the title into a field and the brief into the field it is written
 * in, each where it stood, Save and Cancel under the brief (⌘Enter saves, Esc cancels), a refusal
 * in HQ's words over them.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import type {
  ProcessInput,
  ProcessCrew,
  ProcessPiece,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { workSaid } from "@t3tools/client-runtime/zerops/work/workCard";
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX, type HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import { EllipsisIcon, SquareKanbanIcon } from "lucide-react";
import {
  useMemo,
  useState,
  type ComponentProps,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";

import { useRightPanelStore } from "~/rightPanelStore";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { EmptyState } from "../../ui/empty";
import { Fact, Facts } from "../../ui/facts";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Loading } from "../../ui/loading";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { TaskOutcomeLine, useHolderMood, useTaskLife } from "../board/TaskLine";
import { sheetFacts } from "../board/taskLife.logic";
import { ProcessBlock } from "../process/ProcessBlock";
import { ReviewSection, useReviewFold } from "../review/ZeropsReviewSurface";
import { useReviewWide, WorkSheet, WorkSheetHistory, WorkSheetReveal } from "../review/WorkSheet";
import { WorkSheetFacts } from "../review/WorkSheetFacts";
import { type ChangeSheetTask, ZeropsChangeReview } from "../review/ZeropsChangeReview";
import { MateFace } from "../primitives";
import { TaskBrief } from "../TaskBrief";
import type { BoardVerbs, BoardView } from "./boardView";
import { faceOfRow, holderName, TaskLead, VerbPress } from "./BoardList";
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
} from "./taskBoard.logic";

const RESTS: RowPress = { kind: "idle" };
const WHAT_CHANGED = PROCESS_PRESS_WORDS.whatChanged.label;
const READING: WordsPress = { kind: "reading" };

/** Every row of the Board, by its task. */
export function boardRows(board: BoardView): ReadonlyMap<string, BoardRow> {
  if (board.read.state !== "known") return new Map();
  const { lanes } = board.read.board;
  return new Map(LANES.flatMap((lane) => lanes[lane.id].map((row) => [row.id, row] as const)));
}

/** The work's steps, where its host knows them: the same block its card in the chat draws. */
export interface TaskSheetWork {
  readonly process: ProcessInput;
  readonly reader: ProcessReader;
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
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
  readonly work?: TaskSheetWork | undefined;
}) {
  const { verbs } = board;
  const wide = useReviewWide();
  const face = faceOfRow(row, board);
  const words = verbs?.wordsOf(row.id) ?? READING;
  // Its words' own fields say where their save stands; the foot says nothing of it meanwhile.
  const press = words.kind === "editing" ? RESTS : (verbs?.pressOf(row.id) ?? RESTS);
  const offer = verbs?.offerOf(row.id);
  const can = taskVerbs({ row, offer, press });
  const { life, holder } = useTaskLife(row, face, null, undefined, board.goesLive);
  const asker = holder ?? "Its Mate";
  const question = row.asks === null ? null : row.question;
  const editing = words.kind === "editing" && verbs !== undefined && offer?.words === "edit";
  const draft = useWordsDraft(row, editing);
  const changed = useReviewFold(true);
  const briefFold = useReviewFold();
  const historyFold = useReviewFold();
  const piecesFold = useReviewFold();
  const primary = can.primary === "answer" ? null : can.primary;
  const quiet = verbs !== undefined && (can.release || can.done || can.stop);
  const editable = verbs !== undefined && offer?.words === "edit";
  const save = () => {
    if (!editing || words.saving || !draft.ready) return;
    const request = draft.request();
    // Nothing changed: the words close as they were.
    if (request === null) verbs.onWordsClose();
    else verbs.onSaveWords(row.id, request);
  };
  const pressesShown =
    press.kind !== "idle" || (verbs !== undefined && (primary !== null || (editable && !editing)));
  const presses = !pressesShown ? null : (
    <Presses
      board={board}
      can={can}
      edit={
        editable && !editing ? (
          <Button
            onClick={() => {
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
      quiet={quiet}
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
    ) : row.broken.length > 0 ? (
      <Card size="sm" tone="attention" variant="wash">
        <Text render={<p />} variant="description">
          <span className="text-foreground">{`${brokenWords(row.broken)}.`}</span> Drop the need and
          it goes on without it, or stop this task.
        </Text>
      </Card>
    ) : null;
  const briefEditor = editing ? (
    <>
      <Textarea
        aria-label="Brief"
        disabled={words.saving}
        onChange={(event) => draft.setBrief(event.target.value)}
        onKeyDown={(event) => {
          draft.keys(event, () => verbs.onWordsClose(), save);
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
        <Button disabled={words.saving} onClick={verbs.onWordsClose} size="sm" variant="ghost">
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
  const process = work?.process.process === "work" ? work.process : undefined;
  const crew = process?.crew;
  // Now is the block the work's card draws in its Mate's conversation, the same lines dropped.
  const said = useMemo(
    () => (process === undefined ? undefined : workSaid(process, false)),
    [process],
  );
  // Its crew's pieces, from the same steps its Now draws.
  const pieces = process?.at === "building" ? (process.pieces ?? []) : [];
  // What ends or hands back the work, in the head's ··· as under Now.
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
  return (
    <WorkSheet
      menu={menu}
      frame={wide?.wide === true ? "wide" : "sheet"}
      onExpand={wide?.toggle}
      headingRef={headingRef}
      holders={<TaskSheetFacts board={board} crew={crew} row={row} />}
      line={
        life.stops.length === 0
          ? undefined
          : {
              stops: life.stops.map((stop) => stop.name),
              at: life.at,
              tone: life.tone,
              pulse: life.pulse,
            }
      }
      taskState={
        life.outcome !== null ? (
          <TaskOutcomeLine outcome={life.outcome} />
        ) : life.phase === 0 || row.status === "failed" ? (
          <Text render={<span />} variant={row.status === "failed" ? "error" : "description"}>
            {life.words}
          </Text>
        ) : null
      }
      now={
        untaken ? undefined : work === undefined ? (
          waiting === null && presses === null ? undefined : (
            // What waits on the reader and the presses come and go each on its own, 12 px apart.
            <div className="-mt-3 grid min-w-0">
              <WorkSheetReveal>
                {waiting === null ? null : <div className="pt-3">{waiting}</div>}
              </WorkSheetReveal>
              <WorkSheetReveal>
                {presses === null ? null : <div className="pt-3">{presses}</div>}
              </WorkSheetReveal>
            </div>
          )
        ) : (
          <ProcessBlock
            onPress={work.onPress}
            process={work.process}
            reader={work.reader}
            said={said}
          />
        )
      }
      // Beside the steps, only where a press of the reader's stands: what ends the work is in ···.
      nowFoot={
        untaken || work === undefined || press.kind === "idle" ? undefined : (
          <PressWords press={press} />
        )
      }
      onClose={onClose}
      parts={
        untaken ? (
          // Nobody has it: Now first, as on every sheet (what it needs before it can start, then
          // Take), then its brief, however long, then its history, each under its label.
          <>
            <Part gap="now" title="Now">
              {related}
              {waiting}
              {presses}
            </Part>
            {briefEditor === null ? null : <Part title="Brief">{briefEditor}</Part>}
            {history === null ? null : <Part title="History">{history}</Part>}
          </>
        ) : undefined
      }
      title={row.title}
      titleField={
        editing ? (
          <Input
            aria-label="Title"
            autoFocus
            disabled={words.saving}
            onChange={(event) => draft.setTitle(event.target.value)}
            onKeyDown={(event) => {
              draft.keys(event, () => verbs.onWordsClose(), save);
            }}
            size="lg"
            value={draft.title}
          />
        ) : undefined
      }
    >
      {untaken ? null : (
        <>
          {row.result === null ? null : (
            <ReviewSection fold={changed} title={WHAT_CHANGED}>
              <TaskBrief surface={false} text={row.result} />
            </ReviewSection>
          )}
          <TaskFolds
            brief={briefEditor}
            briefFold={briefFold}
            history={history}
            historyCount={row.history.length}
            historyFold={historyFold}
            pieces={pieces}
            piecesFold={piecesFold}
            related={related}
          />
        </>
      )}
    </WorkSheet>
  );
}

/** A crew's piece of the task, as its Pieces fold lists it: its builder's face and its title. */
type TaskPiece = Pick<ProcessPiece, "id" | "title" | "builder">;

const NO_PIECES: ReadonlyArray<TaskPiece> = [];

/** A task's own folds under its work's: Pieces (its crew's), Brief and History. */
export function TaskFolds({
  pieces,
  brief,
  related,
  history,
  historyCount,
  piecesFold,
  briefFold,
  historyFold,
}: {
  readonly pieces: ReadonlyArray<TaskPiece>;
  readonly brief: ReactNode;
  readonly related: ReactNode;
  readonly history: ReactNode;
  readonly historyCount: number;
  readonly piecesFold: ReturnType<typeof useReviewFold>;
  readonly briefFold: ReturnType<typeof useReviewFold>;
  readonly historyFold: ReturnType<typeof useReviewFold>;
}) {
  return (
    <>
      {pieces.length === 0 ? null : (
        <ReviewSection count={String(pieces.length)} fold={piecesFold} title="Pieces">
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {pieces.map((piece) => (
              <li className="flex min-w-0 items-center gap-2 text-line leading-5" key={piece.id}>
                <MateFace
                  shape={piece.builder.shape}
                  size={16}
                  state="idle"
                  tint={piece.builder.tint}
                />
                <span className="min-w-0 truncate text-foreground">{piece.title}</span>
              </li>
            ))}
          </ul>
        </ReviewSection>
      )}
      {brief === null && related === null ? null : (
        <ReviewSection fold={briefFold} title="Brief">
          {brief}
          {related}
        </ReviewSection>
      )}
      {history === null ? null : (
        <ReviewSection count={String(historyCount)} fold={historyFold} title="History">
          {history}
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

/**
 * A task's folds where its sheet is its change's (`ZeropsChangeReview`'s `task`): its crew's
 * pieces where its host knows them, its brief and what it needs, then its history, after the
 * change's own.
 */
export function TaskWorkFolds({
  row,
  board,
  rows,
  pieces = NO_PIECES,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly pieces?: ReadonlyArray<TaskPiece> | undefined;
}) {
  const piecesFold = useReviewFold();
  const briefFold = useReviewFold();
  const historyFold = useReviewFold();
  return (
    <TaskFolds
      pieces={pieces}
      piecesFold={piecesFold}
      brief={row.brief === null ? null : <TaskBrief surface={false} text={row.brief} />}
      briefFold={briefFold}
      history={taskHistory(row)}
      historyCount={row.history.length}
      historyFold={historyFold}
      related={taskRelated(row, board, rows)}
    />
  );
}

/** A task's sheet in the product: its Now read from its Mate's conversation (`useTaskSheetWork`). */
export function LiveTaskSheet(props: Omit<ComponentProps<typeof TaskSheet>, "work">) {
  const work = useTaskSheetWork(props.row, faceOfRow(props.row, props.board));
  return <TaskSheet {...props} work={work} />;
}

/** A change in Mate, as the sheet it is: its repository and number. */
export interface BoardChangeRef {
  readonly repo: string;
  readonly number: number;
}

/**
 * A change in Mate as its sheet, with the task's facts and folds where it opens as a task's; its
 * Close, where its holder has one.
 */
export type ChangeSheet = (
  change: BoardChangeRef,
  task: ChangeSheetTask | undefined,
  onClose: (() => void) | undefined,
) => ReactNode;

/**
 * The one sheet a Board task opens as, on the Board's page and beside a conversation alike
 * (`taskSheetChange`): its change's sheet with the task's facts and folds in it, where it made a
 * change in Mate and the page draws changes (`changeSheet`); else its own (`taskSheet`).
 */
export function TaskWorkSheet({
  row,
  board,
  rows,
  onClose,
  headingRef,
  changeSheet,
  taskSheet: TaskSheetView = LiveTaskSheet,
}: Omit<ComponentProps<typeof TaskSheet>, "work"> & {
  /** Absent where the page cannot read changes (a harness): the task's own sheet stands for it. */
  readonly changeSheet?: ChangeSheet | undefined;
  /** A task's own sheet: the product's reads its Now (`LiveTaskSheet`); a harness draws it bare. */
  readonly taskSheet?: ComponentType<Omit<ComponentProps<typeof TaskSheet>, "work">> | undefined;
}) {
  const change = taskSheetChange(row);
  if (change !== undefined && changeSheet !== undefined)
    return changeSheet(
      change,
      {
        facts: <TaskSheetFacts board={board} row={row} />,
        folds: <TaskWorkFolds board={board} row={row} rows={rows} />,
      },
      onClose,
    );
  return (
    <TaskSheetView board={board} headingRef={headingRef} onClose={onClose} row={row} rows={rows} />
  );
}

/**
 * A task beside the conversation that names it (the side panel's `task` tab): the sheet it opens as
 * (`TaskWorkSheet`) over the Board's own read (`useAppBoard`), its change's read as every change's
 * sheet reads it. A task the Board no longer holds says so; the tab closes it.
 */
export function TaskSheetBeside({
  groupId,
  taskId,
  threadRef,
}: {
  readonly groupId: string;
  readonly taskId: string;
  /** The conversation it stands beside: a task it names opens beside it too. */
  readonly threadRef: ScopedThreadRef;
}) {
  const { board } = useAppBoard(groupId);
  return (
    <TaskSheetBesideView
      board={{
        ...board,
        onPick: (id) => {
          useRightPanelStore.getState().openTask(threadRef, { groupId, taskId: id });
        },
      }}
      changeSheet={(change, task) => (
        <ZeropsChangeReview
          target={{ kind: "change", groupId, repository: change.repo, number: change.number }}
          task={task}
          titleId={undefined}
        />
      )}
      taskId={taskId}
    />
  );
}

/** A task beside a conversation, drawn from the Board's read and the way its change's sheet is read. */
export function TaskSheetBesideView({
  board,
  taskId,
  changeSheet,
  taskSheet,
}: {
  readonly board: BoardView;
  readonly taskId: string;
  readonly changeSheet?: ChangeSheet | undefined;
  readonly taskSheet?: ComponentType<Omit<ComponentProps<typeof TaskSheet>, "work">> | undefined;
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
        row={row}
        rows={rows}
        taskSheet={taskSheet}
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
 * The words being edited, from the task's as they stood when its fields opened; none kept once they
 * close. `request` is what changed, trimmed (`null`: nothing); `over` says a field past what HQ keeps.
 */
function useWordsDraft(row: BoardRow, open: boolean) {
  const [draft, setDraft] = useState<{ readonly title: string; readonly brief: string } | null>(
    null,
  );
  if (open && draft === null) setDraft({ title: row.title, brief: row.brief ?? "" });
  if (!open && draft !== null) setDraft(null);
  const title = (draft?.title ?? row.title).trim();
  const brief = (draft?.brief ?? row.brief ?? "").trim();
  const past = (length: number, max: number, what: string) =>
    `${(length - max).toLocaleString("en")} characters past the ${max.toLocaleString("en")} a ${what} holds.`;
  const over =
    title.length > BOARD_TITLE_MAX
      ? past(title.length, BOARD_TITLE_MAX, "title")
      : brief.length > BOARD_BRIEF_MAX
        ? past(brief.length, BOARD_BRIEF_MAX, "brief")
        : null;
  return {
    title: draft?.title ?? row.title,
    brief: draft?.brief ?? row.brief ?? "",
    over,
    // A task read without its brief has only its title to edit.
    ready: title !== "" && (brief !== "" || row.brief === null) && over === null,
    setTitle: (next: string) => {
      setDraft((now) => (now === null ? now : { ...now, title: next }));
    },
    setBrief: (next: string) => {
      setDraft((now) => (now === null ? now : { ...now, brief: next }));
    },
    request: (): HqEditTaskRequest | null => {
      const changed = {
        ...(title === row.title ? {} : { title }),
        ...(row.brief === null || brief === row.brief ? {} : { brief }),
      };
      return Object.keys(changed).length === 0 ? null : changed;
    },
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

/** A labelled part of the panel: its label 8 px over what it holds. */
function Part({
  title,
  gap,
  children,
}: {
  readonly title: string;
  /** Now holds presses, a step further from its label than words are. */
  readonly gap?: "now" | undefined;
  readonly children: ReactNode;
}) {
  return (
    <section className={gap === "now" ? "grid min-w-0 gap-3" : "grid min-w-0 gap-2"}>
      <Text render={<h3 />} variant="label">
        {title}
      </Text>
      {children}
    </section>
  );
}

/**
 * A task's facts under its sheet's stops (`WorkSheetFacts`): its own sheet's, and its change's
 * where that is the sheet it opens as (`TaskWorkSheet`). Its Mate's face wears the mood the
 * reader's menu draws it in.
 */
export function TaskSheetFacts({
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
        { mate: face?.name ?? null, crew: crew?.name ?? null },
      )}
      onOpen={board.onOpen}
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
 * the head holds it (Take, Review, Mark done, Drop the need), Edit or Tell beside it, and ··· with
 * Put back, Mark done and Stop beside a press of the reader's own: alone it would be the head's ···
 * said twice. Stop asks for confirmation in place. The question holds its own answer press. An
 * active write or HQ refusal appears under the presses.
 */
function Presses({
  row,
  board,
  verbs,
  press,
  can,
  primary,
  quiet,
  edit,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly verbs: BoardVerbs | undefined;
  readonly press: RowPress;
  readonly can: ReturnType<typeof taskVerbs>;
  readonly primary: TaskVerb | null;
  /** Put back, Mark done or Stop is the reader's: ··· holds them. */
  readonly quiet: boolean;
  readonly edit: ReactNode;
}) {
  if (press.kind === "asking" && verbs !== undefined)
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Text className="me-auto min-w-0" render={<p />} variant="description">
          {stopQuestion(row, holderName(row, faceOfRow(row, board)))}
        </Text>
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
      </div>
    );
  const own = verbs !== undefined && (primary !== null || edit !== null);
  if (!own) return press.kind === "idle" ? null : <PressWords press={press} />;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {verbs === undefined || primary === null ? null : (
          <VerbPress board={board} row={row} variant="primary" verb={primary} verbs={verbs} />
        )}
        {edit}
        {verbs !== undefined && quiet ? (
          <Menu>
            <MenuTrigger render={<Button aria-label="More" size="icon-sm" variant="ghost" />}>
              <EllipsisIcon aria-hidden="true" />
            </MenuTrigger>
            <MenuPopup align="start">
              {can.release ? (
                <MenuItem
                  aria-label={TAKEN_TASK_PRESSES.releaseName}
                  onClick={() => {
                    verbs.onRelease(row.id);
                  }}
                >
                  {TAKEN_TASK_PRESSES.release}
                </MenuItem>
              ) : null}
              {can.done ? (
                <MenuItem
                  onClick={() => {
                    verbs.onDone(row.id);
                  }}
                >
                  {TAKEN_TASK_PRESSES.done}
                </MenuItem>
              ) : null}
              {can.stop ? (
                <MenuItem
                  onClick={() => {
                    verbs.onAsk(row.id);
                  }}
                >
                  Stop…
                </MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
        ) : null}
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
  if (row.holder?.kind === "person") return "Stop this task? It leaves the Board.";
  return `Stop this task? ${holder ?? "Its Mate"} stops where it got to.`;
}
