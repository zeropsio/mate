/** The Board's lanes and the work that waits for the reader, in Work's rows and groups. */
import type { BoardAsk } from "@t3tools/client-runtime/data";
import { SEND_TAKEN_LABEL, WORK_GROUP_WORDS } from "@t3tools/client-runtime/zerops";
import { workCellHeading } from "@t3tools/client-runtime/zerops/phaseWords";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpFromLineIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "lucide-react";

import { boardAskAnchor } from "~/zerops/projectBoardLocation";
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
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "../../ui/sheet";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { BoardTaskQuestion } from "../board/BoardTaskRow";
import { HolderMark } from "../board/TaskLine";
import { githubConnectLocation } from "../gitMirror.logic";
import { failedBoardRelease } from "../system/NextRelease.logic";
import type { WorkActivity } from "../work/ActivityLine";
import { WorkEmptyLine } from "../work/WorkEmptyLine";
import { WorkBatchHeadPress, WorkBatchHost, type OpenWorkBatch } from "../work/WorkBatchStep";
import { WorkGroupHead } from "../work/WorkGroupHead";
import { WorkRow } from "../work/WorkRow";
import { workRowWindow } from "../work/work.logic";
import { workBatchOffer } from "../work/workBatch.logic";
import { BoardCrewDisclosure } from "./BoardCrewDisclosure";
import { useRowMotion } from "./useRowMotion";
import type { BoardChangesView, BoardVerbs, BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import {
  NO_TASKS_WORDS,
  activeTask,
  boardBoxAsks,
  boardLanes,
  BOARD_WAIT_GROUPS,
  boardItemIsMine,
  boardTaskOf,
  type BoardItem,
  type BoardLaneGroup,
  type BoardPersonFilter,
  type BoardReconnect,
  type BoardRow,
  type BoardWorkRow,
  type RowLead,
  type TaskVerb,
  TAKEN_TASK_PRESSES,
} from "./taskBoard.logic";

const RESTS: RowPress = { kind: "idle" };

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

/** Board selection and disclosures around the shared work row. */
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
  model,
  option,
}: {
  readonly item: BoardItem | undefined;
  readonly rowKey: string;
  readonly board: BoardView;
  readonly changes: BoardChangesView | undefined;
  readonly ask: BoardAsk | undefined;
  readonly model: BoardWorkRow;
  readonly option: RowOption | undefined;
}) {
  const task = item === undefined ? null : boardTaskOf(item);
  const faceOf = (id: string) => {
    const face = board.faceOf?.(id);
    if (face !== undefined) return face;
    const mate = changes?.mateOf(id);
    return mate === undefined
      ? undefined
      : ({ name: mate.name, tint: mate.tint ?? "slate", shape: mate.shape } satisfies BoardFace);
  };
  const { holder, holderName: named, number, line, work, title } = model;
  const picked =
    (task !== null && task.id === board.selected) ||
    (board.selectedChange !== undefined && board.selectedChange === (ask?.key ?? item?.workKey));
  const { verbs, onPick, onOpenAsk } = board;
  const pull = item?.change?.pull;
  const press = item?.kind === "task" ? (verbs?.pressOf(item.row.id) ?? RESTS) : RESTS;
  const activity: WorkActivity | undefined =
    press.kind === "working"
      ? { tone: "busy", words: press.words ?? "…" }
      : press.kind === "refused"
        ? { tone: "failed", words: press.words }
        : line.activity;
  let onOpen: ComponentProps<typeof WorkRow>["onOpen"];
  if (pull !== undefined && changes !== undefined) {
    onOpen = (from) => changes.onOpenChange(pull, from);
  } else if (item?.kind === "task" && onPick !== undefined) {
    onOpen = () => onPick(item.row.id);
  } else if (ask !== undefined && onOpenAsk !== undefined) {
    onOpen = (from) => onOpenAsk(ask, from);
  }
  const end = onOpen === undefined ? null : CHEVRON;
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
        title,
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
    ask !== undefined ||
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
      taskId={item.kind === "task" || task?.work?.key === item.workKey ? task?.id : undefined}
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
}: {
  readonly release: ReturnType<typeof failedBoardRelease>;
  readonly rowKey: string;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly option: RowOption | undefined;
}) {
  return (
    <BoardListRow
      end={onOpen === undefined ? null : CHEVRON}
      option={option}
      row={{
        lead: <ArrowUpFromLineIcon aria-hidden="true" />,
        line: {},
        onOpen,
        title: release.title,
        titleWraps: true,
      }}
      rowKey={rowKey}
      state={release.kind}
    />
  );
}

function BoardReconnectRow({
  group,
  changes,
  selected,
  option,
  rowKey,
  anchor,
  back,
}: {
  readonly group: BoardReconnect;
  readonly changes: BoardChangesView | undefined;
  readonly selected: string | undefined;
  readonly option: RowOption | undefined;
  readonly rowKey: string;
  readonly anchor?: string | undefined;
  readonly back: string;
}) {
  const [from, setFrom] = useState<HTMLElement | null>(null);
  const { members, reconnect, repo, step, title } = group;
  const { appId, onOpenChange } = changes ?? {};
  const close = () => setFrom(null);
  return (
    <>
      <BoardListRow
        anchor={anchor}
        end={CHEVRON}
        option={option}
        picked={members.some(({ workKey }) => workKey === selected)}
        pieces={
          anchor === undefined
            ? undefined
            : members
                .slice(1)
                .map(({ workKey }) => (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    id={boardAskAnchor(workKey)}
                    key={workKey}
                  />
                ))
        }
        row={{ title, line: { words: step.word }, onOpen: setFrom }}
        rowKey={rowKey}
        state="C13"
      />
      {from === null ? null : (
        <Sheet
          onOpenChange={(open) => {
            if (!open) close();
          }}
          open
        >
          <SheetPopup
            className="max-sm:w-full"
            finalFocus={() => (from.isConnected ? from : true)}
            variant="inset"
          >
            <SheetHeader>
              <div className="self-start">
                <InlineButton onClick={close} tone="muted">
                  <ChevronLeftIcon aria-hidden="true" />
                  {back}
                </InlineButton>
              </div>
              <SheetTitle>{title}</SheetTitle>
              <SheetDescription>{step.explain}</SheetDescription>
            </SheetHeader>
            <SheetPanel>
              <ul aria-label="Works in this repository" className="m-0 list-none p-0">
                {members.map(({ workKey, title, change }) => (
                  <li key={workKey}>
                    <WorkRow
                      line={{}}
                      onOpen={
                        onOpenChange === undefined
                          ? undefined
                          : () => {
                              close();
                              onOpenChange(change, from);
                            }
                      }
                      title={title}
                      titleWraps
                    />
                  </li>
                ))}
              </ul>
            </SheetPanel>
            {reconnect === undefined || appId === undefined ? null : (
              <SheetFooter>
                <Button
                  render={<Link {...githubConnectLocation(appId, repo)} />}
                  size="sm"
                  variant="primary"
                >
                  {reconnect}
                </Button>
              </SheetFooter>
            )}
          </SheetPopup>
        </Sheet>
      )}
    </>
  );
}

type BoardBox = ReturnType<typeof boardLanes>["box"];

function boardWaitingGroups(box: BoardBox, expanded: ReadonlySet<string> | undefined) {
  const grouped = Map.groupBy(box.entries, ({ group }) => group);
  return [...new Set([...BOARD_WAIT_GROUPS, ...grouped.keys()])].flatMap((key) => {
    const all = grouped.get(key);
    if (all === undefined) return [];
    const group = { key, label: workCellHeading(key) };
    const id = `box-${key}`;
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
  groups = boardWaitingGroups(box, undefined),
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
  const openChange = changes?.onOpenChange;
  const overview = optionOf === undefined;
  const waits = groups.reduce((count, { all }) => count + all.length, 0);
  const placeholders = overview ? 0 : box.placeholders;
  const known = board.read.state === "known";
  const renderWaiting = (onBatch: (batch: OpenWorkBatch) => void) =>
    waits === 0 && placeholders === 0 && (overview || !known) ? null : (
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
                title={WORK_GROUP_WORDS.waits}
              />
            ) : (
              <Text id={heading} render={<h2 />} variant="heading">
                {WORK_GROUP_WORDS.waits}
              </Text>
            )}
          </div>
          {groups.map(({ group, id, open, all, rows, more }) => {
            const label = `${heading}-${id}`;
            const action = group.key === "D3" ? "accept" : group.key === "C3" ? "merge" : undefined;
            const offer =
              action === undefined
                ? undefined
                : workBatchOffer(
                    action,
                    all.flatMap(({ model: { work } }) => (work === undefined ? [] : [work])),
                  );
            return (
              <section key={id}>
                <WorkGroupHead
                  action={<WorkBatchHeadPress offer={offer} onOpen={onBatch} />}
                  count={all.length}
                  group={group}
                  id={label}
                  nested
                />
                <ul
                  aria-labelledby={label}
                  className={WORK_ROWS}
                  role={overview ? undefined : "listbox"}
                >
                  {rows.map(({ ask, item, model }) => {
                    const option = optionOf?.(ask.key);
                    const reconnect = box.reconnects.get(ask.key);
                    if (reconnect !== undefined)
                      return (
                        <BoardReconnectRow
                          anchor={option === undefined ? undefined : boardAskAnchor(ask.key)}
                          back={overview ? "Overview" : "Board"}
                          changes={changes}
                          group={reconnect}
                          key={ask.key}
                          option={option}
                          rowKey={ask.key}
                          selected={board.selectedChange}
                        />
                      );
                    return ask.kind === "release-failed" ? (
                      <BoardReleaseRow
                        key={ask.key}
                        onOpen={
                          onOpenAsk === undefined ? undefined : (from) => onOpenAsk(ask, from)
                        }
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
                        model={model}
                        option={option}
                        rowKey={ask.key}
                      />
                    );
                  })}
                </ul>
                {more > 0 && toggle !== undefined ? (
                  <MoreRows more={{ id, open, label: `Show ${more} more` }} toggle={toggle} />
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
  return (
    <WorkBatchHost
      back={overview ? "Overview" : "Board"}
      onOpenWork={
        openChange === undefined
          ? undefined
          : ({ repo, number }, from) => openChange({ repository: repo, number }, from)
      }
    >
      {renderWaiting}
    </WorkBatchHost>
  );
}

/** Rows held while the Board reads: as many as navigation says will land, at a row's height. */
function Placeholders({ count }: { readonly count: number }) {
  return (
    <ul aria-hidden="true" className={WORK_ROWS}>
      {Array.from({ length: count }, (_, at) => (
        <li key={at}>
          <Row
            lead={<Skeleton className="size-6" shape="pill" surface="card" />}
            line={
              <span className="flex h-5 items-center">
                <Skeleton className="h-3 w-28 max-w-full" surface="card" />
              </span>
            }
            title={<Skeleton className="h-3.5 w-36 max-w-full" surface="card" />}
          />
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
function LaneHeading({
  id,
  name,
  count,
  folds,
}: {
  readonly id?: string | undefined;
  readonly name: ReactNode;
  readonly count?: string | number | undefined;
  readonly folds?: boolean | undefined;
}) {
  return (
    <div className={LANE_HEADING}>
      <SectionHeader count={count} folds={folds} id={id} level={3} size="panel" title={name} />
    </div>
  );
}

/**
 * The Board's box and its lanes. The box holds its Mates' questions and the changes that ask
 * the reader. The keyboard walks visible rows with ↑ ↓ or j k and
 * opens one with Enter or Space.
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
  const { box, lanes, empty, models, reconnects } = boardLanes(read, changes?.sections, toggled, {
    appWork: changes?.work,
    mateName: (id) => board.faceOf?.(id)?.name ?? changes?.mateOf(id)?.name,
    person,
    asks: boardBoxAsks(board.asks, board.release?.releasing),
  });
  const groups = boardWaitingGroups(box, toggled);
  const laneItems = lanes.flatMap(({ items }) => items);
  const shown = [
    ...groups.flatMap(({ rows }) => rows.map(({ ask }) => ask.key)),
    ...laneItems.map(({ key }) => key),
  ];
  const isSelected = (item: BoardItem) =>
    board.selectedChange === item.workKey ||
    reconnects.get(item.key)?.members.some(({ workKey }) => workKey === board.selectedChange) ===
      true ||
    (board.selected != null && boardTaskOf(item)?.id === board.selected);
  const selectedAsk = box.entries.find(
    ({ ask, item }) =>
      ask.key === board.selectedChange ||
      reconnects.get(ask.key)?.members.some(({ workKey }) => workKey === board.selectedChange) ===
        true ||
      (ask.kind === "task" && ask.taskId === board.selected) ||
      (item !== undefined && isSelected(item)),
  );
  const selectedRow = laneItems.find(isSelected);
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
      if (target?.closest(TYPED) != null || target?.closest('[data-slot="work-detail"]') != null)
        return;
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
  const itemRow = (item: BoardItem) => {
    const reconnect = reconnects.get(item.key);
    if (reconnect !== undefined)
      return (
        <BoardReconnectRow
          back="Board"
          changes={changes}
          group={reconnect}
          key={item.key}
          option={optionOf(item.key)}
          rowKey={item.key}
          selected={board.selectedChange}
        />
      );
    const model = models.get(item.key);
    return model === undefined ? null : (
      <BoardWorkItem
        ask={undefined}
        board={board}
        changes={changes}
        item={item}
        key={item.key}
        model={model}
        option={optionOf(item.key)}
        rowKey={item.key}
      />
    );
  };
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
        const head = lane.named ? (
          <LaneHeading count={lane.liveSince ?? lane.count} id={heading} name={lane.label} />
        ) : (
          // Until HQ says where merged work stands, keep the heading's room.
          <div aria-hidden="true" className={LANE_HEADING} id={heading}>
            <Skeleton className="my-1 h-3.5 w-28" surface="card" />
          </div>
        );
        const rows =
          lane.flatItems.length === 0 ? null : (
            <ul aria-labelledby={heading} className={WORK_ROWS} role="listbox">
              {lane.flatItems.map(itemRow)}
            </ul>
          );
        const body = (
          <>
            {lane.note === undefined ? null : <WorkEmptyLine words={lane.note} />}
            {lane.waits === 0 ? null : (
              <Text className={GROUP_NOTE} render={<p />} variant="meta">
                {lane.waits} {lane.waits === 1 ? "of them waits" : "of them wait"} for you above
              </Text>
            )}
            {lane.id === "merged" ? rows : null}
            {lane.groups?.map((group) => (
              <LaneGroup group={group} key={group.id} renderItem={itemRow} toggle={toggle} />
            ))}
            {lane.id === "merged" ? null : rows}
            {lane.emptyWords === undefined ? null : <WorkEmptyLine words={lane.emptyWords} />}
            {lane.placeholders > 0 ? <Placeholders count={lane.placeholders} /> : null}
            {lane.pendingMore ? <div aria-hidden="true" className={MORE} /> : null}
            {lane.more === undefined ? null : <MoreRows more={lane.more} toggle={toggle} />}
            {lane.otherCarries === 0 ? null : (
              <Text className={GROUP_NOTE} render={<p />} variant="meta">
                And {lane.otherCarries} of others
              </Text>
            )}
          </>
        );
        const props = {
          "aria-labelledby": heading,
          className: LANE,
          "data-zerops-board": lane.name,
        };
        return lane.fold === undefined ? (
          <section {...props} key={lane.id}>
            {head}
            {body}
          </section>
        ) : (
          <Collapsible
            {...props}
            key={lane.id}
            onOpenChange={() => toggle(lane.id)}
            open={lane.fold.open}
            render={<section />}
          >
            <LaneHeading count={lane.count} folds id={heading} name={lane.label} />
            <CollapsiblePanel>{body}</CollapsiblePanel>
          </Collapsible>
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

/** The quiet chevron on a row that opens a detail. */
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

/** The box and lane lists space the Work rows and their placeholders 2 px apart. */
const WORK_ROWS = "m-0 grid min-w-0 list-none gap-y-0.5 p-0";

/** The sources list shares its lead, text and control columns across source rows. */
const ROWS =
  "m-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_minmax(13rem,auto)] gap-y-0.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto] p-0 [--row-pad-x:--spacing(3)] [--row-pad-y:--spacing(2.25)]";

/**
 * A row: its press across it, its end over it. It stays lit while its press is pointed at, unless
 * it stands picked.
 */
const ROW =
  "group/task relative col-span-full grid min-w-0 grid-cols-subgrid [&:hover>[data-press]:not([data-picked])]:bg-item-hover";

/** The source's mark, in one 24 px slot. */
const LEAD = "col-start-1 row-start-1 me-3 grid size-6 place-items-center";

/** The title, and its one line under it: a source's row. */
const TEXT = "col-start-2 row-start-1 grid min-w-0";
const TITLE =
  "min-w-0 flex-1 truncate text-body leading-5 font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal";
const META = "truncate text-line leading-4.5 text-muted-foreground tabular-nums";

/** The source's control at the end of the row. */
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
/** The box's title sits above its groups. */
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

/** The sources list's shared row layout. */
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
