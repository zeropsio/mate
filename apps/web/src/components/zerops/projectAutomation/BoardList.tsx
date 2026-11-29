/**
 * The Board's tasks as rows: each two lines — its title across the row's whole width, and under it
 * one quiet line (`rowMeta`) — led by who has it wearing its state, else the task's own mark
 * (`rowLead`), and ended by the reader's one press, if any (`taskVerbs`). On the Board's page the
 * rows stand in their lanes, For you first, and the keyboard walks the task rows (↑ ↓ or j k,
 * Enter opens a task's panel); on the project page the few that need the reader stand alone over
 * the way to the Board.
 */
import { SEND_TAKEN_LABEL } from "@t3tools/client-runtime/zerops";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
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
import { Dot } from "../../ui/dot";
import { Failure } from "../../ui/failure";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { MateFace } from "../primitives";
import { TaskGlyph } from "../board/TaskGlyph";
import { BoardChangeRows, type BoardChangesView } from "./BoardChanges";
import { NextRelease } from "../system/NextRelease";
import { useRowMotion } from "./useRowMotion";
import type { BoardVerbs, BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import {
  activeTask,
  boardLanes,
  compactBoard,
  compactPredicted,
  rowLead,
  rowMeta,
  taskVerbs,
  type BoardRow,
  type Lane,
  type MetaPart,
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

/** The line under a title, its parts one after another. */
function metaWords(parts: ReadonlyArray<MetaPart>, row: BoardRow): string {
  return parts
    .map((part) =>
      part.kind === "words"
        ? part.words
        : part.kind === "origin"
          ? row.origin.words
          : (row.change?.label ?? ""),
    )
    .filter((said) => said !== "")
    .join(" · ");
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

/**
 * One task of the Board: a press across the row that picks it (its panel), and the reader's one
 * press at its end — Answer in the primary ink, every other in the secondary.
 */
function TaskRow({
  row,
  board,
  picked,
  option,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly picked: boolean;
  /** On the Board's page the row is an option of its list, the keyboard's stop while `0`. */
  readonly option?: { readonly tabIndex: 0 | -1; readonly onFocus: () => void } | undefined;
}) {
  const { verbs } = board;
  const face = faceOfRow(row, board);
  const press = verbs?.pressOf(row.id) ?? RESTS;
  // On the Board's page a row stands under its lane's heading; on the project page, alone.
  const meta = rowMeta(row, press, holderName(row, face), option !== undefined);
  const { primary } = taskVerbs({
    row,
    offer: verbs?.offerOf(row.id),
    press,
    stranded: verbs?.strandedOf(row.id) === true,
  });
  const href = board.pickHref?.(row.id);
  const pick = board.onPick;
  const pressing = {
    columns: true,
    "data-picked": picked ? "" : undefined,
    "data-press": "",
    onClick: (event: MouseEvent<HTMLElement>) => {
      if (pick === undefined) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      pick(row.id);
    },
    picked,
    pressable: pick !== undefined,
  } as const;
  const cells = (
    <>
      <span className={LEAD}>
        <TaskLead face={face} lead={rowLead(row)} />
      </span>
      <span className={TEXT}>
        <span className={TITLE}>{row.title}</span>
        <span
          className={cn(
            META,
            meta.tone === "attention" && "text-status-attention-text",
            meta.tone === "failed" && "text-status-failed-text",
          )}
          role={meta.tone === "failed" ? "alert" : undefined}
        >
          {metaWords(meta.parts, row)}
        </span>
      </span>
    </>
  );
  return (
    <li
      className={ROW}
      data-state={`${row.lane}:${row.status}`}
      data-zerops-task={row.id}
      role={option === undefined ? undefined : "none"}
    >
      {option !== undefined ? (
        <Row
          {...pressing}
          aria-selected={picked}
          className={PRESS}
          onFocus={option.onFocus}
          render={<div />}
          role="option"
          tabIndex={option.tabIndex}
        >
          {cells}
        </Row>
      ) : href !== undefined ? (
        <Row {...pressing} className={PRESS} render={<a href={href} />}>
          {cells}
        </Row>
      ) : pick !== undefined ? (
        <Row {...pressing} className={PRESS} render={<button type="button" />}>
          {cells}
        </Row>
      ) : (
        <Row {...pressing} className={PRESS}>
          {cells}
        </Row>
      )}
      {verbs === undefined || primary === null ? null : (
        // Picked, its panel's foot holds the press: one press for one act, the row's room kept.
        <span aria-hidden={picked ? true : undefined} className={cn(SEAT, picked && "invisible")}>
          <VerbPress
            board={board}
            row={row}
            variant={primary === "answer" ? "primary" : "secondary"}
            verb={primary}
            verbs={verbs}
          />
        </span>
      )}
    </li>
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

/** The project page can also name who takes the first task. */
function NoTasks({ waitsFor }: { readonly waitsFor?: ReadonlyArray<string> }) {
  const taker =
    waitsFor?.length === 1 ? (waitsFor[0] ?? "its automated Mate") : "an automated Mate";
  return (
    <Text className="m-0 px-2.5 pt-2 pb-1.5" render={<p />} variant="description">
      No tasks yet.
      {waitsFor === undefined ? null : ` Put one on the Board above, and ${taker} takes it.`}
    </Text>
  );
}

/** A lane's name and count, with the attention dot when it asks the reader. */
export function LaneHeading({
  id,
  name,
  count,
  attention = false,
  action,
}: {
  readonly id?: string | undefined;
  readonly name: string;
  readonly count?: number | undefined;
  readonly attention?: boolean;
  /** Its one action, at the end of its line (the sources' *Add*). */
  readonly action?: ReactNode;
}) {
  return (
    // Sticky in the Board page's scroll, on the card's own ground, so the rows pass under it.
    <div className={LANE_HEADING} data-zerops-lane={name}>
      <SectionHeader
        action={action}
        count={
          count === undefined ? undefined : attention ? (
            <span className="inline-flex items-center gap-2">
              {count}
              <Dot size="sm" tone="warning" />
            </span>
          ) : (
            count
          )
        }
        id={id}
        level={3}
        size="panel"
        title={name}
      />
    </div>
  );
}

/**
 * Every lane of the Board, For you first, each led by its sticky heading. The keyboard walks tasks
 * across lanes with ↑ ↓ or j k and opens their panel with Enter or Space (`activeTask`). The ended
 * lanes (On main, Live or Merged, Done) each show their latest few until the rest are asked for, in
 * place; On main's head offers the next release, Merged's says why the merge is the last step.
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
    readonly onPick: BoardView["onPick"];
  }>({ shown: [], stop: null, onPick: undefined });
  useRowMotion(list, read.state === "known");
  // A task opened by a press is where the keyboard stands from then on; one the address opened,
  // until it moves.
  const selected = board.selected ?? null;
  const onPick = board.onPick;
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
  const lanes = boardLanes(read, changes?.sections, opened);
  const shown = lanes.flatMap((lane) => lane.tasks.map((row) => row.id));
  const stop = activeTask(shown, cursor, selected);
  // What the page's keys read as they are pressed: the last paint's rows and where the keyboard
  // stands.
  useLayoutEffect(() => {
    keys.current = { shown, stop, onPick: view.onPick };
  });
  // The page's keys work as soon as it shows, wherever the focus is, unless a field types them or
  // a dialog or a menu stands over the page.
  useEffect(() => {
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
      const { shown, stop, onPick } = keys.current;
      if (stop === null) return;
      event.preventDefault();
      if (open) {
        onPick?.(stop);
        return;
      }
      const next = activeTask(shown, stop, null, step);
      if (next === null) return;
      setCursor(next);
      list.current
        ?.querySelector<HTMLElement>(`[data-zerops-task="${CSS.escape(next)}"] [role=option]`)
        ?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  if (lanes.length === 0) {
    if (read.state === "known") return <NoTasks />;
    if (read.state !== "failed") return null;
  }
  return (
    <div className={LANES_CLASS} data-zerops-surface="project-automation-board" ref={list}>
      {read.state === "failed" ? <ReadFailed board={board} words={read.words} /> : null}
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
              <LaneHeading
                attention={lane.attention}
                count={lane.count === 0 ? undefined : lane.count}
                id={heading}
                name={lane.name}
              />
            ) : (
              // The merged tasks' lane is named once HQ said where their changes stand: On main,
              // Live or Merged. Until then its heading holds its place unnamed.
              <div aria-hidden="true" className={LANE_HEADING} id={heading}>
                <Skeleton className="my-1 h-3.5 w-28" surface="card" />
              </div>
            )}
            {lane.id === "main" && board.release !== undefined ? (
              <div className={RELEASE} data-zerops-surface="board-next-release">
                <NextRelease density="line" {...board.release} />
              </div>
            ) : null}
            {lane.id === "final" && board.ending !== undefined ? (
              <Text
                className={RELEASE}
                data-zerops-surface="board-ending"
                render={<p />}
                variant="remark"
              >
                {board.ending}
              </Text>
            ) : null}
            {changes !== undefined && lane.changes.length > 0 ? (
              <BoardChangeRows changes={changes} rows={lane.changes} />
            ) : null}
            {lane.tasks.length === 0 ? null : (
              <ul aria-labelledby={heading} className={ROWS} role="listbox">
                {lane.tasks.map((row) => (
                  <TaskRow
                    board={view}
                    key={row.id}
                    option={{
                      tabIndex: row.id === stop ? 0 : -1,
                      onFocus: () => {
                        setCursor(row.id);
                      },
                    }}
                    picked={row.id === board.selected}
                    row={row}
                  />
                ))}
              </ul>
            )}
            {lane.placeholders > 0 ? <Placeholders count={lane.placeholders} /> : null}
            {lane.pendingMore ? <div aria-hidden="true" className={MORE} /> : null}
            {lane.more ? (
              // An ended lane past its latest few: opened in place, its words on the titles' edge
              // in the rows' meta ink, so it reads as the list going on rather than a link of its own.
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
                    : lane.id === "live" || lane.id === "final"
                      ? "Show earlier"
                      : `Show all ${String(lane.count)}`}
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

/**
 * The project page's Board (`compactBoard`): the few rows that need the reader, each opening the
 * Board's page at its task, or a quiet line where none does, then always the way to the Board with
 * the rest of its totals.
 */
export function CompactBoard({
  board,
  waitsFor,
  onOpenBoard,
  boardHref,
}: {
  readonly board: BoardView;
  readonly waitsFor: ReadonlyArray<string> | undefined;
  readonly onOpenBoard: (() => void) | undefined;
  readonly boardHref: string | undefined;
}) {
  const { read } = board;
  const list = useRef<HTMLDivElement | null>(null);
  useRowMotion(list, read.state === "known");
  if (read.state === "none") return null;
  const shown = read.state === "known" ? compactBoard(read.board) : null;
  return (
    <div
      className="relative grid min-w-0"
      data-zerops-surface="project-automation-board"
      ref={list}
    >
      {read.state === "failed" ? (
        <ReadFailed board={board} words={read.words} />
      ) : read.state === "reading" ? (
        compactPredicted(read.predicted) === 0 ? null : (
          <Placeholders count={compactPredicted(read.predicted)} />
        )
      ) : shown?.quiet === "no-tasks" ? (
        waitsFor === undefined ? null : (
          <NoTasks waitsFor={waitsFor} />
        )
      ) : shown?.quiet === "nothing-waits" ? (
        // Tasks on the Board, none of them the reader's to act on: said once, quietly.
        <Text className="m-0 px-2.5 pt-1.5 pb-2" render={<p />} variant="description">
          Nothing waits for you.
        </Text>
      ) : (
        <ul className={ROWS}>
          {shown?.rows.map((row) => (
            <TaskRow board={board} key={row.id} picked={false} row={row} />
          ))}
        </ul>
      )}
      {/* Always its foot: the way to the Board's page, its sources and its history. */}
      <OpenBoard href={boardHref} onOpen={onOpenBoard} totals={shown?.totals ?? null} />
    </div>
  );
}

/** "Open the Board", across the card's foot, with the whole Board's totals at its end. */
function OpenBoard({
  href,
  onOpen,
  totals,
}: {
  readonly href: string | undefined;
  readonly onOpen: (() => void) | undefined;
  readonly totals: string | null;
}): ReactNode {
  const words = (
    <>
      <Text className="col-span-2 col-start-1 min-w-0" render={<span />} truncate variant="heading">
        Open the Board
      </Text>
      <span className="col-start-3 flex items-center gap-1.5 ps-3 text-line text-muted-foreground tabular-nums">
        {totals}
        <ChevronRightIcon aria-hidden="true" className="size-4" />
      </span>
    </>
  );
  return (
    <div className={cn(ROWS, "mt-0.5")}>
      <div className={ROW}>
        {href === undefined ? (
          <Row
            className={FOOT}
            columns
            data-zerops-surface="project-board-open"
            onClick={onOpen}
            pressable={onOpen !== undefined}
            render={<button type="button" />}
          >
            {words}
          </Row>
        ) : (
          <Row
            className={FOOT}
            columns
            data-zerops-surface="project-board-open"
            onClick={(event) => {
              if (onOpen === undefined) return;
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
              event.preventDefault();
              onOpen();
            }}
            pressable={onOpen !== undefined}
            render={<a href={href} />}
          >
            {words}
          </Row>
        )}
      </div>
    </div>
  );
}

/**
 * A lane's rows: one grid whose columns run down it — the lead, the words, the press — every row
 * 2 px from the next, no rule between them: the lane's heading parts the groups.
 */
const ROWS =
  "m-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_auto] gap-y-0.5 p-0 [--row-pad-x:--spacing(2.5)] [--row-pad-y:--spacing(2.5)]";

/**
 * A row: its press across it, its one press at its end over it. It stays lit while its press is
 * pointed at, unless it stands picked.
 */
const ROW =
  "group/task relative col-span-full grid min-w-0 grid-cols-subgrid [&:hover>[data-press]:not([data-picked])]:bg-item-hover";
const PRESS = "row-start-1 items-center";
const FOOT = "row-start-1 min-h-11 items-center";

/** Who has it, or its mark: one 24 px slot, so every title starts on one edge. */
const LEAD = "col-start-1 row-start-1 me-3 grid size-6 place-items-center";

/** The title, and its one line under it. */
const TEXT = "col-start-2 row-start-1 grid min-w-0";
const TITLE =
  "truncate text-body leading-5 font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal";
const META = "truncate text-line leading-4.5 text-muted-foreground tabular-nums";

/** The reader's one press, on the row's end, inside its ground. */
const SEAT = "z-1 col-start-3 row-start-1 ms-3 me-2.5 self-center justify-self-end";

/**
 * The lanes: each a group, 24 px under the last — with its heading's room, its words stand more than
 * twice as far from the rows above as from its own.
 */
const LANES_CLASS = "relative grid min-w-0 grid-cols-[minmax(0,1fr)]";
const LANE = "grid min-w-0 [&+&]:mt-6";
/** A lane's heading on the rows' edge, hugging its first row, held at the top as its rows scroll. */
const LANE_HEADING = "sticky top-0 z-2 bg-card px-2.5 pt-1";

/** An ended lane past its latest few, and its stand-in while read. */
const MORE = "flex min-h-8 items-center ps-11.5 pe-2.5 pt-0.5";

/**
 * The next release on On main's head, and why Merged is the last lane on Merged's:
 * between the heading and its first row, on the rows' edge.
 */
const RELEASE = "px-2.5 pt-1 pb-2";

/** A line in the card: the read that failed. */
const LINE = "flex min-h-10 items-center gap-2 px-2.5 py-1.5";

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
  line: LINE,
} as const;
