/**
 * The Board's rows, on its page: its lanes, one per stop of the work, plain, each led by its
 * heading, on the page's one left edge. Every piece of work is one row in one grammar, a task and
 * the Draft it made alike: who holds it now — a Mate's face, a person's avatar — else the glyph of
 * the phase it stands in (`rowLead`, `changeHolder`), its title, change number, state, and a press
 * where the Board offers one
 * (`rowLook`). What waits on the reader ends its row in the needs-you dot, in its stop's lane; Needs
 * you is the menu's list. The keyboard walks every row (↑ ↓ or j k): Enter opens a task's panel or a
 * change's review.
 */
import { changePressWords, flowVerbLabel, type LiveVersion } from "@t3tools/client-runtime/zerops";
import {
  NEEDS_YOU_WORD,
  PLACE_STOP,
  WORK_PHASE_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { WORK_ASK_PRESSES, type SharedHold } from "@t3tools/client-runtime/zerops/work/workStep";
import type { MateMarkState } from "@t3tools/shared/brand";
import {
  CREW_WORDS,
  crewBudgetWord,
  crewHoursWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { ChevronDownIcon, ClockIcon, DollarSignIcon } from "lucide-react";

import {
  createContext,
  Fragment,
  use,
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
import { SectionHeader } from "../../ui/section";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { StopGlyph, stopInk } from "../../ui/stops";
import { holderWords, type NamedHolder } from "../board/taskLife.logic";
import {
  BoardPersonMark,
  CrewMeter,
  HolderMark,
  useHolderMood,
  useTaskLife,
} from "../board/TaskLine";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { useRowMotion } from "./useRowMotion";
import type { BoardChangesView, BoardVerbs, BoardView } from "./boardView";
import type { RowPress } from "./projectAutomation.logic";
import type { TakeMenu } from "./takeMenu.logic";
import {
  NO_TASKS_WORDS,
  activeTask,
  boardLanes,
  changeLead,
  changeRowAsk,
  pickedVersion,
  rowLead,
  rowLook,
  taskStageWords,
  taskVerbs,
  type BoardChangeItem,
  type BoardItem,
  type BoardRow,
  type BoardStages,
  type Lane,
  type RowLead,
  type RowLook,
  type TaskVerb,
  TAKEN_TASK_PRESSES,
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
 * Some row of the Board counts its crew's pieces, so the metadata column has room for a meter.
 */
const CrewRoom = createContext(false);

/**
 * The row's change number, crew count, whom it waits on and where its work stands, with its
 * recorded details on hover. Nothing here is a press.
 */
export function WorkStateLine({ look, mark }: { readonly look: RowLook; readonly mark: boolean }) {
  const { word, waits, phase, ink, number, reason } = look;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0 items-center gap-2" />}>
        {mark && phase !== null ? (
          <StopGlyph label={WORK_PHASE_WORDS[phase]} stop={phase} tone={ink} />
        ) : null}
        {number === null || phase === null ? null : (
          <span className={cn("shrink-0 text-line tabular-nums", stopInk(phase, ink))}>
            {number}
          </span>
        )}
        <CrewMeter life={look} />
        {/* Whom it waits on, a mark and never words: the needs-you dot, or the other person. */}
        {waits === null ? null : waits.kind === "you" ? (
          <span className="grid size-4 shrink-0 place-items-center">
            <Dot aria-label={NEEDS_YOU_WORD} tone="warning" />
          </span>
        ) : (
          <span aria-label={waits.said} className="flex shrink-0" role="img">
            {/* Nobody's seat where HQ names no one. */}
            <BoardPersonMark
              named={waits.userId === null ? null : waits.name}
              userId={waits.userId}
            />
          </span>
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
 * One row of the Board, one line: a press across it — which opens what the row is, `onOpen` — its
 * lead, its title and beside it its line (`line`), and at its end what `end` holds: the reader's
 * press, or nothing. On a phone the line stands under the title.
 */
function BoardItemRow({
  rowKey,
  lead,
  title,
  line,
  end,
  onOpen,
  picked = false,
  option,
  task,
  state,
}: {
  /** The key the keyboard finds the row by. */
  readonly rowKey: string;
  readonly lead: ReactNode;
  readonly title: string;
  readonly line: ReactNode;
  readonly end: ReactNode;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly picked?: boolean;
  readonly option: RowOption;
  /** The task it is, for its panel to hand the keyboard back to it. */
  readonly task?: string | undefined;
  readonly state?: string | undefined;
}) {
  const crews = use(CrewRoom);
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
              <span className={LEAD}>{lead}</span>
              <span className={cn(ONE_LINE, end !== null && "sm:col-end-3")}>
                <span className={TITLE} ref={titleRef}>
                  {title}
                </span>
                <span className={cn(LINE_SLOT, crews && LINE_SLOT_WITH_CREWS)}>{line}</span>
              </span>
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
 * The presses a row offers: Take, and Let its Mate try again on HQ's `retry` ask, as a change's
 * row does. Every other move of the reader's is said by the row's word and pressed in the task's
 * panel or the change's review, which the row opens.
 */
const ROW_VERBS: ReadonlySet<TaskVerb> = new Set(["take", "retry"]);

/** A row with no holder can place its phase mark in the lead. */
function stopLead(lead: RowLead, look: RowLook): ReactNode {
  const { phase, ink } = look;
  if (lead.kind !== "glyph" || lead.glyph === "failed" || phase === null) return null;
  return <StopGlyph label={WORK_PHASE_WORDS[phase]} stop={phase} tone={ink} />;
}

/**
 * What leads a task's row wherever the Board's rows stand (its lanes, a project's Overview card):
 * the face of who holds it in its menu's mood, else its stop's glyph (`stopLead`), else its own
 * mark for its outcome (`HolderMark`).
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
  return (
    stopLead(lead, look) ?? (
      <HolderMark
        face={face}
        lead={lead}
        size={size}
        state={state}
        words={lead.kind === "mate" ? holderWords : null}
      />
    )
  );
}

/**
 * One task of the Board, in its lane, in the grammar of every row: who holds it, else its stop's
 * glyph (`rowLead`), its title, its state, and Take or Let its Mate try again where the
 * Board offers it.
 */
function TaskItem({
  row,
  board,
  option,
  stages,
}: {
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly option: RowOption;
  readonly stages: BoardStages | undefined;
}) {
  const { verbs } = board;
  const face = faceOfRow(row, board);
  const stage = taskStageWords(row, stages);
  const { life, state, holderWords } = useTaskLife(row, face, null, stage, board.goesLive);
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
    item: {
      kind: "task",
      life,
      press,
      change: row.change,
    },
    stage,
    age: row.age,
  });
  const lead = rowLead(row);
  return (
    <BoardItemRow
      end={end}
      lead={
        <TaskRowLead
          face={face}
          holderWords={holderWords}
          lead={lead}
          look={look}
          size={24}
          state={state}
        />
      }
      line={<WorkStateLine look={look} mark={lead.kind !== "glyph"} />}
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
    />
  );
}

/**
 * A change on the Board in the grammar of every row, one row with the task it became where the
 * Board holds it, titled by the task: its lead (`changeLead`: its Mate, the person who holds its
 * move, else its phase mark), its change number and state. Pressing the row opens its task's
 * sheet where a task made it, else its review.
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
  const face: BoardFace | undefined =
    mate === undefined
      ? undefined
      : { name: mate.name, tint: mate.tint ?? "slate", shape: mate.shape };
  const lead = task?.status === "failed" ? rowLead(task) : changeLead(item);
  const mood = useHolderMood(lead.kind === "mate" ? pull.mateProjectId : null, face).state;
  // A move that is the reader's puts its Mate's face in the needs mood, whatever its menu says.
  const state = lead.kind === "mate" && lead.state === "needs" ? "needs" : mood;
  // The change a task became opens as that task's sheet, where the Board picks its tasks
  // (`taskSheetChange` decides which sheet that is); a change no task made, as its own.
  const open = (from: HTMLElement) => {
    if (task !== null && board.onPick !== undefined) board.onPick(task.id);
    else changes.onOpenChange(pull, from);
  };
  const look = rowLook({ item, age: task?.age ?? item.age ?? "" });
  // Who leads it, in the words a task's lead says it in: its Mate as whose it is, or a person.
  const named: NamedHolder | null =
    lead.kind === "mate"
      ? mate === undefined || mate.automated === true || mate.name === change.who
        ? { kind: "pool", name: mate?.name ?? change.who }
        : { kind: "person", name: change.who === "You" ? "you" : change.who, mate: mate.name }
      : lead.kind === "person"
        ? { kind: "person", name: lead.name, mate: null }
        : null;
  const ask = changeRowAsk(item);
  return (
    <BoardItemRow
      end={
        ask === null || mate === undefined ? null : (
          <AskChangeMate ask={ask} item={item} mateName={mate.name} />
        )
      }
      lead={
        stopLead(lead, look) ?? (
          <HolderMark
            face={face}
            lead={lead}
            size={24}
            state={state}
            words={holderWords(named, null)}
          />
        )
      }
      line={<WorkStateLine look={look} mark={lead.kind !== "glyph"} />}
      onOpen={open}
      option={option}
      picked={task !== null && task.id === board.selected}
      rowKey={item.key}
      state={`change:${String(pull.number)}`}
      task={task?.id}
      title={change.title}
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
        askMateToFix(pull.mateProjectId, changeAskProblem(ask, item), {
          branch: pull.branch,
          repositoryUrl: pull.repositoryUrl,
          about: { kind: "change", repo: pull.repository, number: pull.number },
        })
      }
      size="sm"
      variant="secondary"
    >
      {WORK_ASK_PRESSES[ask].label(mateName)}
    </Button>
  );
}

/**
 * The next release as the Merged lane's heading offers it: a small quiet press with its tag
 * ("Release v0.4.2"), saying on hover what it puts live, or that it is on its way; either opens the
 * release's review. An offer, never a wait: it asks nothing of the reader.
 */
function ReleaseOfferPress({ offer }: { readonly offer: ReleaseOffer }) {
  const words = offer.releasing
    ? { label: flowVerbLabel("release", true), sentence: undefined }
    : changePressWords("release", { tag: offer.tag, carries: offer.carries });
  const press = (
    <Button
      onClick={(event) => {
        offer.onReview(event.currentTarget);
      }}
      size="xs"
      variant="ghost-muted"
    >
      {words.label}
    </Button>
  );
  if (words.sentence === undefined) return press;
  return (
    <Tooltip>
      <TooltipTrigger render={press} />
      <TooltipPopup>{words.sentence}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * What holds every waiting row of a lane, said once beside its count (`laneHold`): the cause in its
 * few words and the one press that frees them all.
 */
function LaneHoldPress({
  hold,
  changes,
}: {
  readonly hold: SharedHold;
  readonly changes: BoardChangesView;
}) {
  return (
    <span className="flex items-center gap-2">
      <Text render={<span />} variant="remark">
        {hold.cause}
      </Text>
      <Button
        onClick={() => {
          changes.onReconnectGithub(hold.repo);
        }}
        size="xs"
        variant="secondary"
      >
        {hold.press}
      </Button>
    </span>
  );
}

/**
 * Live's version, beside its count: the one whose changes the lane holds, opening the versions
 * production ran, newest first, each with how many changes it carried; production's own is marked,
 * and each says when it was released on hover.
 */
function LiveVersionPicker({
  versions,
  picked,
  onPick,
}: {
  readonly versions: ReadonlyArray<LiveVersion>;
  readonly picked: string;
  readonly onPick: (tag: string) => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button aria-label={`Live, ${picked}: pick a version`} size="sm" variant="sidebar" />
        }
      >
        <span className="text-line tabular-nums">{picked}</span>
        <ChevronDownIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup
          onValueChange={(tag: string) => {
            onPick(tag);
          }}
          value={picked}
        >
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
                  {version.carried === undefined ? null : (
                    <Badge count>{version.carried.length}</Badge>
                  )}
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

/** A lane's name and its count, or what its count says ("3 this week"). */
export function LaneHeading({
  id,
  lane,
  name,
  count,
  action,
}: {
  readonly id?: string | undefined;
  /** The Board's lane it heads, by which its moves are found (`useRowMotion`). */
  readonly lane?: string | undefined;
  readonly name: ReactNode;
  readonly count?: string | number | undefined;
  /** Its one action, right after its count (the sources' *Add*). */
  readonly action?: ReactNode;
}) {
  return (
    <div className={LANE_HEADING} data-zerops-lane={lane}>
      <SectionHeader action={action} count={count} id={id} level={3} size="group" title={name} />
    </div>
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
  // The version Live holds: the one the reader picked, else production's, else the newest.
  const [pickedTag, setPickedTag] = useState<string | null>(null);
  const versions = board.versions === "reading" ? NO_VERSIONS : (board.versions ?? NO_VERSIONS);
  const live =
    versions.find((each) => each.tag === pickedTag) ??
    versions.find((each) => each.live) ??
    versions[0];
  const version = useMemo(() => (live === undefined ? undefined : pickedVersion(live)), [live]);
  const { lanes, crews, known } = boardLanes(
    read,
    changes?.sections,
    opened,
    undefined,
    changes?.stages,
    board.versions === "reading" ? "reading" : version,
  );
  // Primed from the lanes' first paint, placeholders or rows: as the read lands, its rows arrive in
  // their lanes' places and the headings below glide to theirs.
  useRowMotion(list, lanes.length > 0);
  const keyOf = (item: BoardItem) => item.key;
  const shown = lanes.flatMap((lane) =>
    [...lane.items, ...(lane.open ? lane.rest : [])].map(keyOf),
  );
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
  const itemRow = (item: BoardItem) =>
    item.kind === "task" ? (
      <TaskItem
        board={view}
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
  if (lanes.length === 0) {
    if (known && read.state === "known") return <NoTasks />;
    if (read.state !== "failed") return null;
  }
  return (
    <CrewRoom value={crews}>
      <div className={LANES_CLASS} data-zerops-surface="project-automation-board" ref={list}>
        {read.state === "failed" ? <ReadFailed board={board} words={read.words} /> : null}
        {changes?.failure === undefined ? null : (
          <div className={LINE}>
            <Failure cause={changes.failure} role="alert" size="line" />
          </div>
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
                <LaneHeading
                  action={
                    !known ? undefined : lane.hold !== undefined && changes !== undefined ? (
                      <LaneHoldPress changes={changes} hold={lane.hold} />
                    ) : lane.id === "merged" && board.release !== undefined ? (
                      <ReleaseOfferPress offer={board.release} />
                    ) : lane.id === "live" && version !== undefined ? (
                      <LiveVersionPicker
                        onPick={setPickedTag}
                        picked={version.tag}
                        versions={versions}
                      />
                    ) : undefined
                  }
                  count={lane.count}
                  id={heading}
                  lane={lane.id}
                  name={lane.name}
                />
              ) : (
                // The merged tasks' lane is named once HQ said where their changes stand: Merged or
                // Live. Until then its heading holds its place unnamed.
                <div
                  aria-hidden="true"
                  className={LANE_HEADING}
                  data-zerops-lane={lane.id}
                  id={heading}
                >
                  <Skeleton className="my-1 h-3.5 w-28" surface="card" />
                </div>
              )}
              {lane.items.length === 0 ? null : (
                <ul aria-labelledby={heading} className={ROWS} role="listbox">
                  {lane.items.map((item) => itemRow(item))}
                </ul>
              )}
              {lane.rest.length === 0 ? null : (
                // The rest, opened and shut in place: its room eases open and what stands under it
                // moves with it. The grounds reach past the page's edge as the rows' above do.
                <div className="-mx-3">
                  <Collapsible open={lane.open}>
                    <CollapsiblePanel>
                      <ul
                        aria-labelledby={heading}
                        className={cn(ROWS, "mx-0 pt-0.5")}
                        role="listbox"
                      >
                        {lane.rest.map((item) => itemRow(item))}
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
              {lane.pendingMore ? <div aria-hidden="true" className={MORE} /> : null}
              {lane.more ? (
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
    </CrewRoom>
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
 * A lane's rows: one grid whose columns run down it — the lead, the words, the press — every row
 * 2 px from the next, no rule between them: the lane's heading parts the groups. Its grounds reach
 * past the page's edge by their own padding, so every lead stands on the heading's edge. The
 * press's column is as wide in every lane (a press wider than it widens its own), so every row's
 * line starts on one edge down the page; on a phone, where the line stands under the title, it is
 * as wide as its press.
 */
const ROWS =
  "-mx-3 my-0 grid min-w-0 list-none grid-cols-[auto_minmax(0,1fr)_minmax(6.5rem,auto)] gap-y-0.5 max-sm:grid-cols-[auto_minmax(0,1fr)_auto] p-0 [--row-pad-x:--spacing(3)] [--row-pad-y:--spacing(2.25)]";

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
 * A piece of work's title and metadata. The metadata keeps its slot within the available width.
 * When the row has a press, the title and metadata end before its grid column. On a phone the
 * metadata stands under the title.
 */
const ONE_LINE =
  "col-start-2 col-end-4 row-start-1 flex min-w-0 items-center gap-4 max-sm:col-end-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-0.5";
const LINE_SLOT =
  "flex min-h-5 w-72 min-w-0 shrink-0 items-center max-sm:w-auto sm:max-w-[50%] sm:@max-3xl:w-56";
/** The slot where some row counts its crew's pieces: the count's room besides. */
const LINE_SLOT_WITH_CREWS = "sm:w-80 sm:@max-3xl:w-72";

/** The row's end, inside its ground: the reader's press. */
const SEAT = "z-1 col-start-3 row-start-1 ms-3 me-3 self-center justify-self-end";

/**
 * The lanes: each a group 32 px under the last, its heading hugging its rows, so its words stand
 * more than twice as far from the rows above as from its own.
 */
const LANES_CLASS = "@container relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8";
/** A lane, on the page's edge: its heading and its rows' leads stand on the title's edge. */
const LANE = "grid min-w-0";
/** A lane's heading on the page's edge, hugging its first row. */
const LANE_HEADING = "pb-1";

/** An ended lane past its latest few, on the titles' edge, and its stand-in while read. */
const MORE = "flex min-h-8 items-center ps-9 pt-0.5";

/** A line of the Board's: a read that failed. */
const LINE = "flex min-h-10 items-center gap-2 py-1.5";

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
