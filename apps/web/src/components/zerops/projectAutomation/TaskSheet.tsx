/**
 * A Board task's sheet while no Draft holds its work: its card in the chat expanded, the one
 * anatomy every piece of work's sheet has (`WorkCardSheet`), drawn from the Board's row and
 * nothing more — nothing here is fetched or kept. Its head is the Board's mark where a Draft's
 * `#N` stands, its title, ··· and ×; under it the card's path (In progress lit once a Mate has
 * it, no stop before), where it stands where the path does not say it, and its facts in words
 * (`TaskSheetFacts`): who holds it, which leads to its conversation, its pull request on GitHub,
 * who put it — no step says who put it. Then its card's line grown into its steps where its host
 * knows them (`ChangeCardExpanded`), else what waits on the reader and its presses — a task nobody
 * has taken, what it needs and Take (Edit and ··· beside it). Its folds: Description (what its Mate
 * said it did), Pieces, Brief (open while nobody has it), History. A task whose work is a Draft or
 * a change in Mate opens as that change's sheet, the one the chat opens (`TaskWorkSheet`).
 *
 * Its words — the title and the brief — are edited in place by whoever may (`taskEditable`) while no
 * Mate works on it: _Edit_ turns the title into a field and the brief into the field it is written
 * in, each where it stood, Save and Cancel under the brief (⌘Enter saves, Esc cancels), a refusal
 * in HQ's words over them.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { boardRowsById } from "~/zerops/useBoardRows";
import type {
  ProcessInput,
  ProcessCrew,
  ProcessMate,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX, type HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import { EllipsisIcon, SquareKanbanIcon } from "lucide-react";
import { useState, type ComponentProps, type KeyboardEvent, type ReactNode, type Ref } from "react";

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
import { StateWord } from "../../ui/state-word";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { TaskOutcomeLine, useHolderMood, useTaskLife } from "../board/TaskLine";
import { sheetFacts } from "../board/taskLife.logic";
import { ChangeCardExpanded, WorkPath } from "../process/ChangeCard";
import { ProcessLine } from "../process/ProcessLine";
import { ReviewSection, useReviewFold } from "../review/ZeropsReviewSurface";
import { SheetBarPresses, useSheetBar } from "../review/SheetBar";
import {
  useReviewWide,
  WorkCardSheet,
  WorkSheetHistory,
  WorkSheetReveal,
} from "../review/WorkSheet";
import { WorkSheetFacts } from "../review/WorkSheetFacts";
import { ZeropsChangeReview } from "../review/ZeropsChangeReview";
import { TaskBrief } from "../TaskBrief";
import type { BoardFace } from "~/zerops/useBoardTasks";
import type { BoardVerbs, BoardView } from "./boardView";
import { faceOfRow, holderName, TaskLead, VerbPress } from "./BoardList";
import { useTaskSheetWork } from "./useTaskSheetWork";
import { useAppBoard } from "./ProjectAutomation";
import type { RowPress } from "./projectAutomation.logic";
import type {
  BoardNeed,
  BoardRow,
  BoardTaskRef,
  HandMate,
} from "@t3tools/client-runtime/data/projections/work";
import {
  brokenWords,
  refLead,
  taskVerbs,
  TAKEN_TASK_PRESSES,
  taskSheetChange,
  type TaskVerb,
  type WordsPress,
} from "./taskBoard.logic";

const RESTS: RowPress = { kind: "idle" };
const WHAT_CHANGED = PROCESS_PRESS_WORDS.whatChanged.label;
const READING: WordsPress = { kind: "reading" };

/** The work's steps, where its host knows them: the same steps its card in the chat draws. */
export interface TaskSheetWork {
  /** Its card's moment where its page holds the card; none before (`useTaskSheetWork`). */
  readonly process: ProcessInput | undefined;
  /** Who builds it, as its path's tips name them: its Mate, else whichever takes it. */
  readonly mate: ProcessMate;
  /** Its application's name, as its card's stops say it. */
  readonly app: string;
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
  readonly work: TaskSheetWork;
}) {
  const { verbs } = board;
  const wide = useReviewWide();
  const face = faceOfRow(row, board);
  const words = verbs?.wordsOf(row.id) ?? READING;
  // Its words' own fields say where their save stands; the foot says nothing of it meanwhile.
  const press = words.kind === "editing" ? RESTS : (verbs?.pressOf(row.id) ?? RESTS);
  const offer = verbs?.offerOf(row.id);
  const can = taskVerbs({ row, offer, press });
  // Its ··· Hand to…: the Mates it may go to, open in its card until one is picked or it closes.
  const [handing, setHanding] = useState(false);
  const { life, holder } = useTaskLife(row, face, null);
  const asker = holder ?? "Its Mate";
  const question = row.asks === null ? null : row.question;
  const editing = words.kind === "editing" && verbs !== undefined && offer?.words === "edit";
  const draft = useWordsDraft(row, editing);
  const changed = useReviewFold(true);
  // Nobody has it yet: its brief is what it says, open.
  const briefFold = useReviewFold(row.holder === null);
  const historyFold = useReviewFold();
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
  // In the Board's panel they stand in its foot bar (`SheetBarPresses`); its refusal stays here.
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
  const handCard =
    !handing || verbs === undefined || can.handTo.length === 0 ? null : (
      <HandTo
        faceOf={board.faceOf}
        its={row.change?.work === undefined ? "this task" : row.change.said}
        mates={can.handTo}
        onCancel={() => {
          setHanding(false);
        }}
        onHand={(mateProjectId) => {
          setHanding(false);
          verbs.onHand(row.id, mateProjectId);
        }}
        rows={rows}
      />
    );
  // What waits on the reader, before any other way to act: the Mates Hand to… offers once opened,
  // its Mate's question, why it failed, a need that broke.
  const waiting =
    handCard !== null ? (
      handCard
    ) : question !== null ? (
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
          <span className="text-foreground">{`It came from outside the team: ${row.origin.full}.`}</span>{" "}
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
  const process = work.process?.process === "work" ? work.process : undefined;
  const crew = process?.crew;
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
          ...(can.handTo.length > 0
            ? [{ label: "Hand to…", onPress: () => setHanding(true) }]
            : []),
          ...(can.top
            ? [{ label: "Move to the top of Backlog", onPress: () => verbs.onTop(row.id) }]
            : []),
          ...(can.stop
            ? [{ label: "Stop…", destructive: true, onPress: () => verbs.onAsk(row.id) }]
            : []),
        ];
  // Under its path: how it ended, else its named state as its row says it, else where it stands
  // where the path does not say it; then its facts.
  const note = (
    <div className="grid min-w-0 gap-2">
      {life.outcome !== null ? (
        <TaskOutcomeLine outcome={life.outcome} />
      ) : row.view?.word != null && row.state?.s !== "runFailed" ? (
        // A failed run's why stands in its card above; here it says only that it failed.
        // Its named state, in the words and ink its row says it (`BoardRow.view`).
        <Text render={<p />} variant="description">
          <StateWord pulse={row.view.pulse} tone={row.view.tone}>
            {row.view.word}
          </StateWord>
        </Text>
      ) : life.phase === 0 || row.status === "failed" ? (
        <Text render={<p />} variant={row.status === "failed" ? "error" : "description"}>
          {life.words}
        </Text>
      ) : row.answered ? (
        // In progress says nobody works on it: its Mate replied, and Mark done waits.
        <Text render={<p />} variant="description">
          {life.fact}
        </Text>
      ) : null}
      <div className="flex min-w-0 items-center gap-2.5">
        <TaskSheetFacts board={board} crew={crew} row={row} />
      </div>
    </div>
  );
  // Its card's line, grown into its steps where its host knows them; else what waits on the
  // reader and its presses, each coming and going on its own, 12 px apart.
  const now = untaken ? (
    <div className="grid min-w-0 gap-3 pt-2">
      {related}
      {waiting}
      {presses}
    </div>
  ) : waiting === null && presses === null ? null : (
    <div className="grid min-w-0">
      <WorkSheetReveal>
        {waiting === null ? null : <div className="pt-3">{waiting}</div>}
      </WorkSheetReveal>
      <WorkSheetReveal>
        {presses === null ? null : <div className="pt-3">{presses}</div>}
      </WorkSheetReveal>
    </div>
  );
  const card =
    process !== undefined ? (
      <ChangeCardExpanded
        facts={{ number: undefined, app: work.app, production: undefined }}
        note={note}
        number={undefined}
        onPress={work.onPress ?? NO_PRESS}
        process={process}
        reader={work.reader}
        steps={(run, yours) => (
          <ProcessLine
            nowMs={work.reader.now}
            onPress={work.onPress}
            process={process}
            reader={work.reader}
            run={run}
            yours={yours}
          />
        )}
        waits={life.yours}
      />
    ) : (
      // No steps known: the card's path, lit once a Mate has it, then what waits and its presses.
      <>
        <WorkPath
          app={work.app}
          at={life.at < 0 ? null : 0}
          failed={life.tone === "danger"}
          mate={work.mate}
          pulse={life.pulse}
          reader={work.reader}
          waits={life.yours}
        />
        {note}
        {now}
      </>
    );
  return (
    <WorkCardSheet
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
              draft.keys(event, () => verbs.onWordsClose(), save);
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
export function TaskFolds({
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
export function LiveTaskSheet(props: Omit<ComponentProps<typeof TaskSheet>, "work">) {
  const work = useTaskSheetWork(props.row, faceOfRow(props.row, props.board), props.board.appId);
  return <TaskSheet {...props} work={work} />;
}

/** A change in Mate, as the sheet it is: its repository and number. */
export interface BoardChangeRef {
  readonly repo: string;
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
      changeSheet={(change) => (
        <ZeropsChangeReview
          target={{
            kind: "change",
            groupId,
            repository: change.repo,
            number: change.number,
            builtMs: change.builtMs,
          }}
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
}: {
  readonly board: BoardView;
  readonly taskId: string;
  readonly changeSheet?: ChangeSheet | undefined;
}) {
  const view: BoardView = { ...board, selected: taskId };
  const rows = boardRowsById(view.read.state === "known" ? view.read.board : null);
  const row = rows.get(taskId);
  if (row !== undefined)
    return (
      <TaskWorkSheet board={view} changeSheet={changeSheet} key={row.id} row={row} rows={rows} />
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

/**
 * A task's facts under its sheet's stops (`WorkSheetFacts`), while no Draft holds its work. Its
 * Mate's face wears the mood the reader's menu draws it in.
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
  // In the Board's panel they stand in its foot bar, whose ··· holds what ends the work.
  const bar = useSheetBar();
  const own = verbs !== undefined && (primary !== null || edit !== null);
  if (!own) return press.kind === "idle" ? null : <PressWords press={press} />;
  const lead =
    verbs === undefined || primary === null ? null : (
      <VerbPress board={board} row={row} variant="primary" verb={primary} verbs={verbs} />
    );
  if (bar)
    return (
      <>
        <SheetBarPresses at="secondary">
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
          {edit}
        </SheetBarPresses>
        <SheetBarPresses>{lead}</SheetBarPresses>
        <PressWords press={press} />
      </>
    );
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {lead}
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

/** Whose a Mate Hand to… lists is: automated, the reader's, or its owner's by name. */
const whose = (mate: HandMate) =>
  mate.automated
    ? "automated"
    : mate.yours
      ? "yours"
      : mate.owner === undefined
        ? "a person's own"
        : `${mate.owner}'s`;

/** A Mate the reader's Hand to… lists is busy on the task it holds, else free. */
const BUSY: ReadonlySet<string> = new Set(["starting", "working", "waiting", "taken", "stopping"]);

/**
 * Hand to…: the application's Mates the task may go to, each with whose it is and what it does now;
 * a press hands it to that Mate, and who asked stays the same.
 */
function HandTo({
  faceOf,
  its,
  mates,
  rows,
  onHand,
  onCancel,
}: {
  readonly faceOf: ((projectId: string) => BoardFace | undefined) | undefined;
  /** What it hands, as its head names it: "#25" for a task with its change, else "this task". */
  readonly its: string;
  readonly mates: ReadonlyArray<HandMate>;
  readonly rows: ReadonlyMap<string, BoardRow>;
  readonly onHand: (mateProjectId: string) => void;
  readonly onCancel: () => void;
}) {
  const doing = (projectId: string) => {
    for (const each of rows.values())
      if (each.holder?.projectId === projectId && BUSY.has(each.status))
        return `on “${each.title}”`;
    return "free";
  };
  return (
    <Card size="sm" variant="wash">
      <Text render={<p />} variant="description">
        <span className="font-medium text-foreground">{`Hand ${its} to…`}</span> The Mate you pick
        takes it on; who asked stays the same.
      </Text>
      <ul className="m-0 grid min-w-0 list-none gap-0.5 p-0">
        {mates.map((mate) => {
          const face = faceOf?.(mate.projectId);
          return (
            <li className="min-w-0" key={mate.projectId}>
              <Button
                className="w-full min-w-0 justify-start"
                onClick={() => {
                  onHand(mate.projectId);
                }}
                size="lg"
                variant="ghost"
              >
                <TaskLead
                  face={face}
                  lead={{ kind: "mate", projectId: mate.projectId, state: "idle" }}
                  size={20}
                />
                <span className="shrink-0 text-foreground">{face?.name ?? "A Mate"}</span>
                <span className="min-w-0 truncate">
                  <Text variant="meta">
                    {whose(mate)} · {doing(mate.projectId)}
                  </Text>
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="flex justify-end">
        <Button onClick={onCancel} size="sm" variant="ghost">
          Cancel
        </Button>
      </div>
    </Card>
  );
}
