/** The Board's lanes and the work that waits for the reader, in Work's rows and groups. */
import type { AppWorkRead, BoardAsk } from "@t3tools/client-runtime/data";
import {
  displayChangeTitle,
  SEND_TAKEN_LABEL,
  WORK_PRESS_WORDS,
} from "@t3tools/client-runtime/zerops";
import { ArrowUpFromLineIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import { boardAskAnchor } from "~/zerops/projectBoardLocation";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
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
import { AskAct } from "../AskAct";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { HolderMark } from "../board/TaskLine";
import { boardReleaseView, failedBoardRelease } from "../system/NextRelease.logic";
import type { WorkActivity } from "../work/ActivityLine";
import { WorkEmptyLine } from "../work/WorkEmptyLine";
import { WorkBatchPress, WorkGroupHead } from "../work/WorkGroupHead";
import { WorkRow } from "../work/WorkRow";
import { useWorkBatch } from "../work/useWorkBatch";
import { workRowWindow } from "../work/work.logic";
import { workBatchBar, workBatchQueue } from "../work/workBatch.logic";
import { BoardCrewDisclosure } from "./BoardCrewDisclosure";
import { useRowMotion } from "./useRowMotion";
import type { BoardChangesView, BoardVerbs, BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import {
  NO_TASKS_WORDS,
  activeTask,
  boardLanes,
  BOARD_WAIT_GROUPS,
  boardItemIsMine,
  boardTaskOf,
  boardWaitGroup,
  boardWorkRow,
  taskVerbs,
  type BoardItem,
  type BoardLaneGroup,
  type BoardPersonFilter,
  type BoardRow,
  type RowLead,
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

/** Board selection and actions around the shared work row. */
function BoardListRow({
  rowKey,
  anchor,
  row,
  end,
  children,
  pieces,
  picked = false,
  option,
  task,
  state,
}: {
  readonly rowKey: string;
  readonly anchor?: string | undefined;
  readonly row: Omit<ComponentProps<typeof WorkRow>, "option">;
  readonly end: ReactNode;
  readonly children?: ReactNode;
  readonly pieces?: ReactNode;
  readonly picked?: boolean;
  readonly option: RowOption | undefined;
  readonly task?: string | undefined;
  readonly state?: string | undefined;
}) {
  return (
    <li
      className="group/task relative min-w-0"
      data-state={state}
      data-zerops-row={rowKey}
      data-zerops-task={task}
      id={anchor}
      role={option === undefined ? undefined : "none"}
    >
      <div className="flex min-w-0 items-center rounded-card group-hover/task:bg-item-hover has-[[aria-selected=true]]:bg-item-picked [&>[data-slot-work=row]]:min-w-0 [&>[data-slot-work=row]]:flex-1">
        <WorkRow {...row} option={option === undefined ? undefined : { ...option, picked }} />
        {end === null ? null : <span className="me-2.5 ms-1 shrink-0">{end}</span>}
      </div>
      {children == null ? null : <div className="mb-2 me-3 ms-13.5">{children}</div>}
      {pieces}
    </li>
  );
}

function BoardWorkItem({
  item,
  rowKey,
  board,
  changes,
  ask,
  option,
}: {
  readonly item: BoardItem | undefined;
  readonly rowKey: string;
  readonly board: BoardView;
  readonly changes: BoardChangesView | undefined;
  readonly ask: BoardAsk | undefined;
  readonly option: RowOption | undefined;
}) {
  const task = item === undefined ? null : boardTaskOf(item);
  const work = changes?.work?.rows.get(ask?.key ?? item?.workKey ?? rowKey);
  const faceOf = (id: string) => {
    const face = board.faceOf?.(id);
    if (face !== undefined) return face;
    const mate = changes?.mateOf(id);
    return mate === undefined
      ? undefined
      : ({ name: mate.name, tint: mate.tint ?? "slate", shape: mate.shape } satisfies BoardFace);
  };
  const {
    holder,
    holderName: named,
    number,
    line,
  } = boardWorkRow(item, work, {
    ask,
    stages: changes?.stages,
    mateName: (id) => faceOf(id)?.name,
  });
  const picked = task !== null && task.id === board.selected;
  const { verbs, onPick, onOpenAsk } = board;
  const pull = item?.change?.pull;
  const press = item?.kind === "task" ? (verbs?.pressOf(item.row.id) ?? RESTS) : RESTS;
  const activity: WorkActivity | undefined =
    press.kind === "working"
      ? { tone: "busy", words: press.words ?? "…" }
      : press.kind === "refused"
        ? { tone: "failed", words: press.words }
        : line.activity;
  let end: ReactNode = ask === undefined ? null : CHEVRON;
  let onOpen: ComponentProps<typeof WorkRow>["onOpen"];
  if (item?.kind === "task") {
    const { row } = item;
    const { primary } = taskVerbs({
      row,
      offer: verbs?.offerOf(row.id),
      press,
      stranded: verbs?.strandedOf(row.id) === true,
    });
    if (verbs !== undefined && (primary === "open" || primary === "take" || primary === "done")) {
      end = (
        <span
          className={cn(
            "block",
            picked
              ? "invisible"
              : ask === undefined &&
                  primary !== "open" &&
                  "pointer-events-none opacity-0 group-focus-within/task:pointer-events-auto group-focus-within/task:opacity-100 group-hover/task:pointer-events-auto group-hover/task:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100",
          )}
        >
          <VerbPress board={board} row={row} variant="secondary" verb={primary} verbs={verbs} />
        </span>
      );
    }
    if (onPick !== undefined) onOpen = () => onPick(row.id);
  } else if (item?.kind === "change" && changes !== undefined) {
    const open = (from: HTMLElement) => changes.onOpenChange(item.change.pull, from);
    onOpen = open;
    if (ask !== undefined && item.change.act !== undefined)
      end = <AskAct act={item.change.act} onPress={open} />;
  } else if (ask !== undefined && onOpenAsk !== undefined) {
    onOpen = (from) => onOpenAsk(ask, from);
  }
  const state =
    item?.kind === "task"
      ? `${item.row.lane}:${item.row.status}`
      : pull !== undefined
        ? `change:${pull.number}`
        : work?.state;
  const renderRow = (crewToggle?: ReactNode, pieces?: ReactNode) => (
    <BoardListRow
      anchor={ask === undefined || option === undefined ? undefined : boardAskAnchor(rowKey)}
      end={
        crewToggle === undefined ? (
          end
        ) : (
          <span className="flex items-center gap-1">
            {end}
            {crewToggle}
          </span>
        )
      }
      option={option}
      picked={picked}
      pieces={pieces}
      row={{
        lead:
          holder?.kind === "person" ? (
            <TaskLead
              face={undefined}
              lead={{ kind: "person", userId: holder.id, name: named ?? "someone" }}
            />
          ) : undefined,
        mate: holder?.kind === "mate" ? (faceOf(holder.id) ?? { tint: "slate" }) : undefined,
        line: { ...line, activity },
        number,
        onOpen,
        title:
          ask?.title ??
          task?.title ??
          (pull === undefined ? (work?.title ?? "") : displayChangeTitle(pull)),
      }}
      rowKey={rowKey}
      state={state}
      task={task?.id}
    >
      {item?.kind === "task" &&
      !picked &&
      item.row.act !== undefined &&
      (ask !== undefined || item.row.act.kind === "conversation") ? (
        <BoardTaskQuestion
          act={item.row.act}
          asker={holderName(item.row, faceOfRow(item.row, board)) ?? "Its Mate"}
          asks={item.row.asks}
          question={item.row.question}
        />
      ) : null}
    </BoardListRow>
  );
  const crew = task?.crew;
  const crewMate = crew?.projectId ?? pull?.mateProjectId;
  const { onOpenCrew } = board;
  if (
    item === undefined ||
    crewMate === undefined ||
    crew?.opens === false ||
    onOpenCrew === undefined
  )
    return renderRow();
  return (
    <BoardCrewDisclosure
      busy={crew == null ? undefined : crew.state === "working"}
      change={pull}
      mateName={faceOf(crewMate)?.name ?? "its Mate"}
      mine={boardItemIsMine(item, work)}
      onOpenCrew={() => onOpenCrew(crewMate)}
      opens={crew?.opens}
      projectId={crewMate}
      taskId={item.kind === "task" || task?.workKey === item.workKey ? task?.id : undefined}
    >
      {renderRow}
    </BoardCrewDisclosure>
  );
}

function BoardReleaseRow({
  release,
  rowKey,
  onOpen,
  option,
  fix,
}: {
  readonly release:
    | NonNullable<ReturnType<typeof boardReleaseView>>
    | ReturnType<typeof failedBoardRelease>;
  readonly rowKey: string;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly option: RowOption | undefined;
  readonly fix?: BoardView["fixRelease"];
}) {
  return (
    <BoardListRow
      anchor={
        release.kind === "failed" && option !== undefined ? boardAskAnchor(rowKey) : undefined
      }
      end={
        fix !== undefined ? (
          <Button onClick={fix.press} size="sm" variant="secondary">
            {WORK_PRESS_WORDS.fix(fix.name)}
          </Button>
        ) : onOpen === undefined ? null : (
          <Button
            data-zerops-primary-action={REVIEW_RELEASE_LABEL}
            onClick={(event) => onOpen(event.currentTarget)}
            size="sm"
            variant="secondary"
          >
            {release.verb}
          </Button>
        )
      }
      option={option}
      row={{
        lead: <ArrowUpFromLineIcon aria-hidden="true" />,
        line: { words: release.kind === "ready" ? release.words : undefined },
        onOpen,
        title: release.title,
        titleWraps: true,
      }}
      rowKey={rowKey}
      state={release.kind}
    />
  );
}

type BoardBox = ReturnType<typeof boardLanes>["box"];

function boardWaitingGroups(
  box: BoardBox,
  appWork: AppWorkRead | undefined,
  expanded: ReadonlySet<string> | undefined,
  releasing: boolean | undefined,
) {
  const entries = box.entries.flatMap(({ ask, item }) =>
    releasing === true && ask.kind === "release-failed"
      ? []
      : [{ ask, item, work: appWork?.rows.get(ask.key) }],
  );
  const grouped = Map.groupBy(entries, ({ ask, item, work }) => boardWaitGroup(ask, item, work));
  return BOARD_WAIT_GROUPS.flatMap((group) => {
    const all = grouped.get(group.key);
    if (all === undefined) return [];
    const id = `box-${group.key}`;
    const open = expanded?.has(id) ?? true;
    return [{ group, id, open, all, ...workRowWindow(all, open) }];
  });
}

/** The Board and Overview share the rows, titles, and actions for the reader's asks. */
export function BoardWaitingBox({
  box,
  board,
  changes,
  optionOf,
  groups = boardWaitingGroups(box, changes?.work, undefined, board.release?.releasing),
  toggle,
}: {
  readonly box: BoardBox;
  readonly board: BoardView;
  readonly changes: BoardChangesView | undefined;
  readonly optionOf?: (key: string) => RowOption;
  readonly groups?: ReturnType<typeof boardWaitingGroups>;
  readonly toggle?: (id: string) => void;
}) {
  const heading = useId();
  const { onOpenAsk } = board;
  const overview = optionOf === undefined;
  const rowsOf = (key: "ready" | "checked") =>
    groups
      .find(({ group }) => group.key === key)
      ?.all.flatMap(({ work }) => (work === undefined ? [] : [work])) ?? [];
  const accepts = workBatchQueue("accept", rowsOf("ready"));
  const merges = workBatchQueue("merge", rowsOf("checked"));
  const acceptAll = useWorkBatch(accepts);
  const mergeAll = useWorkBatch(merges);
  const acceptBar = workBatchBar("accept", acceptAll.state, accepts.length);
  const mergeBar = workBatchBar("merge", mergeAll.state, merges.length);
  const waits = groups.reduce((count, { all }) => count + all.length, 0);
  const placeholders = overview ? 0 : box.placeholders;
  const known = board.read.state === "known";
  if (waits === 0 && placeholders === 0 && (overview || !known)) return null;
  return (
    <Card
      className={cn("@container/board-box", overview && "mt-4")}
      data-zerops-surface={overview ? "card-waits" : "board-box"}
      id={overview ? undefined : "waits-for-you"}
      size="rows"
      tone={overview ? "attention" : undefined}
      variant={overview ? "wash" : undefined}
    >
      <section aria-labelledby={heading} className="grid min-w-0 gap-2">
        <div className={BOX_HEADING}>
          {overview ? (
            <SectionHeader
              count={waits}
              id={heading}
              level={3}
              size="panel"
              title="Waiting on you"
            />
          ) : (
            <Text id={heading} render={<h2 />} variant="heading">
              Waits for you
            </Text>
          )}
        </div>
        {groups.map(({ group, id, open, all, rows, more }) => {
          const label = `${heading}-${id}`;
          const action =
            group.key === "ready" && acceptBar !== null ? (
              <WorkBatchPress offer={acceptBar} onPress={acceptAll.press} />
            ) : group.key === "checked" && mergeBar !== null ? (
              <WorkBatchPress offer={mergeBar} onPress={mergeAll.press} />
            ) : null;
          return (
            <section key={id}>
              <WorkGroupHead action={action} count={all.length} group={group} id={label} nested />
              <ul
                aria-labelledby={label}
                className={WORK_ROWS}
                role={overview ? undefined : "listbox"}
              >
                {rows.map(({ ask, item }) => {
                  const option = optionOf?.(ask.key);
                  return ask.kind === "release-failed" ? (
                    <BoardReleaseRow
                      fix={board.fixRelease}
                      key={ask.key}
                      onOpen={onOpenAsk === undefined ? undefined : (from) => onOpenAsk(ask, from)}
                      option={option}
                      release={failedBoardRelease(ask.tag)}
                      rowKey={ask.key}
                    />
                  ) : (
                    <BoardWorkItem
                      ask={ask}
                      board={board}
                      changes={changes}
                      item={item}
                      key={ask.key}
                      option={option}
                      rowKey={ask.key}
                    />
                  );
                })}
              </ul>
              {more > 0 && toggle !== undefined ? (
                <MoreRows
                  more={{ id, open, label: open ? "Show fewer" : `Show ${more} more` }}
                  toggle={toggle}
                />
              ) : null}
            </section>
          );
        })}
        {placeholders > 0 ? <Placeholders count={placeholders} /> : null}
        {waits === 0 && placeholders === 0 && known && changes?.failure === undefined ? (
          <WorkEmptyLine words="Nothing waits for you" />
        ) : null}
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
 * the changes that ask them and their failed release. Merged holds the release offer or its
 * progress. The keyboard walks visible rows with ↑ ↓ or j k and opens one with Enter or Space.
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
  const failed = board.asks?.some((ask) => ask.kind === "release-failed");
  const release =
    failed === true && offer?.releasing !== true
      ? undefined
      : boardReleaseView(offer, changes?.work?.answer?.release.carries);
  const releaseInMerged = release !== undefined && offer !== undefined;
  const { box, lanes, empty } = boardLanes(read, changes?.sections, toggled, {
    stages: changes?.stages,
    appWork: changes?.work,
    person,
    asks: board.asks,
    showRelease: releaseInMerged,
  });
  const groups = boardWaitingGroups(box, changes?.work, toggled, offer?.releasing);
  const laneItems = lanes.flatMap(({ items }) => items);
  const shown = [
    ...groups.flatMap(({ rows }) => rows.map(({ ask }) => ask.key)),
    ...lanes.flatMap(({ id, items }) => [
      ...items.map(({ key }) => key),
      ...(id === "merged" && releaseInMerged ? [RELEASE_KEY] : []),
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
    <BoardWorkItem
      ask={undefined}
      board={board}
      changes={changes}
      item={item}
      key={item.key}
      option={optionOf(item.key)}
      rowKey={item.key}
    />
  );
  const releaseRow = releaseInMerged ? (
    <BoardReleaseRow
      onOpen={offer.onReview}
      option={optionOf(RELEASE_KEY)}
      release={release}
      rowKey={RELEASE_KEY}
    />
  ) : null;
  if (
    groups.length === 0 &&
    box.placeholders === 0 &&
    lanes.length === 0 &&
    changes?.failure === undefined &&
    read.state === "none"
  )
    return null;
  return (
    <div className={LANES_CLASS} data-zerops-surface="project-automation-board" ref={list}>
      {read.state === "failed" ? <ReadFailed board={board} words={read.words} /> : null}
      {changes?.failure === undefined ? null : (
        <div className={LINE}>
          <Failure cause={changes.failure} role="alert" size="line" />
        </div>
      )}
      <BoardWaitingBox
        board={board}
        box={box}
        changes={changes}
        groups={groups}
        optionOf={optionOf}
        toggle={toggle}
      />
      {empty && lanes.length === 0 && read.state === "known" ? (
        <NoTasks project={board.emptyProject} />
      ) : null}
      {lanes.map((lane) => {
        const heading = `${ids}-${lane.id}`;
        const laneRelease = lane.id === "merged" ? releaseRow : null;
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
            {lane.flatItems.length === 0 && laneRelease === null ? null : (
              <ul aria-labelledby={heading} className={WORK_ROWS} role="listbox">
                {lane.flatItems.map(itemRow)}
                {laneRelease}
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
        <ul aria-labelledby={id} className={WORK_ROWS} role="listbox">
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
const WORK_ROWS = "m-0 grid min-w-0 list-none gap-y-0.5 p-0";

const ROWS =
  "m-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_minmax(13rem,auto)] gap-y-0.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto] p-0 [--row-pad-x:--spacing(3)] [--row-pad-y:--spacing(2.25)]";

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
  "min-w-0 flex-1 truncate text-body leading-5 font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal";
const META = "truncate text-line leading-4.5 text-muted-foreground tabular-nums";
/**
 * A piece of work's row: its title and, when there is a status, a line beside it. On a phone the
 * status sits under the title.
 */
const ONE_LINE =
  "col-start-2 row-start-1 flex min-w-0 items-center gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-0.5";
const LINE_SLOT = "flex h-5 w-60 min-w-0 shrink-0 items-center max-sm:w-auto";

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
const BOX_HEADING = "px-3 pt-1.5";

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
