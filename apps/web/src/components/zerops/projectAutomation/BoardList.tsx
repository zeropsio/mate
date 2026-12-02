/**
 * The Board's rows, on its page. One box first, of what waits on the reader: its Mates' questions,
 * the changes that ask them, and the next release. Under it the lanes, plain, each led by its
 * heading. Every row is two lines — its title, and one quiet line under it (`rowLine`,
 * `changeLine`): who, its change's number, where it stands — led by who has it wearing its state,
 * else its own mark (`rowLead`). In the box the row is the press, ended by a chevron, and the box's
 * head holds the one press that reviews its changes (`waitingHead`). In a lane a row ends with its
 * age, and its press (Take, Mark done) shows there where the row is pointed at or focused, and on
 * a touch screen always. The keyboard walks every row (↑ ↓ or j k): Enter opens a task's panel, a
 * change's review, the release's review.
 */
import { displayChangeTitle, SEND_TAKEN_LABEL, waitingHead } from "@t3tools/client-runtime/zerops";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import { REVIEW_ALL_LABEL } from "~/zerops/reviewQueue.logic";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { BoardFace } from "~/zerops/useBoardTasks";
import { cn } from "~/lib/utils";

import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { Failure } from "../../ui/failure";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { MateFace } from "../primitives";
import { TaskGlyph } from "../board/TaskGlyph";
import { boardReleaseRow } from "../system/NextRelease.logic";
import { useRowMotion } from "./useRowMotion";
import type { BoardChangesView, BoardVerbs, BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import {
  NO_TASKS_WORDS,
  activeTask,
  boardLanes,
  changeLine,
  rowLead,
  rowLine,
  taskVerbs,
  type BoardChangeItem,
  type BoardItem,
  type BoardRow,
  type BoardStages,
  type Lane,
  type LinePart,
  type RowLead,
  type TaskVerb,
  TAKEN_TASK_PRESSES,
} from "./taskBoard.logic";

const RESTS: RowPress = { kind: "idle" };

/** The Mate that has a task, wearing its state, or the task's own mark, in a lead of `size`. */
export function TaskLead({
  lead,
  face,
  size = 24,
}: {
  readonly lead: RowLead;
  readonly face: BoardFace | undefined;
  readonly size?: 20 | 24;
}) {
  if (lead.kind === "glyph") return <TaskGlyph glyph={lead.glyph} />;
  return (
    <MateFace shape={face?.shape} size={size} state={lead.state} tint={face?.tint ?? "slate"} />
  );
}

/** The face of whoever has a task: a pool Mate's from the pool, else a person's own Mate's. */
export function faceOfRow(
  row: Pick<BoardRow, "holder">,
  board: Pick<BoardView, "faceOf">,
): BoardFace | undefined {
  const projectId = row.holder?.projectId;
  return projectId === undefined ? undefined : board.faceOf?.(projectId);
}

/** The name a task's Mate goes by: its face's, else what HQ named it. */
export function holderName(row: Pick<BoardRow, "holder">, face: BoardFace | undefined) {
  return row.holder?.kind === "pool" ? (face?.name ?? row.holder.name) : (row.holder?.mate ?? null);
}

/**
 * A row's line under its title: its parts one after another, each state in its own ink; its crew's
 * word a press where `onOpenCrew` leads there. The keyboard reaches that crew from the task's
 * panel, so the press is no stop of the Board's list.
 */
function LineWords({
  parts,
  wraps = false,
  onOpenCrew,
}: {
  readonly parts: ReadonlyArray<LinePart>;
  /** A question runs to two lines; every other line is cut to one. */
  readonly wraps?: boolean | undefined;
  readonly onOpenCrew?: (() => void) | undefined;
}) {
  return (
    <span
      className={wraps === true ? QUESTION : META}
      role={parts.some((part) => part.tone === "failed") ? "alert" : undefined}
    >
      {parts.map((part, at) => (
        <Fragment key={part.text}>
          {at === 0 ? null : " · "}
          {part.crew === true && onOpenCrew !== undefined ? (
            <InlineButton
              onClick={(event) => {
                // The crew's word opens the crew; the rest of the row opens the task.
                event.stopPropagation();
                onOpenCrew();
              }}
              tabIndex={-1}
              tone="muted"
            >
              {part.text}
            </InlineButton>
          ) : (
            <span
              className={cn(
                part.tone === "attention" && "text-status-attention-text",
                part.tone === "failed" && "text-status-failed-text",
              )}
            >
              {part.text}
            </span>
          )}
        </Fragment>
      ))}
    </span>
  );
}

/** The way to a taken task's crew, its Mate's Crew tab, for a reader that Mate opens for; else none. */
export function crewPress(
  row: Pick<BoardRow, "crew">,
  board: Pick<BoardView, "onOpenCrew">,
): (() => void) | undefined {
  const { crew } = row;
  const open = board.onOpenCrew;
  if (crew === null || !crew.opens || open === undefined) return undefined;
  return () => {
    open(crew.projectId);
  };
}

/** How long ago, at a row's end while no press is due there. */
function Age({ age }: { readonly age: string }) {
  return age === "" ? null : <span className={AGE}>{age}</span>;
}

/**
 * **Take**: into the reader's one Mate in the application at once; where they have several, a
 * choice of which, each by its name.
 */
function TakePress({
  verbs,
  row,
  size,
  variant,
}: {
  readonly verbs: BoardVerbs;
  readonly row: BoardRow;
  readonly size: "sm" | "md";
  readonly variant: "primary" | "secondary";
}) {
  const into = verbs.offerOf(row.id)?.takeInto ?? [];
  const mates = into.map((projectId) => ({ projectId, name: verbs.mateName(projectId) }));
  const [only] = mates;
  if (mates.length === 1 && only !== undefined)
    return (
      <Button
        aria-label={`Take “${row.title}” into ${only.name}`}
        onClick={() => {
          verbs.onTake(row.id, only.projectId);
        }}
        size={size}
        variant={variant}
      >
        Take
      </Button>
    );
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label={`Take “${row.title}” into…`} size={size} variant={variant} />}
      >
        Take
        <ChevronDownIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end" width="sm">
        <MenuGroup>
          <MenuGroupLabel>Take it into</MenuGroupLabel>
          {mates.map((mate) => (
            <MenuItem
              key={mate.projectId}
              onClick={() => {
                verbs.onTake(row.id, mate.projectId);
              }}
            >
              {mate.name}
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

/**
 * **Drop the need**: a held task's one need that broke, dropped at once; where several broke, a
 * choice of which, each by the task it names.
 */
function DropNeedPress({
  verbs,
  row,
  size,
  variant,
}: {
  readonly verbs: BoardVerbs;
  readonly row: BoardRow;
  readonly size: "sm" | "md";
  readonly variant: "primary" | "secondary";
}) {
  const [only] = row.broken;
  if (row.broken.length === 1 && only !== undefined)
    return (
      <Button
        aria-label={`Drop what “${row.title}” waits for`}
        onClick={() => {
          verbs.onDropNeed(row.id, only.taskId);
        }}
        size={size}
        variant={variant}
      >
        Drop the need
      </Button>
    );
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={`Drop what “${row.title}” waits for…`}
            size={size}
            variant={variant}
          />
        }
      >
        Drop the need
        <ChevronDownIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end" width="sm">
        <MenuGroup>
          <MenuGroupLabel>Stop waiting for</MenuGroupLabel>
          {row.broken.map((need) => (
            <MenuItem
              key={need.taskId}
              onClick={() => {
                verbs.onDropNeed(row.id, need.taskId);
              }}
            >
              {need.title ?? "A task that ended"}
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

/** A press that opens a page in Mate by its in-app path: its address is a link's, its press goes in place. */
export function OpenPress({
  href,
  label,
  onOpen,
  size,
  variant,
}: {
  readonly href: string;
  readonly label: string;
  readonly onOpen: (route: string) => void;
  readonly size: "sm" | "md";
  readonly variant: "primary" | "secondary";
}) {
  return (
    <Button
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        onOpen(href);
      }}
      render={<a href={href} />}
      size={size}
      variant={variant}
    >
      {label}
    </Button>
  );
}

/** One of the reader's presses on a task, as its row and its panel draw it. */
export function VerbPress({
  verb,
  row,
  board,
  verbs,
  size = "sm",
  variant,
}: {
  readonly verb: TaskVerb;
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly verbs: BoardVerbs;
  readonly size?: "sm" | "md";
  readonly variant: "primary" | "secondary";
}) {
  switch (verb) {
    case "open":
      return (
        <Button
          onClick={() => {
            verbs.onOpenTaken(row.id);
          }}
          size={size}
          variant={variant}
        >
          {SEND_TAKEN_LABEL}
        </Button>
      );
    case "drop":
      return <DropNeedPress row={row} size={size} variant={variant} verbs={verbs} />;
    case "take":
      return <TakePress row={row} size={size} variant={variant} verbs={verbs} />;
    case "done":
      return (
        <Button
          onClick={() => {
            verbs.onDone(row.id);
          }}
          size={size}
          variant={variant}
        >
          {TAKEN_TASK_PRESSES.done}
        </Button>
      );
    case "review": {
      const { change } = row;
      if (change === null) return null;
      return change.external ? (
        <Button
          render={<a href={change.href} rel="noreferrer" target="_blank" />}
          size={size}
          variant={variant}
        >
          Review
        </Button>
      ) : (
        <OpenPress
          href={change.href}
          label="Review"
          onOpen={board.onOpen}
          size={size}
          variant={variant}
        />
      );
    }
    case "answer":
      // Answered on the Board: its panel, its field focused; else in its conversation.
      return row.answeredHere && board.onPick !== undefined ? (
        <Button
          onClick={() => {
            board.onPick?.(row.id, true);
          }}
          size={size}
          variant={variant}
        >
          Answer
        </Button>
      ) : row.route === null ? null : (
        <OpenPress
          href={row.route}
          label="Answer"
          onOpen={board.onOpen}
          size={size}
          variant={variant}
        />
      );
  }
}

/** What a row is to the keyboard: an option of the Board's list, its stop while `tabIndex` is 0. */
interface RowOption {
  readonly tabIndex: 0 | -1;
  readonly onFocus: () => void;
}

/**
 * One row of the Board: a press across it — which opens what the row is, `onOpen` — and at its end
 * what `end` holds: the reader's press, or the row's age.
 */
function BoardItemRow({
  rowKey,
  lead,
  title,
  line,
  wraps,
  end,
  onOpen,
  picked = false,
  option,
  task,
  state,
  onOpenCrew,
}: {
  /** The key the keyboard finds the row by. */
  readonly rowKey: string;
  readonly lead: ReactNode;
  readonly title: string;
  readonly line: ReadonlyArray<LinePart>;
  readonly wraps?: boolean | undefined;
  /** Opens the crew its line names (`LinePart.crew`); absent: its words only. */
  readonly onOpenCrew?: (() => void) | undefined;
  readonly end: ReactNode;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly picked?: boolean;
  readonly option: RowOption;
  /** The task it is, for its panel to hand the keyboard back to it. */
  readonly task?: string | undefined;
  readonly state?: string | undefined;
}) {
  return (
    <li
      className={ROW}
      data-state={state}
      data-zerops-row={rowKey}
      data-zerops-task={task}
      role="none"
    >
      <Row
        aria-selected={picked}
        className={PRESS}
        columns
        data-picked={picked ? "" : undefined}
        data-press=""
        onClick={(event: MouseEvent<HTMLElement>) => {
          if (onOpen === undefined) return;
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          onOpen(event.currentTarget);
        }}
        onFocus={option.onFocus}
        picked={picked}
        pressable={onOpen !== undefined}
        render={<div />}
        role="option"
        tabIndex={option.tabIndex}
      >
        <span className={LEAD}>{lead}</span>
        <span className={TEXT}>
          <span className={TITLE}>{title}</span>
          <LineWords onOpenCrew={onOpenCrew} parts={line} wraps={wraps} />
        </span>
      </Row>
      {end === null ? null : <span className={SEAT}>{end}</span>}
    </li>
  );
}

/**
 * A row's end in a lane: its age at rest, and the reader's press (Take, Mark done) in its place
 * where the row is pointed at or holds the focus, and on a touch screen, which points at nothing.
 */
function LaneEnd({ age, press }: { readonly age: string; readonly press: ReactNode }) {
  if (press === null) return <Age age={age} />;
  return (
    <span className="grid justify-items-end *:col-start-1 *:row-start-1">
      <span className={HIDES_ON_POINT}>
        <Age age={age} />
      </span>
      <span className={SHOWS_ON_POINT}>{press}</span>
    </span>
  );
}

/** The presses a lane row offers on point: Take and Mark done; anything else is the box's. */
const LANE_VERBS: ReadonlySet<TaskVerb> = new Set(["take", "done"]);

/** One task of the Board, in the box (its press always shown) or in its lane. */
function TaskItem({
  row,
  board,
  inBox,
  option,
  stages,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly inBox: boolean;
  readonly option: RowOption;
  readonly stages: BoardStages | undefined;
}) {
  const { verbs } = board;
  const face = faceOfRow(row, board);
  const press = verbs?.pressOf(row.id) ?? RESTS;
  const { primary } = taskVerbs({
    row,
    offer: verbs?.offerOf(row.id),
    press,
    stranded: verbs?.strandedOf(row.id) === true,
  });
  const picked = row.id === board.selected;
  const verb =
    verbs === undefined || primary === null ? null : (
      <VerbPress board={board} row={row} variant="secondary" verb={primary} verbs={verbs} />
    );
  // Picked, its panel's foot holds the press: one press for one act, the row's room kept.
  const shown = picked ? null : verb;
  const pick = board.onPick;
  // In the box the row is the press, opening the task's panel, whose foot holds its verb.
  const end =
    inBox && pick !== undefined ? (
      CHEVRON
    ) : inBox || primary === "open" ? (
      <span aria-hidden={picked ? true : undefined} className={cn(picked && "invisible")}>
        {verb ?? <Age age={row.age} />}
      </span>
    ) : (
      <LaneEnd age={row.age} press={primary !== null && LANE_VERBS.has(primary) ? shown : null} />
    );
  return (
    <BoardItemRow
      end={end}
      lead={<TaskLead face={face} lead={rowLead(row)} />}
      line={rowLine(row, press, holderName(row, face), stages)}
      onOpenCrew={crewPress(row, board)}
      onOpen={
        pick === undefined
          ? undefined
          : () => {
              pick(row.id);
            }
      }
      option={option}
      picked={picked}
      rowKey={row.id}
      state={`${row.lane}:${row.status}`}
      task={row.id}
      title={row.title}
      wraps={row.lane === "waiting" && row.question !== null}
    />
  );
}

/**
 * A change on the Board, one row with the task it became where the Board holds it: titled by the
 * task, led by the Mate that made it, with its number and standing. In the box it ends with the
 * reader's press; where the move is someone else's, its line says whose and it ends with
 * its age. Pressing the row opens the change's review.
 */
function ChangeItem({
  item,
  board,
  changes,
  option,
}: {
  readonly item: BoardChangeItem;
  readonly board: BoardView;
  readonly changes: BoardChangesView;
  readonly option: RowOption;
}) {
  const { change, task } = item;
  const { pull } = change;
  const mate = changes.mateOf(pull.mateProjectId);
  const open = (from: HTMLElement) => {
    changes.onOpenChange(pull, from);
  };
  return (
    <BoardItemRow
      // In the box, where it asks the reader, the row is the press: its chevron says so.
      end={change.button === undefined ? <Age age={task?.age ?? item.age ?? ""} /> : CHEVRON}
      lead={<MateFace shape={mate?.shape} size={24} state="idle" tint={mate?.tint ?? "slate"} />}
      line={changeLine(change, item.stage)}
      onOpen={open}
      option={option}
      picked={task !== null && task.id === board.selected}
      rowKey={item.key}
      state={`change:${String(pull.number)}`}
      task={task?.id}
      title={task?.title ?? displayChangeTitle(pull)}
    />
  );
}

/** The next release, the box's last row: what it carries (`boardReleaseRow`); the row opens it. */
function ReleaseItem({
  release,
  option,
}: {
  readonly release: NonNullable<BoardView["release"]>;
  readonly option: RowOption;
}) {
  const row = boardReleaseRow(release);
  if (row === null) return null;
  return (
    <BoardItemRow
      end={CHEVRON}
      lead={<TaskGlyph glyph="release" />}
      line={row.line}
      onOpen={release.release.onReview}
      option={option}
      rowKey={RELEASE_KEY}
      state="release"
      title={row.title}
    />
  );
}

/** Rows held while the Board reads: as many as navigation says will land, at a row's height. */
function Placeholders({ count }: { readonly count: number }) {
  return (
    <ul aria-hidden="true" className={ROWS}>
      {Array.from({ length: count }, (_, at) => (
        <li className={ROW} key={at}>
          <Row className={PRESS} columns>
            <span className={LEAD}>
              <Skeleton className="size-5" surface="card" />
            </span>
            <span className={cn(TEXT, "gap-2 py-0.5")}>
              <Skeleton className="h-3.5 w-1/2" surface="card" />
              <Skeleton className="h-3 w-1/3" surface="card" />
            </span>
          </Row>
        </li>
      ))}
    </ul>
  );
}

/** The Board's read failed: HQ's words, and the way to read again. */
function ReadFailed({ board, words }: { readonly board: BoardView; readonly words: string }) {
  return (
    <div className={LINE}>
      <Failure cause={words} className="min-w-0 flex-1" role="alert" size="line" />
      <Button onClick={board.onReadAgain} size="sm" variant="ghost">
        Try again
      </Button>
    </div>
  );
}

/** A lane's name and its count, or what its count says ("3 this week"). */
export function LaneHeading({
  id,
  name,
  count,
  action,
}: {
  readonly id?: string | undefined;
  readonly name: ReactNode;
  readonly count?: string | number | undefined;
  /** Its one action, at the end of its line (the sources' *Add*). */
  readonly action?: ReactNode;
}) {
  return (
    <div className={LANE_HEADING}>
      <SectionHeader action={action} count={count} id={id} level={3} size="panel" title={name} />
    </div>
  );
}

/**
 * The Board's box and its lanes. The box holds what waits on the reader — its Mates' questions,
 * the changes that ask them, the next release — counted in its heading, and stands only while
 * something does. Each lane follows, led by its heading; On main says what its rows have in
 * common, Merged why it is the last lane; an ended lane shows its latest few until the rest are
 * asked for, in place. The keyboard walks every row across the box and the lanes with ↑ ↓ or j k
 * and opens one with Enter or Space (`activeTask`).
 */
export function BoardLanes({
  board,
  changes,
}: {
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
}) {
  const { read } = board;
  // The ended lanes opened past their latest few.
  const [opened, setOpened] = useState<ReadonlySet<Lane>>(() => new Set());
  // The row the keyboard stands on: the task picked, else the one focused last, else the first.
  const [cursor, setCursor] = useState<string | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const ids = useId();
  const keys = useRef<{
    readonly shown: ReadonlyArray<string>;
    readonly stop: string | null;
  }>({ shown: [], stop: null });
  useRowMotion(list, read.state === "known");
  const selected = board.selected ?? null;
  const onPick = board.onPick;
  // A task opened by a press is where the keyboard stands from then on; one the address opened,
  // until it moves.
  const view: BoardView =
    onPick === undefined
      ? board
      : {
          ...board,
          onPick: (taskId, answer) => {
            setCursor(taskId);
            onPick(taskId, answer);
          },
        };
  const { box, lanes } = boardLanes(read, changes?.sections, opened, undefined, changes?.stages);
  const release =
    board.release !== undefined && boardReleaseRow(board.release) !== null
      ? board.release
      : undefined;
  const keyOf = (item: BoardItem) => item.key;
  const shown = [
    ...box.items.map(keyOf),
    ...(release === undefined ? [] : [RELEASE_KEY]),
    ...lanes.flatMap((lane) => lane.items.map(keyOf)),
  ];
  const stop = activeTask(shown, cursor, selected);
  useLayoutEffect(() => {
    keys.current = { shown, stop };
  });
  // The page's keys work as soon as it shows, wherever the focus is, unless a field types them or
  // a dialog or a menu stands over the page. Enter presses the row the keyboard stands on.
  useEffect(() => {
    const press = (key: string) =>
      list.current?.querySelector<HTMLElement>(
        `[data-zerops-row="${CSS.escape(key)}"] [role=option]`,
      );
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const step =
        event.key === "ArrowDown" || event.key === "j"
          ? 1
          : event.key === "ArrowUp" || event.key === "k"
            ? -1
            : 0;
      const open = event.key === "Enter" || event.key === " ";
      if (step === 0 && !open) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(TYPED) != null) return;
      // Enter and Space on a press are that press's own.
      if (open && target?.closest(PRESSED) != null && target.getAttribute("role") !== "option")
        return;
      if (document.querySelector(OVER) !== null) return;
      const { shown, stop } = keys.current;
      if (stop === null) return;
      event.preventDefault();
      if (open) {
        press(stop)?.click();
        return;
      }
      const next = activeTask(shown, stop, null, step);
      if (next === null) return;
      setCursor(next);
      press(next)?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  const optionOf = (key: string): RowOption => ({
    tabIndex: key === stop ? 0 : -1,
    onFocus: () => {
      setCursor(key);
    },
  });
  const itemRow = (item: BoardItem, inBox: boolean) =>
    item.kind === "task" ? (
      <TaskItem
        board={view}
        inBox={inBox}
        key={item.key}
        option={optionOf(item.key)}
        row={item.row}
        stages={changes?.stages}
      />
    ) : changes === undefined ? null : (
      <ChangeItem
        board={view}
        changes={changes}
        item={item}
        key={item.key}
        option={optionOf(item.key)}
      />
    );
  const waits = box.items.length + (release === undefined ? 0 : 1);
  // The box's changes that wait for the reader's review, for the one press that walks them all.
  const reviewed = box.items.flatMap((item) =>
    item.kind === "change" && item.change.button !== undefined ? [item.change.pull] : [],
  );
  const onReviewAll = changes?.onReviewAll;
  const boxHeading = `${ids}-box`;
  // The box's head: how many things wait for the reader, and the one press that reviews its
  // changes (`waitingHead`): a question or the release opens from its own row.
  const head = waitingHead([
    ...box.items.map((item) => ({
      kind: item.kind === "change" ? ("change" as const) : ("other" as const),
      asks: true,
      busy: false,
    })),
    ...(release === undefined ? [] : [{ kind: "other" as const, asks: true, busy: false }]),
  ]);
  const [onlyChange] = reviewed;
  const boxPress =
    head.press === "review-all" && onReviewAll !== undefined ? (
      <Button
        onClick={(event) => {
          onReviewAll(reviewed, event.currentTarget);
        }}
        size="sm"
        variant="primary"
      >
        {REVIEW_ALL_LABEL}
      </Button>
    ) : head.press === "review" && onlyChange !== undefined && changes !== undefined ? (
      <Button
        onClick={(event) => {
          changes.onOpenChange(onlyChange, event.currentTarget);
        }}
        size="sm"
        variant="primary"
      >
        Review
      </Button>
    ) : null;
  if (waits === 0 && box.placeholders === 0 && lanes.length === 0) {
    if (read.state === "known") return <NoTasks />;
    if (read.state !== "failed") return null;
  }
  return (
    <div className={LANES_CLASS} data-zerops-surface="project-automation-board" ref={list}>
      {read.state === "failed" ? <ReadFailed board={board} words={read.words} /> : null}
      {changes?.failure === undefined ? null : (
        <div className={LINE}>
          <Failure cause={changes.failure} role="alert" size="line" />
        </div>
      )}
      {waits === 0 && box.placeholders === 0 ? null : (
        // What waits on the reader: the Board's one box.
        <Card data-zerops-surface="board-box" size="rows">
          <section aria-labelledby={boxHeading}>
            <div className={BOX_HEADING}>
              {waits === 0 ? (
                <Skeleton className="my-1 h-3.5 w-36" surface="card" />
              ) : (
                <Text id={boxHeading} render={<h3 />} truncate variant="heading">
                  {head.words}
                </Text>
              )}
              {boxPress}
            </div>
            <ul aria-labelledby={boxHeading} className={ROWS} role="listbox">
              {box.items.map((item) => itemRow(item, true))}
              {release === undefined ? null : (
                <ReleaseItem option={optionOf(RELEASE_KEY)} release={release} />
              )}
            </ul>
            {box.placeholders > 0 ? <Placeholders count={box.placeholders} /> : null}
          </section>
        </Card>
      )}
      {lanes.map((lane) => {
        const heading = `${ids}-${lane.id}`;
        return (
          <section
            aria-labelledby={heading}
            className={LANE}
            data-zerops-board={lane.name}
            key={lane.id}
          >
            {lane.named ? (
              <LaneHeading count={lane.count} id={heading} name={lane.name} />
            ) : (
              // The merged tasks' lane is named once HQ said where their changes stand: On main,
              // Live or Merged. Until then its heading holds its place unnamed.
              <div aria-hidden="true" className={LANE_HEADING} id={heading}>
                <Skeleton className="my-1 h-3.5 w-28" surface="card" />
              </div>
            )}
            {lane.note !== null && lane.named ? (
              <Text className={NOTE} render={<p />} variant="remark">
                {lane.note}
              </Text>
            ) : null}
            {lane.items.length === 0 ? null : (
              <ul aria-labelledby={heading} className={ROWS} role="listbox">
                {lane.items.map((item) => itemRow(item, false))}
              </ul>
            )}
            {lane.placeholders > 0 ? <Placeholders count={lane.placeholders} /> : null}
            {lane.pendingMore ? <div aria-hidden="true" className={MORE} /> : null}
            {lane.more ? (
              // An ended lane past its latest few: opened in place, its words on the titles' edge
              // in the rows' line ink, so it reads as the list going on rather than a link of its own.
              <Text className={MORE} render={<div />} variant="remark">
                <InlineButton
                  aria-expanded={opened.has(lane.id)}
                  onClick={() => {
                    setOpened((was) => {
                      const next = new Set(was);
                      if (!next.delete(lane.id)) next.add(lane.id);
                      return next;
                    });
                  }}
                  tone="muted"
                >
                  {opened.has(lane.id)
                    ? "Show fewer"
                    : lane.weekly
                      ? `Show ${String(lane.earlier)} earlier`
                      : `Show all ${lane.count ?? ""}`}
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn(
                      "transition-transform duration-150",
                      opened.has(lane.id) && "rotate-180",
                    )}
                  />
                </InlineButton>
              </Text>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/** The end of a row in the box, which the row itself presses: a quiet chevron. */
const CHEVRON = (
  <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" strokeWidth={1.5} />
);

/** The key the keyboard knows the release's row by. */
const RELEASE_KEY = "release";

/**
 * A Board with no task yet, as a group of its own on the lanes' edge, built as the groups at the
 * page's foot are: that it holds none, what a task is for and how one gets here and gets done.
 */
function NoTasks() {
  return (
    <section className={LANE} data-zerops-board={NO_TASKS_WORDS.name}>
      <LaneHeading name={NO_TASKS_WORDS.name} />
      <Text className="m-0 max-w-[76ch] px-3 pt-0.5 pb-2" render={<p />} variant="description">
        {NO_TASKS_WORDS.none}
      </Text>
    </section>
  );
}

/**
 * A lane's rows: one grid whose columns run down it — the lead, the words, the press — every row
 * 2 px from the next, no rule between them: the lane's heading parts the groups.
 */
const ROWS =
  "m-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_auto] gap-y-0.5 p-0 [--row-pad-x:--spacing(3)] [--row-pad-y:--spacing(2.25)]";

/**
 * A row: its press across it, its end over it. It stays lit while its press is pointed at, unless
 * it stands picked.
 */
const ROW =
  "group/task relative col-span-full grid min-w-0 grid-cols-subgrid [&:hover>[data-press]:not([data-picked])]:bg-item-hover";
const PRESS = "row-start-1 items-center";

/** Who has it, or its mark: one 24 px slot, so every title starts on one edge. */
const LEAD = "col-start-1 row-start-1 me-3 grid size-6 place-items-center";

/** The title, and its one line under it. */
const TEXT = "col-start-2 row-start-1 grid min-w-0";
const TITLE =
  "truncate text-body leading-5 font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal";
const META = "truncate text-line leading-4.5 text-muted-foreground tabular-nums";
/** A Mate's question under its task: two lines at most, its words whole where they fit. */
const QUESTION =
  "line-clamp-2 text-line leading-4.5 text-muted-foreground [text-wrap-style:pretty]";

/** The row's end, inside its ground: the reader's press, or its age. */
const SEAT = "z-1 col-start-3 row-start-1 ms-3 me-3 self-center justify-self-end";
const AGE = "block min-w-8 text-end text-line leading-4.5 text-muted-foreground tabular-nums";

/** A lane row's age gives way to its press where the row is pointed at, focused, or touched. */
const HIDES_ON_POINT =
  "group-hover/task:invisible group-focus-within/task:invisible [@media(hover:none)]:invisible";
const SHOWS_ON_POINT =
  "invisible group-hover/task:visible group-focus-within/task:visible [@media(hover:none)]:visible";

/**
 * The box and the lanes: each lane a group 32 px under the last, its heading hugging its rows, so
 * its words stand more than twice as far from the rows above as from its own.
 */
const LANES_CLASS = "relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8";
/** A lane, inset by the box's edge and padding, so its rows stand on the box rows' edges. */
const LANE = "grid min-w-0 px-1.75";
/** A lane's heading on the rows' edge, hugging its first row. */
const LANE_HEADING = "px-3 pb-1";
/** The box's head, inside the box, on the rows' edges: its words, and its one press at the end. */
const BOX_HEADING = "flex min-h-8 items-center justify-between gap-3 px-3 pt-1.5 pb-1";

/** A lane's note under its heading: On main's, Merged's. */
const NOTE = "-mt-0.5 px-3 pb-1.5";

/** An ended lane past its latest few, and its stand-in while read. */
const MORE = "flex min-h-8 items-center ps-12 pe-3 pt-0.5";

/** A line of the Board's: a read that failed. */
const LINE = "flex min-h-10 items-center gap-2 px-3 py-1.5";

/** Where the page's keys are a field's own: what types. */
const TYPED = "input, textarea, select, [contenteditable]:not([contenteditable=false])";
/** Where Enter and Space are a press's own. */
const PRESSED = "button, a[href], summary, [role=button], [role=menuitem], [role=tab]";
/** What stands over the page, open: its keys are its own. */
const OVER = "[role=dialog][data-open], [role=alertdialog][data-open], [role=menu][data-open]";

/** The rows' anatomy, for the Board's other lists (its sources) to stand on the same edges. */
export const BOARD_ROW = {
  rows: ROWS,
  row: ROW,
  lead: LEAD,
  text: TEXT,
  title: TITLE,
  meta: META,
  seat: SEAT,
  lane: LANE,
} as const;
