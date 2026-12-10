/**
 * The Board's rows, on its page: its lanes, one per stop of the work, plain, each led by its
 * heading, on the page's one left edge. Every piece of work is one row in one grammar, a task and
 * the Draft it made alike: who holds it now — a Mate's face, a person's avatar — else the glyph of
 * the phase it stands in (`rowLead`, `changeRowHolder`), its title, change number, state, and a press
 * where the Board offers one (`rowLook`); its words never repeat its lane's name, which its
 * heading says. What HQ asks the reader for wears the waits-on-you mark on its phase glyph, in its
 * stop's lane; Needs you is the menu's list. The keyboard walks every row (↑ ↓ or j k): Enter opens
 * a task's panel or a change's review.
 */
import { liveSince, type LiveVersion } from "@t3tools/client-runtime/zerops";
import { PLACE_STOP, WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { WORK_ASK_PRESSES } from "@t3tools/client-runtime/zerops/work/workStep";
import type { MateMarkState } from "@t3tools/shared/brand";
import {
  CREW_WORDS,
  crewBudgetWord,
  crewHoursWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { ArrowUpRightIcon, ChevronDownIcon, ClockIcon, DollarSignIcon } from "lucide-react";

import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { BoardFace } from "~/zerops/useBoardTasks";
import { useAskMateToFix, type FixProblem } from "~/zerops/fixRequest";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { cn } from "~/lib/utils";

import { Badge } from "../../ui/badge";
import { Button, InlineButton } from "../../ui/button";
import { Collapsible, CollapsiblePanel } from "../../ui/collapsible";
import { Dot } from "../../ui/dot";
import { Failure } from "../../ui/failure";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/menu";
import { Row } from "../../ui/row";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { StateWord } from "../../ui/state-word";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { StopGlyph, stopInk } from "../../ui/stops";
import { CrewMeter, HolderMark, PutMark, useHolderMood, useTaskLife } from "../board/TaskLine";
import { holderWords, type NamedHolder } from "../board/taskLife.logic";
import { MergedGate } from "../board/MergedGate";
import { useRowMotion } from "./useRowMotion";
import type { HeadingLineView } from "@t3tools/client-runtime/data/projections/work";
import { Loading } from "../../ui/loading";
import type { BoardChangesView, BoardVerbs, BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import type { TakeMenu } from "./takeMenu.logic";
import type {
  BoardOrigin,
  BoardRow,
  HeadingPress,
  Lane,
} from "@t3tools/client-runtime/data/projections/work";
import {
  NO_TASKS_WORDS,
  activeTask,
  boardLanes,
  changeLead,
  changeRowAsk,
  livePick,
  rowLead,
  rowLook,
  taskStageWords,
  taskVerbs,
  type BoardChangeItem,
  type BoardItem,
  type BoardStages,
  type RowLead,
  type RowLook,
  type TaskVerb,
  TAKEN_TASK_PRESSES,
  LANE_STOP,
} from "./taskBoard.logic";

const RESTS: RowPress = { kind: "idle" };
const NO_VERSIONS: ReadonlyArray<LiveVersion> = [];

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

/**
 * The row's change number, crew count, the colleague it waits on and where its work stands, with
 * its recorded details on hover. Nothing here is a press.
 */
export function WorkStateLine({ look, mark }: { readonly look: RowLook; readonly mark: boolean }) {
  const { word, phase, ink, number, reason, asks, state } = look;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0 items-center gap-2" />}>
        {mark && phase !== null ? (
          <StopGlyph label={WORK_PHASE_WORDS[phase]} stop={phase} tone={ink} waits={asks} />
        ) : null}
        {number === null || phase === null ? null : (
          <span className={cn("shrink-0 text-line tabular-nums", stopInk(phase, ink))}>
            {number}
          </span>
        )}
        <CrewMeter life={look} />
        {state === null || state.word === null ? null : (
          <StateWord pulse={state.pulse} tone={state.tone}>
            {state.word}
          </StateWord>
        )}
        {word === null ? null : (
          <span
            className={
              word.tone !== "failed"
                ? META
                : reason === null
                  ? // A refusal can be a sentence: alone on its line it wraps in the slot, never
                    // runs out of it under the row's press.
                    "line-clamp-2 min-w-0 text-line leading-4.5 wrap-anywhere text-status-failed-text"
                  : cn(META, "shrink-0 text-status-failed-text")
            }
            role={word.tone === "failed" ? "alert" : undefined}
          >
            {word.text}
          </span>
        )}
        {reason === null ? null : (
          <span className="line-clamp-2 min-w-0 text-line leading-4.5 wrap-anywhere text-muted-foreground">
            {reason}
          </span>
        )}
      </TooltipTrigger>
      <TooltipPopup>{look.said}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * **Take**: into the reader's one Mate at once; where they have several, or a Mate of theirs has a
 * crew that can take it, a choice (`takeMenu`): each Mate by its name, under it its crews, and at
 * the foot what a crew's task may use.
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
  const menu = verbs.takeMenuOf(row.id);
  if (menu.kind === "press")
    return (
      <Button
        aria-label={`Take “${row.title}” into ${menu.mate.name}`}
        onClick={() => {
          verbs.onTake(row.id, menu.mate.projectId);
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
      <MenuPopup align="end" width={menu.mayUse === null ? "sm" : "fit"}>
        <MenuGroup>
          <MenuGroupLabel>Take it into</MenuGroupLabel>
          {menu.mates.map((mate) => (
            <Fragment key={mate.projectId}>
              <MenuItem
                onClick={() => {
                  verbs.onTake(row.id, mate.projectId);
                }}
              >
                {mate.name}
              </MenuItem>
              {mate.crews.map((crew) => (
                <MenuItem
                  inset
                  key={crew.crewId}
                  onClick={() => {
                    verbs.onGive(row.id, mate.projectId, crew.crewId);
                  }}
                >
                  <span className="min-w-0 truncate">{crew.name}</span>
                </MenuItem>
              ))}
            </Fragment>
          ))}
        </MenuGroup>
        {menu.mayUse === null ? null : (
          <>
            <MenuSeparator />
            <MayUseLine mayUse={menu.mayUse} />
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}

/** What a crew's task may use, as the Crew tab's controls print it: words, never a control. */
function MayUseLine({
  mayUse,
}: {
  readonly mayUse: NonNullable<Extract<TakeMenu, { readonly kind: "menu" }>["mayUse"]>;
}) {
  const { values, showsMoney } = mayUse;
  return (
    <Text className="flex items-center gap-2.5 px-2 py-1.5 whitespace-nowrap" variant="meta">
      {CREW_WORDS.mayUse}
      {showsMoney ? (
        <span className="inline-flex items-center gap-0.5">
          <DollarSignIcon aria-hidden="true" className="size-3.5 shrink-0" />
          {crewBudgetWord(values.budgetUsd)}
        </span>
      ) : null}
      <span className="inline-flex items-center gap-1">
        <ClockIcon aria-hidden="true" className="size-3.5 shrink-0" />
        {crewHoursWord(values.timeLimitHours)}
      </span>
      <span>{values.asksFirst ? CREW_WORDS.asksFirst : CREW_WORDS.startsWithoutAsking}</span>
    </Text>
  );
}

/** The press that answers a need that broke, as every list of what waits says it. */
const DROP_THE_NEED = WORK_ASK_PRESSES["broken-need"].label();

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
        {DROP_THE_NEED}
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
        {DROP_THE_NEED}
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
    case "approve":
      return (
        <Button
          aria-label={`Accept “${row.title}”`}
          onClick={() => {
            verbs.onApprove(row.id);
          }}
          size={size}
          variant={variant}
        >
          {WORK_ASK_PRESSES.approve.label()}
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
    case "retry":
      // The same press a change's row offers on HQ's `retry` ask (`RetryChangeTask`).
      return (
        <Button
          className="max-w-40 wrap-anywhere whitespace-normal"
          onClick={() => {
            verbs.onRetry(row.id);
          }}
          size={size}
          variant={variant}
        >
          {WORK_ASK_PRESSES.retry.label(holderName(row, faceOfRow(row, board)) ?? "its Mate")}
        </Button>
      );
    case "answer":
      // Answered on the Board: its panel, its field focused; else in its conversation.
      return row.answer !== undefined && board.onPick !== undefined ? (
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
 * One row of the Board, in the pill's list's anatomy: one press across it — which opens what the
 * row is beside the page, `onOpen` — the face of who has it (`TaskRowLead`), its title, and at its end what its
 * card says of where it stands (`RowWords`); past that the reader's press where the Board offers
 * one (`end`), a press of its own.
 */
function BoardItemRow({
  rowKey,
  mark,
  title,
  words,
  end,
  onOpen,
  picked = false,
  option,
  task,
  state,
}: {
  /** The key the keyboard finds the row by. */
  readonly rowKey: string;
  readonly mark: ReactNode;
  readonly title: string;
  readonly words: ReactNode;
  readonly end: ReactNode;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly picked?: boolean;
  readonly option: RowOption;
  /** The task it is, for its panel to hand the keyboard back to it. */
  readonly task?: string | undefined;
  readonly state?: string | undefined;
}) {
  // A title cut at the row's end says itself whole on the row's hover and focus.
  const titleRef = useRef<HTMLSpanElement | null>(null);
  const [whole, setWhole] = useState(false);
  return (
    <li
      className={ROW}
      data-state={state}
      data-zerops-row={rowKey}
      data-zerops-task={task}
      role="none"
    >
      <Tooltip
        onOpenChange={(next) => {
          const cut = titleRef.current;
          setWhole(next && cut !== null && cut.scrollWidth > cut.clientWidth);
        }}
        open={whole}
      >
        <TooltipTrigger
          render={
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
              <span className={LEAD}>{mark}</span>
              <Text className={TITLE} ref={titleRef} render={<span />} truncate variant="heading">
                {title}
              </Text>
              <span className={WORDS}>{words}</span>
            </Row>
          }
        />
        <TooltipPopup align="start">{title}</TooltipPopup>
      </Tooltip>
      {end === null ? null : <span className={SEAT}>{end}</span>}
    </li>
  );
}

/**
 * Who asked for a row's work, or where it came from, at the end of its words: a person's face and
 * name, or a source's mark and words, with the way out where it has an address.
 */
function OriginMark({ origin }: { readonly origin: BoardOrigin }) {
  const words = origin.putBy ?? origin.words;
  if (words === "") return null;
  return (
    <span className="ms-auto flex min-w-0 max-w-44 shrink items-center gap-1.5 ps-2">
      <PutMark putBy={{ kind: "origin", origin }} />
      <span className="truncate">{words}</span>
      {origin.url === null ? null : (
        <ArrowUpRightIcon aria-hidden="true" className="size-3 shrink-0" />
      )}
    </span>
  );
}

/**
 * A row's end: its crew's count, the colleague it waits on as a mark, the face of the Mate that
 * works on it (`holder`), and its card's words in the pill's muted ink (a failure's in its own),
 * its recorded details on hover. Nothing here presses.
 */
function RowWords({
  look,
  age,
  from,
}: {
  readonly look: RowLook;
  /** How long it has stood where it is ("2 d"); empty where not known. */
  readonly age: string;
  /** Who asked for it, or where it came from; `null` where nothing says. */
  readonly from: ReactNode;
}) {
  const { word, reason, state, number } = look;
  const failed = word?.tone === "failed";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="flex w-full min-w-0 items-center gap-x-2 text-line text-muted-foreground tabular-nums @max-xl:flex-wrap" />
        }
      >
        {number === null ? null : <span className="shrink-0">{number}</span>}
        <CrewMeter life={look} />
        {state === null || state.word === null ? null : (
          <StateWord
            // A failure's why is read whole on a phone: its own line under the row's words.
            className={state.tone === "danger" ? WHOLE_ON_PHONE : undefined}
            pulse={state.pulse}
            tone={state.tone}
            wrap={state.tone === "danger" ? "container" : undefined}
          >
            {state.word}
          </StateWord>
        )}
        {word === null ? null : (
          <Text
            className={failed ? `${WHOLE_ON_PHONE} ${WRAP_ON_PHONE}` : undefined}
            render={<span role={failed ? "alert" : undefined} />}
            truncate={!failed}
            variant={failed ? "error" : "meta"}
          >
            {reason === null ? word.text : `${word.text} · ${reason}`}
          </Text>
        )}
        {age === "" ? null : <span className="shrink-0">{age}</span>}
        {from}
      </TooltipTrigger>
      <TooltipPopup>{look.said}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * The presses a row offers: Accept on HQ's `approve` ask, Take, and Let its Mate try again on HQ's `retry` ask, as a change's
 * row does. Every other move of the reader's is said by the row's word and pressed in the task's
 * panel or the change's review, which the row opens.
 */
/** A failure's words on a narrow Board: a line of their own, wrapped; one line cut where wide. */
const WHOLE_ON_PHONE = "@max-xl:order-first @max-xl:basis-full @max-xl:items-baseline";
const WRAP_ON_PHONE = "@max-xl:[text-wrap-style:pretty] @xl:truncate";

const ROW_VERBS: ReadonlySet<TaskVerb> = new Set(["approve", "take", "retry"]);

/**
 * What leads a task's row wherever the Board's rows stand (its lanes, a project's Overview card):
 * the face of who holds it in its menu's mood, else, where nobody holds it, its stop's glyph, else
 * its own mark for its outcome (`HolderMark`).
 */
export function TaskRowLead({
  lead,
  look,
  face,
  state,
  holderWords,
  size,
}: {
  readonly lead: RowLead;
  readonly look: RowLook;
  readonly face: BoardFace | undefined;
  readonly state: MateMarkState;
  readonly holderWords: string | null;
  readonly size: 20 | 24;
}) {
  const { phase, ink, asks } = look;
  if (lead.kind === "glyph" && lead.glyph !== "failed" && phase !== null)
    return <StopGlyph label={WORK_PHASE_WORDS[phase]} stop={phase} tone={ink} waits={asks} />;
  return (
    <HolderMark
      face={face}
      lead={lead}
      size={size}
      state={state}
      words={lead.kind === "mate" ? holderWords : null}
    />
  );
}

/**
 * One task of the Board, in its lane, in the grammar of every row: its `#N` once it has a Draft,
 * else the Board's mark, its title, its card's words, and Take or Let its Mate try again where the
 * Board offers it.
 */
function TaskItem({
  row,
  board,
  heading,
  option,
  stages,
}: {
  readonly row: BoardRow;
  /** The name of the lane's heading over it, which its words never say again. */
  readonly heading: string;
  readonly board: BoardView;
  readonly option: RowOption;
  readonly stages: BoardStages | undefined;
}) {
  const { verbs } = board;
  const face = faceOfRow(row, board);
  const stage = taskStageWords(row, stages);
  const { life, state, holderWords: holding } = useTaskLife(row, face, null, stage);
  const press = verbs?.pressOf(row.id) ?? RESTS;
  const { primary } = taskVerbs({
    row,
    offer: verbs?.offerOf(row.id),
    press,
  });
  const picked = row.id === board.selected;
  const verb =
    verbs === undefined || primary === null || !ROW_VERBS.has(primary) ? null : (
      <VerbPress board={board} row={row} variant="secondary" verb={primary} verbs={verbs} />
    );
  const pick = board.onPick;
  // Picked, its panel holds the press: one press for one act, the row's room kept.
  const end =
    verb === null ? null : (
      <span aria-hidden={picked ? true : undefined} className={cn(picked && "invisible")}>
        {verb}
      </span>
    );
  const look = rowLook({
    item: { kind: "task", life, press, row },
    stage,
    age: row.age,
    heading,
  });
  return (
    <BoardItemRow
      end={end}
      mark={
        <TaskRowLead
          face={face}
          holderWords={holding}
          lead={rowLead(row)}
          look={look}
          size={20}
          state={state}
        />
      }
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
      words={<RowWords age={row.age} from={<OriginMark origin={row.origin} />} look={look} />}
    />
  );
}

/**
 * A change on the Board in the grammar of every row, one row with the task it became where the
 * Board holds it, titled by the task: its `#N`, its title and its card's words. Pressing the row
 * opens its task's sheet where a task made it, else its own.
 */
function ChangeItem({
  item,
  board,
  changes,
  heading,
  option,
}: {
  readonly item: BoardChangeItem;
  /** The name of the lane's heading over it, which its words never say again. */
  readonly heading: string;
  readonly board: BoardView;
  readonly changes: BoardChangesView;
  readonly option: RowOption;
}) {
  const { change, task } = item;
  const { pull } = change;
  const mate = changes.mateOf(pull.mateProjectId);
  // Its face only once the Mate's face is read, as a task's row draws it: a letter of another
  // read's name would stand there first and change under the reader.
  const face: BoardFace | undefined =
    mate?.tint === undefined ? undefined : { name: mate.name, tint: mate.tint, shape: mate.shape };
  const lead = task?.status === "failed" ? rowLead(task) : changeLead(item);
  const mood = useHolderMood(lead.kind === "mate" ? pull.mateProjectId : null, face).state;
  // A move that is the reader's puts its Mate's face in the needs mood, whatever its menu says.
  const state = lead.kind === "mate" && lead.state === "needs" ? "needs" : mood;
  // Whose it is, in the words a task's face says it in.
  const named: NamedHolder | null =
    mate === undefined || mate.automated === true || mate.name === change.who
      ? { kind: "pool", name: mate?.name ?? change.who }
      : { kind: "person", name: change.who === "You" ? "you" : change.who, mate: mate.name };
  // The change a task became opens as that task's sheet, where the Board picks its tasks
  // (`taskSheetChange` decides which sheet that is); a change no task made, as its own.
  const open = (from: HTMLElement) => {
    if (task !== null && board.onPick !== undefined) board.onPick(task.id);
    else changes.onOpenChange(pull, from);
  };
  const look = rowLook({ item, age: task?.age ?? item.age ?? "", heading });
  const ask = changeRowAsk(item);
  return (
    <BoardItemRow
      end={
        ask === null || mate === undefined ? null : (
          <AskChangeMate ask={ask} item={item} mateName={mate.name} />
        )
      }
      mark={
        <TaskRowLead
          face={face}
          holderWords={holderWords(named, null)}
          lead={lead}
          look={look}
          size={20}
          state={state}
        />
      }
      onOpen={open}
      option={option}
      picked={task !== null && task.id === board.selected}
      rowKey={item.key}
      state={`change:${String(pull.number)}`}
      task={task?.id}
      title={change.title}
      words={
        <RowWords
          age={task?.age ?? item.age ?? ""}
          from={task === null ? null : <OriginMark origin={task.origin} />}
          look={look}
        />
      }
    />
  );
}

/** What a change row's press (`changeRowAsk`) writes into its Mate's composer: the failure. */
function changeAskProblem(ask: "retry" | "fix", item: BoardChangeItem): FixProblem {
  const { change, task } = item;
  if (ask === "retry" && task !== null)
    return {
      what: `The task “${task.title}” failed.`,
      at: task.endedAt,
      error: task.why ?? undefined,
      ask: "Find out why and try the task again.",
    };
  const status = item.stage ?? change.status;
  return {
    what: `The merged change ${change.numberLabel} “${change.title}” failed: ${status.word}.`,
    error: status.build?.kind === "failed" ? (status.build.reason ?? undefined) : undefined,
    ask: "Find out why and fix it.",
  };
}

/** HQ's Work ask on a change's row opens the affected Mate's composer with the failure and branch. */
function AskChangeMate({
  ask,
  item,
  mateName,
}: {
  readonly ask: "retry" | "fix";
  readonly item: BoardChangeItem;
  readonly mateName: string;
}) {
  const { pull } = item.change;
  const person = useHqProjectPerson(pull.mateProjectId);
  const conversation = useMateConversationOffers(null, person?.entry);
  const askMateToFix = useAskMateToFix();
  if (!conversation.write) return null;
  return (
    <Button
      className="max-w-40 wrap-anywhere whitespace-normal"
      onClick={() =>
        askMateToFix(
          pull.mateProjectId,
          {
            ...changeAskProblem(ask, item),
            about: { kind: "change", repo: pull.repository, number: pull.number },
          },
          { branch: pull.branch, repositoryUrl: pull.repositoryUrl },
        )
      }
      size="sm"
      variant="secondary"
    >
      {WORK_ASK_PRESSES[ask].label(mateName)}
    </Button>
  );
}

const ALL_VERSIONS = "All versions";

/**
 * Live's version, beside its count: the one whose changes the lane holds, else all of them,
 * opening every version production ran, newest first, each with how many rows Live holds once it
 * is picked (`brought`); production's own is marked, and each says when it was released on hover.
 */
function LiveVersionPicker({
  versions,
  brought,
  picked,
  onPick,
}: {
  readonly versions: ReadonlyArray<LiveVersion>;
  readonly brought: ReadonlyMap<string, number>;
  /** `null`: none picked, Live holds every change that is live. */
  readonly picked: string | null;
  readonly onPick: (tag: string | null) => void;
}) {
  const label = picked ?? ALL_VERSIONS;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button aria-label={`Live, ${label}: pick a version`} size="sm" variant="sidebar" />
        }
      >
        <span className="text-line tabular-nums">{label}</span>
        <ChevronDownIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup
          onValueChange={(tag: string) => {
            onPick(tag === ALL_VERSIONS ? null : tag);
          }}
          value={label}
        >
          <MenuRadioItem closeOnClick value={ALL_VERSIONS}>
            <span className="flex items-center gap-2.5">
              <span aria-hidden="true" className="size-2" />
              <span className="min-w-0 flex-1">{ALL_VERSIONS}</span>
            </span>
          </MenuRadioItem>
          {versions.map((version) => (
            <Tooltip key={version.tag}>
              <TooltipTrigger render={<MenuRadioItem closeOnClick value={version.tag} />}>
                <span className="flex items-center gap-2.5">
                  {version.live ? (
                    <span className={cn("flex", stopInk(PLACE_STOP.production))}>
                      <Dot aria-label="Production runs it" tone="current" />
                    </span>
                  ) : (
                    <span aria-hidden="true" className="size-2" />
                  )}
                  <span className="min-w-0 flex-1">{version.tag}</span>
                  {brought.has(version.tag) ? (
                    <Badge count>{brought.get(version.tag)}</Badge>
                  ) : null}
                </span>
              </TooltipTrigger>
              <TooltipPopup side="right">{version.when}</TooltipPopup>
            </Tooltip>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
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
              <Skeleton className="h-5 w-8" surface="card" />
            </span>
            <span className={TITLE}>
              <Skeleton className="h-3.5 w-1/2" surface="card" />
            </span>
            <span className={WORDS}>
              <Skeleton className="h-3 w-20" surface="card" />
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

/**
 * A lane's head, as the pill's list heads a stop: its glyph, its name and its count, or what its
 * count says ("3 this week"), in the muted meta ink; its one action after them.
 */
export function LaneHeading({
  id,
  lane,
  name,
  count,
  line,
  action,
}: {
  readonly id?: string | undefined;
  /** The Board's lane it heads, by which its moves are found (`useRowMotion`) and its glyph drawn. */
  readonly lane?: Lane | undefined;
  readonly name: string;
  readonly count?: string | number | undefined;
  /** What its phase's heading says of it beside its count (`HeadingLine`). */
  readonly line?: ReactNode;
  /** Its one action, right after its count (the sources' *Add*). */
  readonly action?: ReactNode;
}) {
  const stop = lane === undefined ? null : LANE_STOP[lane];
  return (
    <div className={LANE_HEADING} data-zerops-lane={lane}>
      <Text className="flex h-7 min-w-0 items-center gap-2" id={id} render={<h3 />} variant="meta">
        {stop !== null ? <StopGlyph label={name} stop={stop} /> : null}
        {name}
        {count === undefined ? null : <span>{count}</span>}
      </Text>
      {line}
      {action}
    </div>
  );
}

/**
 * A phase heading's one line (`boardHeadingView`): its words in the description ink, a problem in
 * the failed ink with its dot, and its one quiet press where the reader may press it.
 */
function HeadingLine({
  view,
  onAct,
}: {
  readonly view: HeadingLineView;
  readonly onAct: ((press: HeadingPress) => void) | undefined;
}) {
  const { press } = view;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3">
      {view.words === null ? null : view.tone === "danger" ? (
        <StateWord tone="danger">{view.words}</StateWord>
      ) : (
        <Text render={<span />} variant="remark">
          {view.words}
        </Text>
      )}
      {press === null || onAct === undefined ? null : (
        <Button
          onClick={() => {
            onAct(press);
          }}
          size="xs"
          variant="ghost-muted"
        >
          {press.label}
        </Button>
      )}
    </span>
  );
}

/**
 * The Board's lanes, each led by its heading; an ended lane shows its latest few until the rest
 * are asked for, in place. The keyboard walks every row across the lanes with ↑ ↓ or j k and opens
 * one with Enter or Space (`activeTask`).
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
  // History stands folded to its counts until the reader opens it.
  const [historyOpen, setHistoryOpen] = useState(false);
  // The row the keyboard stands on: the task picked, else the one focused last, else the first.
  const [cursor, setCursor] = useState<string | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const ids = useId();
  const keys = useRef<{
    readonly shown: ReadonlyArray<string>;
    readonly stop: string | null;
  }>({ shown: [], stop: null });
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
  // The version Live holds: the one the reader picked; none picked, every change that is live.
  const [pickedTag, setPickedTag] = useState<string | null>(null);
  const versions = board.versions === "reading" ? NO_VERSIONS : (board.versions ?? NO_VERSIONS);
  const version = useMemo(() => livePick(versions, pickedTag), [versions, pickedTag]);
  // Live's line while no version is picked: what Production runs and since when.
  const since = liveSince(versions);
  const { lanes, known, brought, empty } = boardLanes(
    read,
    changes?.sections,
    opened,
    undefined,
    changes?.stages,
    board.versions === "reading" ? "reading" : version,
    board.headings === undefined || board.headings.views === "reading"
      ? undefined
      : board.headings.views,
    changes?.failure,
  );
  // Primed from the lanes' first paint, placeholders or rows: as the read lands, its rows arrive in
  // their lanes' places and the headings below glide to theirs.
  useRowMotion(list, lanes.length > 0);
  const keyOf = (item: BoardItem) => item.key;
  const shown = lanes
    .filter((lane) => lane.id !== "history" || historyOpen)
    .flatMap((lane) => [...lane.items, ...(lane.open ? lane.rest : [])].map(keyOf));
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
  const itemRow = (item: BoardItem, heading: string) =>
    item.kind === "task" ? (
      <TaskItem
        board={view}
        heading={heading}
        key={item.key}
        option={optionOf(item.key)}
        row={item.row}
        stages={changes?.stages}
      />
    ) : changes === undefined ? null : (
      <ChangeItem
        board={view}
        changes={changes}
        heading={heading}
        item={item}
        key={item.key}
        option={optionOf(item.key)}
      />
    );
  if (lanes.length === 0) {
    if (empty === "none") return <NoTasks />;
    // While its rows are read the Board stands as rows to come, never a blank page.
    if (empty === "reading") return <Loading count={6} label="Reading the Board" shape="rows" />;
  }
  return (
    <div className={LANES_CLASS} data-zerops-surface="project-automation-board" ref={list}>
      {read.state === "failed" ? <ReadFailed board={board} words={read.words} /> : null}
      {changes?.failure === undefined ? null : (
        <div className={LINE}>
          <Failure cause={changes.failure} role="alert" size="line" />
        </div>
      )}
      {lanes.map((lane) => {
        const heading = `${ids}-${lane.id}`;
        const history = lane.id === "history";
        const folded = history && !historyOpen;
        const ended = [...lane.items, ...lane.rest];
        const stopped = ended.filter(
          (item) => item.kind === "task" && item.row.status !== "done",
        ).length;
        return (
          <section
            aria-labelledby={heading}
            className={LANE}
            data-zerops-board={lane.name}
            key={lane.id}
          >
            <LaneHeading
              action={
                history ? (
                  <InlineButton
                    aria-expanded={historyOpen}
                    onClick={() => {
                      setHistoryOpen((was) => !was);
                    }}
                    tone="muted"
                  >
                    {historyOpen ? "Hide" : "Show"}
                    <ChevronDownIcon
                      aria-hidden="true"
                      className={cn(
                        "transition-transform duration-150",
                        historyOpen && "rotate-180",
                      )}
                    />
                  </InlineButton>
                ) : !known ? undefined : lane.id === "live" && versions.length > 0 ? (
                  <>
                    {version === undefined && since !== null ? (
                      <span className="text-line text-muted-foreground tabular-nums">{since}</span>
                    ) : null}
                    <LiveVersionPicker
                      brought={brought}
                      onPick={setPickedTag}
                      picked={version?.tag ?? null}
                      versions={versions}
                    />
                  </>
                ) : undefined
              }
              count={
                history
                  ? `Done ${String(ended.length - stopped)} · Stopped ${String(stopped)}`
                  : lane.count
              }
              id={heading}
              lane={lane.id}
              line={
                !known || lane.heading === undefined ? undefined : (
                  <HeadingLine onAct={board.headings?.onAct} view={lane.heading} />
                )
              }
              name={lane.name}
            />
            {lane.id === "merged" && known && board.gate !== undefined ? (
              <MergedGate
                acts={board.gate.acts}
                ask={board.gate.ask}
                steps={board.gate.steps}
                view={board.gate.view}
              />
            ) : null}
            {folded ? null : lane.items.length === 0 ? null : (
              <ul aria-labelledby={heading} className={ROWS} role="listbox">
                {lane.items.map((item) => itemRow(item, lane.name))}
              </ul>
            )}
            {folded || lane.rest.length === 0 ? null : (
              // The rest, opened and shut in place: its room eases open and what stands under it
              // moves with it. The grounds reach past the page's edge as the rows' above do.
              <div className="-mx-2.5">
                <Collapsible open={lane.open}>
                  <CollapsiblePanel>
                    <ul
                      aria-labelledby={heading}
                      className={cn(ROWS, "mx-0 pt-0.5")}
                      role="listbox"
                    >
                      {lane.rest.map((item) => itemRow(item, lane.name))}
                    </ul>
                  </CollapsiblePanel>
                </Collapsible>
              </div>
            )}
            {lane.note === undefined ? null : (
              <Text className={LINE} render={<p />} variant="remark">
                {lane.note}
              </Text>
            )}
            {lane.placeholders > 0 ? <Placeholders count={lane.placeholders} /> : null}
            {!folded && lane.more ? (
              // An ended lane past its latest few: opened in place, its words on the titles' edge
              // in the rows' line ink, so it reads as the list going on rather than a link of its own.
              <Text className={MORE} render={<div />} variant="remark">
                <InlineButton
                  aria-expanded={lane.open}
                  onClick={() => {
                    setOpened((was) => {
                      const next = new Set(was);
                      if (!next.delete(lane.id)) next.add(lane.id);
                      return next;
                    });
                  }}
                  tone="muted"
                >
                  {lane.open ? "Show fewer" : `Show ${String(lane.earlier)} earlier`}
                  <ChevronDownIcon
                    aria-hidden="true"
                    className={cn("transition-transform duration-150", lane.open && "rotate-180")}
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
 * A Board with no task yet, as a group of its own on the lanes' edge, built as the groups at the
 * page's foot are: that it holds none, what a task is for and how one gets here and gets done.
 */
function NoTasks() {
  return (
    <section className={LANE} data-zerops-board={NO_TASKS_WORDS.name}>
      <LaneHeading name={NO_TASKS_WORDS.name} />
      <Text className="m-0 max-w-[76ch] pt-0.5 pb-2" render={<p />} variant="description">
        {NO_TASKS_WORDS.none}
      </Text>
    </section>
  );
}

/**
 * A lane's rows, as the pill's list draws its: one grid whose columns run down it — the `#N`, the
 * title, the card's words, the press — every row 2 px from the next, no rule between them: the
 * lane's head parts the groups. Its grounds reach past the page's edge by their own padding, so
 * every `#N` stands on its head's glyph's edge, and every title on one edge down the lane.
 */
const ROWS =
  "-mx-2.5 my-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-y-0.5 p-0 [--row-pad-x:--spacing(2.5)] [--row-pad-y:--spacing(3)]";

/**
 * A row: its press across it, its end over it. It stays lit while its press is pointed at, unless
 * it stands picked.
 */
const ROW =
  "group/task relative col-span-full grid min-w-0 grid-cols-subgrid [&:hover>[data-press]:not([data-picked])]:bg-item-hover";
const PRESS = "col-span-full row-start-1 grid grid-cols-subgrid items-center";

/**
 * The `#N` or the Board's mark, in one column as wide as a two-figure `#N` with its gap and the
 * row's own padding (a subgrid's first track holds it), so every title starts on one edge down the
 * page; a longer `#N` widens its own lane.
 */
const LEAD =
  "col-start-1 row-start-1 me-3 flex size-6 items-center justify-center @max-xl:row-span-2 @max-xl:self-start";
const TITLE = "col-start-2 row-start-1 min-w-0";
/**
 * The card's words at the row's end, right-aligned; a press after them keeps its own column. The
 * column runs down the lane, so its widest words never take more than two fifths of the lanes'
 * width: on a phone one long failure would otherwise cut every title above and below it.
 */
const WORDS =
  "col-start-3 row-start-1 ms-4 flex w-[min(24rem,42cqi)] min-w-0 items-center @max-xl:col-start-2 @max-xl:row-start-2 @max-xl:ms-0 @max-xl:w-auto";

/** The row's end, inside its ground: the reader's press. */
const SEAT = "z-1 col-start-4 row-start-1 ms-3 me-2.5 self-center justify-self-end";

/**
 * The lanes: each a group 32 px under the last, its head hugging its rows, so its words stand
 * more than twice as far from the rows above as from its own.
 */
const LANES_CLASS = "@container relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6";
/** A lane, on the page's edge: its head's glyph and its rows' `#N` stand on one edge. */
const LANE = "grid min-w-0 gap-0.5 border-rule border-t pt-4";
/** A lane's head on the page's edge, hugging its first row. */
const LANE_HEADING = "flex min-w-0 flex-wrap items-center gap-x-3";

/** A row's quiet words on the Overview's card and the Board's other lists. */
const META = "truncate text-line leading-4.5 text-muted-foreground tabular-nums";

/** An ended lane past its latest few, on the titles' edge, and its stand-in while read. */
const MORE = "flex min-h-8 items-center";

/** A line of the Board's: a read that failed. */
const LINE = "flex min-h-10 items-center gap-2 py-1.5";

/** Where the page's keys are a field's own: what types. */
const TYPED = "input, textarea, select, [contenteditable]:not([contenteditable=false])";
/** Where Enter and Space are a press's own. */
const PRESSED = "button, a[href], summary, [role=button], [role=menuitem], [role=tab]";
/** What stands over the page, open: its keys are its own. */
const OVER = "[role=dialog][data-open], [role=alertdialog][data-open], [role=menu][data-open]";

/**
 * The anatomy of the Board's other lists (its sources, the menu's waiting list): one grid whose
 * columns run down it — the lead, the words, the press — every row 2 px from the next. Its grounds
 * reach past the page's edge by their own padding, so every lead stands on the heading's edge.
 */
export const BOARD_ROW = {
  rows: "-mx-3 my-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_minmax(6.5rem,auto)] gap-y-0.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto] p-0 [--row-pad-x:--spacing(3)] [--row-pad-y:--spacing(2.25)]",
  row: ROW,
  /** Who has it, or its mark: one 24 px slot, so every title starts on one edge. */
  lead: "col-start-1 row-start-1 me-3 grid size-6 place-items-center",
  /** The title, and its one line under it. */
  text: "col-start-2 row-start-1 grid min-w-0",
  title:
    "min-w-0 flex-1 truncate text-body leading-5 font-medium text-foreground max-sm:line-clamp-2 max-sm:whitespace-normal",
  meta: META,
  /** The row's end, inside its ground: the reader's press. */
  seat: "z-1 col-start-3 row-start-1 ms-3 me-3 self-center justify-self-end",
  lane: "grid min-w-0",
} as const;
