/**
 * The Board's rows, on its page. One box first, of what waits on the reader: its Mates' questions,
 * the changes that ask them, and their failed release. Under it the lanes, each led by its
 * heading. Every piece of work is one row in one grammar, a task and the Draft it made alike: who
 * holds it now — a Mate's face, a person's avatar, nobody's empty seat (`rowLead`,
 * `ChangeHolder`) — its title, an exceptional status, and a press only where the move is the
 * reader's (`rowLook`). In the box a task's row is
 * the press, ended by a chevron, and the box's head holds the one press that reviews its changes
 * (`waitingHead`). The keyboard walks every row (↑ ↓ or j k): Enter opens a task's panel, a
 * change's review, the release's review.
 */
import type { BoardAsk } from "@t3tools/client-runtime/data";
import { displayChangeTitle, SEND_TAKEN_LABEL, waitingHead } from "@t3tools/client-runtime/zerops";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import { boardAskAnchor } from "~/zerops/projectBoardLocation";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import { REVIEW_ALL_LABEL } from "~/zerops/reviewQueue.logic";
import {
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
import { Collapsible, CollapsiblePanel } from "../../ui/collapsible";
import { Failure } from "../../ui/failure";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { AskAct } from "../AskAct";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { TaskGlyph } from "../board/TaskGlyph";
import { HolderMark, TaskLeadMark, useHolderMood, useTaskLife } from "../board/TaskLine";
import { nextReleaseView } from "../system/NextRelease.logic";
import { WorkEmptyLine } from "../work/WorkEmptyLine";
import { WorkGroupHead } from "../work/WorkGroupHead";
import { useRowMotion } from "./useRowMotion";
import type { BoardChangesView, BoardVerbs, BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import {
  NO_TASKS_WORDS,
  activeTask,
  boardLanes,
  boardQueueWords,
  rowLook,
  taskStage,
  taskVerbs,
  type BoardChangeItem,
  type BoardItem,
  type BoardLaneGroup,
  type BoardPersonFilter,
  type BoardRow,
  type BoardStages,
  type RowLead,
  type RowWord,
  type TaskVerb,
  TAKEN_TASK_PRESSES,
} from "./taskBoard.logic";

const RESTS: RowPress = { kind: "idle" };
const RELEASE_KEY = "release";

/** Who holds a task, the Mate wearing the state its row says (`RowLead`), in a lead of `size`. */
export function TaskLead({
  lead,
  face,
  size = 24,
}: {
  readonly lead: RowLead;
  readonly face: BoardFace | undefined;
  readonly size?: 20 | 24;
}) {
  return (
    <HolderMark
      face={face}
      lead={lead}
      size={size}
      state={lead.kind === "mate" ? lead.state : "idle"}
      words={null}
    />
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

/** A status that needs the reader's attention, or the result of a press. */
function RowStatus({ word }: { readonly word: RowWord }) {
  return (
    <span
      className={cn(
        META,
        word.tone === "attention" && "font-medium text-status-attention-text",
        word.tone === "failed" && "text-status-failed-text",
      )}
      role={word.tone === "failed" ? "alert" : undefined}
    >
      {word.text}
    </span>
  );
}

/**
 * **Take**: into the reader's one Mate in the application at once; where they have several, a
 * choice of which, each by its name.
 */
export function TakePress({
  verbs,
  row,
  size,
  variant,
  label = "Take",
}: {
  readonly verbs: BoardVerbs;
  readonly row: BoardRow;
  readonly size: "xs" | "sm" | "md";
  readonly variant: "primary" | "secondary";
  readonly label?: string;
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
        {label}
      </Button>
    );
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label={`Take “${row.title}” into…`} size={size} variant={variant} />}
      >
        {label}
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
  readonly size: "xs" | "sm" | "md";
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
  readonly size: "xs" | "sm" | "md";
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
  readonly size?: "xs" | "sm" | "md";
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
  }
}

/** What a row is to the keyboard: an option of the Board's list, its stop while `tabIndex` is 0. */
interface RowOption {
  readonly tabIndex: 0 | -1;
  readonly onFocus: () => void;
}

/**
 * One row of the Board, one line: a press across it — which opens what the row is, `onOpen` — its
 * lead, its title and beside it its line (`line`), and at its end what `end` holds: the reader's
 * press, or the row's age. On a phone the line stands under the title.
 */
function BoardItemRow({
  rowKey,
  anchor,
  lead,
  title,
  description,
  line,
  end,
  children,
  onOpen,
  picked = false,
  option,
  task,
  state,
}: {
  /** Keyboard navigation and row motion use the ask key in the box and `BoardItem.key` in a lane. */
  readonly rowKey: string;
  readonly anchor?: string | undefined;
  readonly lead: ReactNode;
  readonly title: string;
  readonly description?: string | undefined;
  readonly line: ReactNode;
  readonly end: ReactNode;
  readonly children?: ReactNode;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly picked?: boolean;
  readonly option: RowOption | undefined;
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
      id={anchor}
      role={option === undefined ? undefined : "none"}
    >
      <Row
        aria-description={description}
        aria-selected={option === undefined ? undefined : picked}
        className={PRESS}
        columns
        data-picked={picked ? "" : undefined}
        data-press=""
        onClick={(event: MouseEvent<HTMLElement>) => {
          if (onOpen === undefined) return;
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          option?.onFocus();
          onOpen(event.currentTarget);
        }}
        onFocus={option?.onFocus}
        picked={picked}
        pressable={onOpen !== undefined}
        render={option === undefined ? <Button variant="bare" /> : undefined}
        role={option === undefined ? undefined : "option"}
        tabIndex={option?.tabIndex}
      >
        <span className={LEAD}>{lead}</span>
        <span className={ONE_LINE}>
          {description === undefined ? (
            <span className={TITLE}>{title}</span>
          ) : (
            <Tooltip>
              <TooltipTrigger render={<span className={TITLE} />}>{title}</TooltipTrigger>
              <TooltipPopup>{description}</TooltipPopup>
            </Tooltip>
          )}
          {line === null ? null : <span className={LINE_SLOT}>{line}</span>}
        </span>
      </Row>
      {end === null ? null : <span className={SEAT}>{end}</span>}
      {children == null ? null : (
        <div className="col-start-2 col-end-4 row-start-2 me-3 mb-2">{children}</div>
      )}
    </li>
  );
}

/** The presses a lane row offers: Take and Mark done; anything else is the box's. */
const LANE_VERBS: ReadonlySet<TaskVerb> = new Set(["take", "done"]);

/**
 * One task of the Board, in the box (its press always shown) or in its lane, in the grammar of
 * every row: who holds it (`rowLead`), its title, its status when needed, and
 * the reader's press where the move is theirs. A task the Board holds with its change merged or
 * ended stands here for both, in the lane of its change.
 */
function TaskItem({
  item,
  rowKey,
  title,
  board,
  inBox,
  option,
  stages,
}: {
  readonly item: Extract<BoardItem, { kind: "task" }>;
  readonly rowKey: string;
  readonly title: string;
  readonly board: BoardView;
  readonly inBox: boolean;
  readonly option: RowOption | undefined;
  readonly stages: BoardStages | undefined;
}) {
  const { row, change } = item;
  const { verbs } = board;
  const face = faceOfRow(row, board);
  const stage = taskStage(row, stages);
  const { life, state, holderWords } = useTaskLife(row, face, null, stage);
  const press = verbs?.pressOf(row.id) ?? RESTS;
  const { primary } = taskVerbs({
    row,
    offer: verbs?.offerOf(row.id),
    press,
    stranded: verbs?.strandedOf(row.id) === true,
  });
  const picked = row.id === board.selected;
  const verb =
    verbs === undefined ||
    primary === null ||
    !(primary === "open" || LANE_VERBS.has(primary)) ? null : (
      <VerbPress board={board} row={row} variant="secondary" verb={primary} verbs={verbs} />
    );
  const pick = board.onPick;
  // Picked, its panel holds the press: one press for one act, the row's room kept. In the box a
  // row with no press of its own is the press, opening the task's panel, whose head holds its verb.
  const boxed = inBox && pick !== undefined && verb === null;
  const end = boxed ? (
    CHEVRON
  ) : verb === null ? null : (
    <span aria-hidden={picked ? true : undefined} className={cn(picked && "invisible")}>
      {verb}
    </span>
  );
  const look = rowLook({
    item: change === undefined ? { kind: "task", life } : { kind: "task", life, change },
    press,
    pressed: boxed || verb !== null,
    age: row.age,
  });
  const queue = inBox ? null : boardQueueWords(row, face?.name);
  const word: RowWord | null =
    look.word ?? (queue === null ? null : { text: queue, tone: "quiet" });
  return (
    <BoardItemRow
      anchor={inBox && option !== undefined ? boardAskAnchor(rowKey) : undefined}
      description={look.said}
      end={end}
      lead={
        <TaskLeadMark
          board="glyph"
          face={face}
          holderWords={holderWords}
          row={row}
          size={24}
          state={state}
        />
      }
      line={word === null ? null : <RowStatus word={word} />}
      onOpen={
        pick === undefined
          ? undefined
          : () => {
              pick(row.id);
            }
      }
      option={option}
      picked={picked}
      rowKey={rowKey}
      state={`${row.lane}:${row.status}`}
      task={row.id}
      title={title}
    >
      {!picked && row.act !== undefined && (inBox || row.act.kind === "conversation") ? (
        <BoardTaskQuestion
          act={row.act}
          asker={holderName(row, face) ?? "Its Mate"}
          asks={row.asks}
          question={row.question}
        />
      ) : null}
    </BoardItemRow>
  );
}

/**
 * A change on the Board in the grammar of every row, one row with the task it became where the
 * Board holds it. It shows who holds it, its status when needed, and its press where the move
 * is the reader's. Pressing the row opens its review.
 */
function ChangeItem({
  item,
  rowKey,
  title,
  board,
  changes,
  option,
  inBox,
}: {
  readonly item: BoardChangeItem;
  readonly inBox: boolean;
  readonly rowKey: string;
  readonly title: string;
  readonly board: BoardView;
  readonly changes: BoardChangesView;
  readonly option: RowOption | undefined;
}) {
  const { change, task } = item;
  const { pull, holder } = change;
  const mate = changes.mateOf(pull.mateProjectId);
  const face: BoardFace | undefined =
    mate === undefined
      ? undefined
      : { name: mate.name, tint: mate.tint ?? "slate", shape: mate.shape };
  const { state } = useHolderMood(holder.kind === "mate" ? pull.mateProjectId : null, face);
  const open = (from: HTMLElement) => {
    changes.onOpenChange(pull, from);
  };
  const look = rowLook({
    item: { kind: "change", change, status: item.stage ?? change.status },
    press: RESTS,
    pressed: change.act !== undefined,
    age: task?.age ?? item.age ?? "",
  });
  const lead: RowLead =
    holder.kind === "mate"
      ? { kind: "mate", projectId: pull.mateProjectId, state: "idle" }
      : holder.kind === "person"
        ? { kind: "person", userId: holder.userId, name: holder.name }
        : holder.words === undefined
          ? { kind: "nobody" }
          : { kind: "nobody", words: holder.words };
  return (
    <BoardItemRow
      anchor={inBox && option !== undefined ? boardAskAnchor(rowKey) : undefined}
      description={look.said}
      end={change.act === undefined ? null : <AskAct act={change.act} onPress={open} />}
      lead={
        <HolderMark
          face={face}
          lead={lead}
          size={24}
          state={state}
          words={
            holder.kind === "mate"
              ? `With ${mate?.name ?? change.who}`
              : holder.kind === "person"
                ? `With ${holder.name}`
                : null
          }
        />
      }
      line={look.word === null ? null : <RowStatus word={look.word} />}
      onOpen={open}
      option={option}
      picked={task !== null && task.id === board.selected}
      rowKey={rowKey}
      state={`change:${String(pull.number)}`}
      task={task?.id}
      title={title}
    />
  );
}

function BoardWorkRow({
  item,
  board,
  changes,
  ask,
  option,
}: {
  readonly item: BoardItem;
  readonly board: BoardView;
  readonly changes: BoardChangesView | undefined;
  readonly ask?: BoardAsk;
  readonly option: RowOption | undefined;
}) {
  const rowKey = ask?.key ?? item.key;
  const inBox = ask !== undefined;
  return item.kind === "task" ? (
    <TaskItem
      board={board}
      inBox={inBox}
      item={item}
      option={option}
      rowKey={rowKey}
      stages={changes?.stages}
      title={ask?.title ?? item.row.title}
    />
  ) : changes === undefined ? null : (
    <ChangeItem
      board={board}
      changes={changes}
      inBox={inBox}
      item={item}
      option={option}
      rowKey={rowKey}
      title={ask?.title ?? item.task?.title ?? displayChangeTitle(item.change.pull)}
    />
  );
}

/** The reader's asks keep their navigation titles as Board details and presses arrive. */
export function BoardWaitingBox({
  box,
  board,
  changes,
  optionOf,
}: {
  readonly box: ReturnType<typeof boardLanes>["box"];
  readonly board: BoardView;
  readonly changes: BoardChangesView | undefined;
  readonly optionOf?: (key: string) => RowOption;
}) {
  const heading = useId();
  const overview = optionOf === undefined;
  const head = waitingHead(
    box.entries.map(({ ask }) => ({
      kind: ask.kind === "change" ? ("change" as const) : ("other" as const),
      asks: true,
      busy: false,
    })),
  );
  const waits = head.count;
  const placeholders = overview ? 0 : box.placeholders;
  if (waits === 0 && placeholders === 0) return null;
  const reviewed = box.entries.flatMap(({ item }) =>
    item?.kind === "change" && item.change.button !== undefined ? [item.change.pull] : [],
  );
  const onReviewAll = changes?.onReviewAll;
  return (
    <Card
      className={cn("@container/board-box", overview && "mt-4")}
      data-zerops-surface={overview ? "card-waits" : "board-box"}
      id={overview ? undefined : "waits-for-you"}
      size="rows"
      tone={overview ? "attention" : undefined}
      variant={overview ? "wash" : undefined}
    >
      <section aria-labelledby={heading}>
        <div className={BOX_HEADING}>
          {waits === 0 ? (
            <Skeleton className="my-1 h-3.5 w-36" surface="card" />
          ) : overview ? (
            <SectionHeader
              count={waits}
              id={heading}
              level={3}
              size="panel"
              title="Waiting on you"
            />
          ) : (
            <Text id={heading} render={<h3 />} truncate variant="heading">
              {head.words}
            </Text>
          )}
          {head.press === "review-all" && reviewed.length >= 2 && onReviewAll !== undefined ? (
            <Button
              onClick={(event) => {
                onReviewAll(reviewed, event.currentTarget);
              }}
              size="sm"
              variant="primary"
            >
              {REVIEW_ALL_LABEL}
            </Button>
          ) : null}
        </div>
        <ul aria-labelledby={heading} className={ROWS} role={overview ? undefined : "listbox"}>
          {box.entries.map(({ ask, item }) =>
            item === undefined ? (
              <BoardItemRow
                key={ask.key}
                anchor={overview ? undefined : boardAskAnchor(ask.key)}
                end={CHEVRON}
                lead={<TaskGlyph glyph={ask.kind === "release-failed" ? "failed" : "queued"} />}
                line={ask.kind === "release-failed" ? ask.tag : null}
                onOpen={(from) => board.onOpenAsk?.(ask, from)}
                option={optionOf?.(ask.key)}
                rowKey={ask.key}
                state={ask.kind === "release-failed" ? "failed" : "queued"}
                title={ask.title}
              />
            ) : (
              <BoardWorkRow
                ask={ask}
                board={board}
                changes={changes}
                item={item}
                key={ask.key}
                option={optionOf?.(ask.key)}
              />
            ),
          )}
        </ul>
        {placeholders > 0 ? <Placeholders count={placeholders} /> : null}
      </section>
    </Card>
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
            <span className={ONE_LINE}>
              <span className={TITLE}>
                <Skeleton className="h-3.5 w-1/2" surface="card" />
              </span>
              <span className={LINE_SLOT}>
                <Skeleton className="h-3 w-2/3" surface="card" />
              </span>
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

/** A lane's name and count, or Live's tag and since. */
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
 * the changes that ask them and their failed release. The lanes follow with their Work groups and
 * folds. The keyboard walks visible rows with ↑ ↓ or j k and opens one with Enter or Space.
 */
export function BoardLanes({
  board,
  changes,
  person,
}: {
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
  readonly person?: BoardPersonFilter | undefined;
}) {
  const { read } = board;
  const [toggled, setToggled] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (id: string) => {
    setToggled((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  // The row the keyboard stands on: the task picked, else the one focused last, else the first.
  const [cursor, setCursor] = useState<string | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const ids = useId();
  const keys = useRef<{
    readonly shown: ReadonlyArray<string>;
    readonly stop: string | null;
  }>({ shown: [], stop: null });
  useRowMotion(list, read.state === "known");
  const offer = board.release;
  const release = offer === undefined ? undefined : nextReleaseView(offer);
  const next =
    offer !== undefined && (release?.kind === "ready" || release?.kind === "releasing")
      ? { view: release, onOpen: offer.release.onReview }
      : undefined;
  const { box, lanes, empty } = boardLanes(read, changes?.sections, toggled, {
    stages: changes?.stages,
    appWork: changes?.work,
    person,
    asks: board.asks,
    showRelease: next !== undefined,
  });
  const laneItems = lanes.flatMap(({ items }) => items);
  const shown = [
    ...box.entries.map(({ ask }) => ask.key),
    ...lanes.flatMap(({ id, items }) => [
      ...items.map(({ key }) => key),
      ...(id === "merged" && next !== undefined ? [RELEASE_KEY] : []),
    ]),
  ];
  const isSelected = (item: BoardItem) =>
    (item.kind === "task" ? item.row.id : item.task?.id) === board.selected;
  const selectedAsk =
    board.selected === undefined
      ? undefined
      : box.entries.find(({ ask, item }) =>
          ask.kind === "task"
            ? ask.taskId === board.selected
            : item !== undefined && isSelected(item),
        );
  const selectedRow = board.selected === undefined ? undefined : laneItems.find(isSelected);
  const selected = selectedAsk?.ask.key ?? selectedRow?.key ?? null;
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
  }, [keys]);
  const optionOf = (key: string): RowOption => ({
    tabIndex: key === stop ? 0 : -1,
    onFocus: () => {
      setCursor(key);
    },
  });
  const itemRow = (item: BoardItem) => (
    <BoardWorkRow
      board={board}
      changes={changes}
      item={item}
      key={item.key}
      option={optionOf(item.key)}
    />
  );
  if (
    box.entries.length === 0 &&
    box.placeholders === 0 &&
    lanes.length === 0 &&
    changes?.failure === undefined
  ) {
    if (read.state === "known") return <NoTasks project={empty ? board.emptyProject : undefined} />;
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
      <BoardWaitingBox board={board} box={box} changes={changes} optionOf={optionOf} />
      {lanes.map((lane) => {
        const heading = `${ids}-${lane.id}`;
        const laneRelease = lane.id === "merged" ? next : undefined;
        return (
          <section
            aria-labelledby={heading}
            className={LANE}
            data-zerops-board={lane.name}
            key={lane.id}
          >
            {lane.named ? (
              <LaneHeading count={lane.liveSince ?? lane.count} id={heading} name={lane.label} />
            ) : (
              // The merged tasks' lane is named once HQ said where their changes stand: Merged or
              // Live. Until then its heading holds its place unnamed.
              <div aria-hidden="true" className={LANE_HEADING} id={heading}>
                <Skeleton className="my-1 h-3.5 w-28" surface="card" />
              </div>
            )}
            {lane.waits === 0 ? null : (
              <Text className={GROUP_NOTE} render={<p />} variant="meta">
                {lane.waits} {lane.waits === 1 ? "of them waits" : "of them wait"} for you above
              </Text>
            )}
            {lane.groups?.map((group) => (
              <LaneGroup group={group} key={group.id} renderItem={itemRow} toggle={toggle} />
            ))}
            {lane.flatItems.length === 0 && laneRelease === undefined ? null : (
              <ul aria-labelledby={heading} className={ROWS} role="listbox">
                {lane.flatItems.map(itemRow)}
                {laneRelease === undefined ? null : (
                  <BoardItemRow
                    end={
                      <Button
                        data-zerops-primary-action={REVIEW_RELEASE_LABEL}
                        onClick={(event) => laneRelease.onOpen(event.currentTarget)}
                        size="sm"
                        variant="secondary"
                      >
                        {laneRelease.view.verb}
                      </Button>
                    }
                    lead={<TaskGlyph glyph="release" />}
                    line={
                      laneRelease.view.kind === "ready" ? laneRelease.view.facts.join(" · ") : null
                    }
                    onOpen={laneRelease.onOpen}
                    option={optionOf(RELEASE_KEY)}
                    rowKey={RELEASE_KEY}
                    state={laneRelease.view.kind}
                    title={laneRelease.view.title}
                  />
                )}
              </ul>
            )}
            {lane.emptyWords === undefined ? null : <WorkEmptyLine words={lane.emptyWords} />}
            {lane.placeholders > 0 ? <Placeholders count={lane.placeholders} /> : null}
            {lane.pendingMore ? <div aria-hidden="true" className={MORE} /> : null}
            {lane.more === undefined ? null : <MoreRows more={lane.more} toggle={toggle} />}
            {lane.otherCarries === 0 ? null : (
              <Text className={GROUP_NOTE} render={<p />} variant="meta">
                And {lane.otherCarries} of others
              </Text>
            )}
          </section>
        );
      })}
    </div>
  );
}

function LaneGroup({
  group,
  renderItem,
  toggle,
}: {
  readonly group: BoardLaneGroup;
  readonly renderItem: (item: BoardItem) => ReactNode;
  readonly toggle: (id: string) => void;
}) {
  const id = useId();
  const head = <WorkGroupHead count={group.count} group={group} id={id} nested />;
  const body = (
    <>
      {group.groups?.map((child) => (
        <LaneGroup group={child} key={child.id} renderItem={renderItem} toggle={toggle} />
      ))}
      {group.note === undefined ? null : <WorkEmptyLine words={group.note} />}
      {group.items.length === 0 ? null : (
        <ul aria-labelledby={id} className={ROWS} role="listbox">
          {group.items.map(renderItem)}
        </ul>
      )}
      {group.more === undefined ? null : <MoreRows more={group.more} toggle={toggle} />}
    </>
  );
  return group.fold === undefined ? (
    <section>
      {head}
      {body}
    </section>
  ) : (
    <Collapsible onOpenChange={() => toggle(group.id)} open={group.open}>
      {head}
      <CollapsiblePanel>{body}</CollapsiblePanel>
    </Collapsible>
  );
}

function MoreRows({
  more,
  toggle,
}: {
  readonly more: NonNullable<BoardLaneGroup["more"]>;
  readonly toggle: (id: string) => void;
}) {
  return (
    <Text className={MORE} render={<div />} variant="remark">
      <InlineButton aria-expanded={more.open} onClick={() => toggle(more.id)} tone="muted">
        {more.open ? "Show less" : more.label}
        <ChevronDownIcon
          aria-hidden="true"
          className={cn("transition-transform duration-150", more.open && "rotate-180")}
        />
      </InlineButton>
    </Text>
  );
}

/** The end of a row in the box, which the row itself presses: a quiet chevron. */
const CHEVRON = (
  <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" strokeWidth={1.5} />
);

/**
 * A Board with no task yet, as a group of its own on the lanes' edge, built as the groups at the
 * page's foot are: that it holds none, what a task is for and how one gets here and gets done.
 */
function NoTasks({ project }: { readonly project: BoardView["emptyProject"] }) {
  if (project !== undefined) {
    return (
      <section className={LANE} data-zerops-board="empty-project">
        <WorkEmptyLine words={`No Mate works on ${project.name} yet`} />
        {project.onAdd === undefined && project.addWhy === undefined ? null : (
          <div className="flex flex-wrap items-center gap-x-3 px-3">
            <Button
              disabled={project.onAdd === undefined}
              onClick={project.onAdd}
              size="sm"
              variant="secondary"
            >
              Add a Mate
            </Button>
            {project.addWhy === undefined ? null : <Text variant="meta">{project.addWhy}</Text>}
          </div>
        )}
      </section>
    );
  }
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
 * 2 px from the next, no rule between them: the lane's heading parts the groups. The press's
 * column is as wide in every lane, room for the widest press a row offers ("Ask Quill to merge
 * main"; a press wider still widens its own), so every row's line starts on one edge down the
 * page, the box's and every lane's alike; on a phone, where the line stands under the title, it
 * is as wide as its press.
 */
const ROWS =
  "m-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_minmax(13rem,auto)] gap-y-0.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto] @max-[36rem]/board-box:grid-cols-[auto_minmax(0,1fr)_auto] p-0 [--row-pad-x:--spacing(3)] [--row-pad-y:--spacing(2.25)]";

/**
 * A row: its press across it, its end over it. It stays lit while its press is pointed at, unless
 * it stands picked.
 */
const ROW =
  "group/task relative col-span-full grid min-w-0 grid-cols-subgrid [&:hover>[data-press]:not([data-picked])]:bg-item-hover";
const PRESS = "row-start-1 items-center";

/** Who has it, or its mark: one 24 px slot, so every title starts on one edge. */
const LEAD = "col-start-1 row-start-1 me-3 grid size-6 place-items-center";

/** The title, and its one line under it: a source's row. */
const TEXT = "col-start-2 row-start-1 grid min-w-0";
const TITLE =
  "min-w-0 flex-1 truncate text-body leading-5 font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal @max-[36rem]/board-box:line-clamp-2 @max-[36rem]/board-box:whitespace-normal";
const META = "truncate text-line leading-4.5 text-muted-foreground tabular-nums";
/**
 * A piece of work's row: its title and, when there is a status, a line beside it. On a phone the
 * status sits under the title.
 */
const ONE_LINE =
  "col-start-2 row-start-1 flex min-w-0 items-center gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-0.5 @max-[36rem]/board-box:flex-col @max-[36rem]/board-box:items-stretch @max-[36rem]/board-box:gap-0.5";
const LINE_SLOT =
  "flex h-5 w-60 min-w-0 shrink-0 items-center max-sm:w-auto @max-[36rem]/board-box:w-auto";

/** The row's end, inside its ground: the reader's press, or its age. */
const SEAT = "z-1 col-start-3 row-start-1 ms-3 me-3 self-center justify-self-end";

/**
 * The box and the lanes: each lane a group 32 px under the last, its heading hugging its rows, so
 * its words stand more than twice as far from the rows above as from its own.
 */
const LANES_CLASS = "relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8";
/** A lane, inset by the box's edge and padding, so its rows stand on the box rows' edges. */
const LANE = "grid min-w-0 px-1.75";
/** A lane's heading on the rows' edge, hugging its first row. */
const LANE_HEADING = "px-3 pb-1";
const GROUP_NOTE = "px-3 py-1";
/** The box's head, inside the box, on the rows' edges: its words, and its one press at the end. */
const BOX_HEADING = "flex min-h-8 items-center justify-between gap-3 px-3 pt-1.5 pb-1";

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
