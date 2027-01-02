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
import { InlineFold, OpensSign } from "~/components/ui/opens";
import {
  changePressWords,
  flowVerbLabel,
  REVIEW_LABEL,
  type LiveVersion,
} from "@t3tools/client-runtime/zerops";
import { WORK_PHASE_WORDS, type WorkStop } from "@t3tools/client-runtime/zerops/phaseWords";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { WORK_ASK_PRESSES, type SharedHold } from "@t3tools/client-runtime/zerops/work/workStep";
import type { MateMarkState } from "@t3tools/shared/brand";
import { ChevronDownIcon, SquareKanbanIcon } from "lucide-react";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import { PRODUCTION_SLOT_WORDS } from "~/zerops/putLive.logic";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { useAskMateToFix, type FixProblem } from "~/zerops/fixRequest";
import { useOpenReview } from "~/zerops/review";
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
  MenuTrigger,
} from "../../ui/menu";
import { Row } from "../../ui/row";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { SectionHeader } from "../../ui/section";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { Chip } from "../../ui/chip";
import { numberInk, StopGlyph, WaitsOnYou } from "../../ui/stops";
import {
  BoardPersonMark,
  CrewMeter,
  HolderMark,
  useHolderMood,
  useTaskLife,
} from "../board/TaskLine";
import type { ChangeByline } from "@t3tools/client-runtime/zerops/work/changeByline";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import { useGitLinkProps, type GitLink } from "../gitBrowser/GitBrowserLink";
import { useRowMotion } from "./useRowMotion";
import { WAY_AT_REST, type WayShown, type WayStep } from "../workWay/workWay.logic";
import type { BoardChangesView, BoardVerbs, BoardView } from "./boardView";
import { ChangeBylineMark } from "../board/ChangeBylineMark";
import { EmptyState } from "../../ui/empty";
import { LogoTile } from "../../ui/logo-tile";
import { Loading } from "../../ui/loading";
import type { RowPress } from "./projectAutomation.logic";
import type { NewTaskAt } from "./NewBoardTask";
import { TakePress } from "./TakePress";
import {
  NO_TASKS_WORDS,
  activeTask,
  boardLanes,
  changeLead,
  changeRowAsk,
  livePick,
  offersLivePick,
  rowLead,
  rowLook,
  sharedTitleParts,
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
  REPAIR_WORDS,
  TAKEN_TASK_PRESSES,
} from "./taskBoard.logic";

const RESTS: RowPress = { kind: "idle" };
const NO_VERSIONS: ReadonlyArray<LiveVersion> = [];
/** What a Board still waiting on HQ says under its stand-in while HQ's read is tried again. */
const BOARD_RECONNECTING_WORDS = "Reconnecting";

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

/** Its Try again: with its Mate's name, or the bare word where HQ says whom it waits for. */
function retryWords(row: BoardRow, board: Parameters<typeof faceOfRow>[1]): string {
  const { retry } = WORK_ASK_PRESSES;
  return row.response === undefined
    ? retry.label(holderName(row, faceOfRow(row, board)) ?? "its Mate")
    : retry.word;
}

/**
 * Who does or did a task's work, as every Board row says it after its title (`workByline`): the
 * Mate that has or had it; `null` while no Mate has had it.
 */
function taskByline(
  row: Parameters<typeof holderName>[0],
  face: BoardFace | undefined,
  lead: RowLead,
): ChangeByline | null {
  // A queued task's Mate is the one that dropped it, never one that does it.
  if (
    row.holder === null ||
    (lead.kind === "glyph" && (lead.glyph === "queued" || lead.glyph === "held"))
  )
    return null;
  const name =
    holderName(row, face) ??
    (row.holder.kind === "person"
      ? row.holder.name === "you"
        ? "Your Mate"
        : `${row.holder.called ?? "Someone"}’s Mate`
      : "Its Mate");
  return { by: { kind: "mate", name }, others: [], words: name };
}

/**
 * The row's change number, crew count, the colleague it waits on and where its work stands, with
 * its recorded details on hover. Nothing here is a press.
 */
export function WorkStateLine({ look, mark }: { readonly look: RowLook; readonly mark: boolean }) {
  const { word, waits, phase, ink, number, reason, asks } = look;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0 items-center gap-2" />}>
        {mark && phase !== null ? (
          <StopGlyph label={WORK_PHASE_WORDS[phase]} stop={phase} tone={ink} waits={asks} />
        ) : null}
        {number === null || phase === null ? null : (
          <span className={cn("shrink-0 text-line tabular-nums", numberInk(ink))}>{number}</span>
        )}
        <CrewMeter life={look} />
        {/* The colleague it waits on, a mark and never words. */}
        {waits === null ? null : (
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

/** One of the reader's presses on a task, as its row and its panel draw it; Accept, its panel alone. */
export function VerbPress({
  verb,
  row,
  board,
  verbs,
  size = "sm",
  variant,
  align,
}: {
  readonly verb: TaskVerb;
  readonly row: BoardRow;
  readonly board: BoardView;
  readonly verbs: BoardVerbs;
  readonly size?: "sm" | "md";
  readonly variant: "primary" | "secondary";
  /** Where its menu, if it opens one, lines up with it (`TakePress`). */
  readonly align?: "start" | "end" | undefined;
}) {
  switch (verb) {
    case "approve":
      return (
        <Button
          aria-label={`Accept “${row.title}”`}
          onClick={() => {
            verbs.onApprove(row.id, row.wordsMark);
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
      return (
        <TakePress
          align={align}
          size={size}
          take={verbs}
          taskId={row.id}
          title={row.title}
          variant={variant}
        />
      );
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
      // HQ runs the task again; a change's row asks its Mate instead (`AskChangeMate`).
      return (
        <Button
          className="max-w-40 wrap-anywhere whitespace-normal"
          onClick={() => {
            verbs.onRetry(row.id);
          }}
          size={size}
          variant={variant}
        >
          {retryWords(row, board)}
        </Button>
      );
    case "repair":
      return row.repair === undefined ? null : (
        <OpenPress
          href={AUTOMATION_SETTINGS}
          label={REPAIR_WORDS[row.repair.kind].press}
          onOpen={board.onOpen}
          size={size}
          variant={variant}
        />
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
 * row is beside the page, `onOpen` — its `#N` (`WorkMark`), its title, and at its end what its
 * card says of where it stands (`RowWords`); past that the reader's press where the Board offers
 * one (`end`), a press of its own.
 */
function BoardItemRow({
  rowKey,
  mark,
  title,
  part,
  words,
  end,
  onOpen,
  picked = false,
  option,
  task,
  state,
  after = null,
}: {
  /** The key the keyboard finds the row by. */
  readonly rowKey: string;
  readonly mark: ReactNode;
  readonly title: string;
  /** Where it changes code, quiet after its title, where another row bears the same title. */
  readonly part?: string | undefined;
  readonly words: ReactNode;
  readonly end: ReactNode;
  readonly onOpen: ((from: HTMLElement) => void) | undefined;
  readonly picked?: boolean;
  readonly option: RowOption;
  /** The task it is, for its panel to hand the keyboard back to it. */
  readonly task?: string | undefined;
  readonly state?: string | undefined;
  /** Who it is by, right after its title, which is cut before it. */
  readonly after?: ReactNode;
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
              {after === null ? (
                <Text
                  className={cn(TITLE, "font-normal max-sm:line-clamp-2 sm:truncate")}
                  ref={titleRef}
                  render={<span />}
                  variant="heading"
                >
                  {title}
                  {part === undefined ? null : (
                    <Text className="ms-2" render={<span />} variant="meta">
                      {part}
                    </Text>
                  )}
                </Text>
              ) : (
                <span className={cn(TITLE, "flex items-center gap-3")}>
                  <Text
                    className="min-w-0 font-normal max-sm:line-clamp-2 sm:truncate"
                    ref={titleRef}
                    render={<span />}
                    variant="heading"
                  >
                    {title}
                    {part === undefined ? null : (
                      <Text className="ms-2" render={<span />} variant="meta">
                        {part}
                      </Text>
                    )}
                  </Text>
                  {after}
                </span>
              )}
              <span className={WORDS}>{words}</span>
            </Row>
          }
        />
        <TooltipPopup align="start">{title}</TooltipPopup>
      </Tooltip>
      {end !== null ? (
        <span className={SEAT}>{end}</span>
      ) : onOpen === undefined ? null : (
        <span className={cn(SEAT, "pointer-events-none")}>
          <OpensSign />
        </span>
      )}
    </li>
  );
}

/**
 * What a task with no Draft is known by, on the Board and in a Mate's work panel: a bare `#`.
 * `wide`, on the Board: as wide as the `#N` it stands among.
 */
export function NoNumberMark({ wide = false }: { readonly wide?: boolean }) {
  return (
    <Chip aria-hidden="true" className={wide ? undefined : "min-w-5"} form="mark" muted>
      <span className="text-caption font-medium">#</span>
    </Chip>
  );
}

/**
 * What leads a row, as the pill's list leads it: a Draft's `#N` in its stop's ink (muted for one
 * that ended unmerged), else a bare `#` for work with no Draft (`NoNumberMark`); the reader's mark
 * on it where its next step is theirs.
 */
function WorkMark({
  number,
  phase,
  ink,
  asks,
}: {
  /** Its Draft's `#N`; `null` before it has one. */
  readonly number: string | null;
  readonly phase: WorkStop | null;
  readonly ink: "own" | "failed";
  /** Its next step is the reader's. */
  readonly asks: boolean;
}) {
  const mark =
    number === null ? (
      <NoNumberMark wide />
    ) : phase === null ? (
      <Chip form="change" muted>
        {number}
      </Chip>
    ) : (
      <Chip form="change" ink={ink}>
        {number}
      </Chip>
    );
  return asks ? <WaitsOnYou>{mark}</WaitsOnYou> : mark;
}

/**
 * A row's end: its crew's count, the colleague it waits on as a mark, and its card's words in the
 * pill's muted ink (a failure's in its own), its recorded details on hover. Nothing here presses.
 */
function RowWords({ look }: { readonly look: RowLook }) {
  const { waits, reason } = look;
  // What the task waits for says more than that it has no Draft.
  const word = waits !== null && look.word?.text === MATE_BAR_WORDS.noDraft ? null : look.word;
  const failed = word?.tone === "failed";
  const wrap = failed || reason !== null || waits !== null || word?.wraps === true;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0 items-center justify-end gap-2" />}>
        <CrewMeter life={look} />
        {waits === null ? null : (
          <span aria-label={waits.said} className="flex shrink-0" role="img">
            {/* Nobody's seat where HQ names no one. */}
            <BoardPersonMark
              named={waits.userId === null ? null : waits.name}
              userId={waits.userId}
            />
          </span>
        )}
        {word === null ? (
          waits === null ? null : (
            <Text
              aria-hidden="true"
              className="min-w-0 wrap-anywhere sm:text-end"
              render={<span />}
              variant="meta"
            >
              {waits.said}
            </Text>
          )
        ) : (
          <Text
            render={<span role={failed ? "alert" : undefined} />}
            className={wrap ? "min-w-0 wrap-anywhere sm:text-end" : undefined}
            truncate={!wrap}
            variant={failed ? "error" : "meta"}
          >
            {reason === null ? word.text : `${word.text} · ${reason}`}
          </Text>
        )}
      </TooltipTrigger>
      <TooltipPopup>{look.said}</TooltipPopup>
    </Tooltip>
  );
}

/** Where the key and the limits of automated Mates are set. */
const AUTOMATION_SETTINGS = "/settings/automation";

/**
 * The presses a row offers: Take, and every move that is the reader's, so a row that waits on them
 * shows what to press. Marking done and dropping a need stay in the task's panel, where what they
 * end is read first; so does Accept, which a row's Review opens (`TaskItem`).
 */
const ROW_VERBS: ReadonlySet<TaskVerb> = new Set([
  "approve",
  "take",
  "retry",
  "repair",
  "review",
  "answer",
]);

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
 * else a bare `#`, its title, its card's words, and Take or Let its Mate try again where the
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
  /** The name of the lane's heading over it, which its words never say again (the lane's name). */
  readonly heading: string | undefined;
  readonly board: BoardView;
  readonly option: RowOption;
  readonly stages: BoardStages | undefined;
}) {
  const { verbs } = board;
  const face = faceOfRow(row, board);
  const stage = taskStageWords(row, stages);
  const { life, state: mood } = useTaskLife(row, face, null, stage, board.crewOnOf?.(row));
  // Its Mate's mood while it holds the work; work it did is drawn at rest.
  const lead = rowLead(row);
  const state = lead.kind === "mate" ? mood : "idle";
  const press = verbs?.pressOf(row.id) ?? RESTS;
  const { primary } = taskVerbs({
    row,
    offer: verbs?.offerOf(row.id),
    press,
  });
  const picked = row.id === board.selected;
  const pick = board.onPick;
  const verb =
    verbs === undefined || primary === null || !ROW_VERBS.has(primary) ? null : primary ===
      "approve" ? (
      // A row shows none of the words an Accept puts in line: its sheet does, and accepts there.
      pick === undefined ? null : (
        <Button
          aria-label={`Review “${row.title}”`}
          onClick={() => {
            pick(row.id);
          }}
          size="sm"
          variant="secondary"
        >
          Review
        </Button>
      )
    ) : (
      <VerbPress
        align="end"
        board={board}
        row={row}
        variant="secondary"
        verb={primary}
        verbs={verbs}
      />
    );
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
      need: row.need,
    },
    stage,
    age: row.age,
    heading,
  });
  const byline = taskByline(row, face, lead);
  return (
    <BoardItemRow
      after={
        byline === null ? null : (
          <ChangeBylineMark byline={byline} className="shrink-0" face={face} state={state} />
        )
      }
      end={end}
      mark={<WorkMark asks={look.asks} ink={look.ink} number={look.number} phase={look.phase} />}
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
      words={<RowWords look={look} />}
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
  part,
}: {
  readonly item: BoardChangeItem;
  /** Its repositories, where another row bears its title (`sharedTitleParts`). */
  readonly part: string | undefined;
  /** The name of the lane's heading over it, which its words never say again (the lane's name). */
  readonly heading: string | undefined;
  readonly board: BoardView;
  readonly changes: BoardChangesView;
  readonly option: RowOption;
}) {
  const openReview = useOpenReview();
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
  const look = rowLook({ item, age: task?.age ?? item.age ?? "", heading });
  // While its key or limit waits for its repair, its Mate can fix nothing.
  const ask = task?.repair === undefined ? changeRowAsk(item) : null;
  // A webhook's or a schedule's task is answered and tried again through HQ, also by a helper.
  const helped =
    (task?.response?.may === true || task?.repair !== undefined) && board.verbs !== undefined
      ? taskVerbs({
          row: task,
          offer: board.verbs.offerOf(task.id),
          press: board.verbs.pressOf(task.id),
        }).primary
      : null;
  return (
    <BoardItemRow
      after={
        <ChangeBylineMark byline={change.byline} className="shrink-0" face={face} state={state} />
      }
      end={
        task !== null &&
        board.verbs !== undefined &&
        (helped === "answer" || helped === "retry" || helped === "repair") ? (
          <VerbPress
            align="end"
            board={board}
            row={task}
            variant="secondary"
            verb={helped}
            verbs={board.verbs}
          />
        ) : ask !== null && mate !== undefined ? (
          <AskChangeMate appId={changes.appId} ask={ask} item={item} mateName={mate.name} />
        ) : change.button !== undefined && item.heldOnBoard !== true ? (
          <Button
            aria-label={`${REVIEW_LABEL} ${change.numberLabel}`}
            onClick={(event) => {
              open(event.currentTarget);
            }}
            size="sm"
            variant="secondary"
          >
            {REVIEW_LABEL}
          </Button>
        ) : change.askToMerge !== undefined && item.heldOnBoard !== true ? (
          <Button
            aria-label={`${change.askToMerge} ${change.numberLabel}`}
            onClick={(event) =>
              openReview(
                { kind: "change", groupId: changes.appId, number: pull.number },
                { from: event.currentTarget, asksMerge: true },
              )
            }
            size="sm"
            variant="outline"
          >
            {change.askToMerge}
          </Button>
        ) : null
      }
      mark={<WorkMark asks={look.asks} ink={look.ink} number={look.number} phase={look.phase} />}
      onOpen={open}
      option={option}
      picked={task !== null && task.id === board.selected}
      rowKey={item.key}
      part={part}
      state={`change:${String(pull.number)}`}
      task={task?.id}
      title={change.title}
      words={<RowWords look={look} />}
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

/**
 * HQ's Work ask on a change's row opens the affected Mate's composer with the failure and branch, a
 * `retry` as a `fix`: it says what it does, Ask ‹Mate› to fix it, never the task row's Let ‹Mate›
 * try again, which HQ runs.
 */
function AskChangeMate({
  appId,
  ask,
  item,
  mateName,
}: {
  /** The application the Board's changes are of: the one the ask is aimed in. */
  readonly appId: string;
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
            about: { kind: "change", appId, number: pull.number },
          },
          {
            branch: pull.branch,
            repositoryUrls: pull.repos.flatMap(({ url }) => (url === undefined ? [] : [url])),
          },
        )
      }
      size="sm"
      variant="secondary"
    >
      {WORK_ASK_PRESSES.fix.label(mateName)}
    </Button>
  );
}

/**
 * The next release as the Merged lane's heading offers it: a small button with its tag, as the
 * Backlog's New task ("Release v0.4.2"), saying on hover what it puts live, or that it is on its way; either opens the
 * release's review. An offer, never a wait: it asks nothing of the reader. HQ's gate words stand
 * after the heading (`ReleaseGateWords`). A reader who can't release asks for it from here instead,
 * the review it opens saying who can; once asked, the words say so and the button takes it back.
 */
function ReleaseOfferPress({ offer }: { readonly offer: ReleaseOffer }) {
  if (!offer.offered && !offer.releasing) {
    if (offer.ask === undefined) return null;
    const ask = (
      <Button
        onClick={(event) => {
          offer.onReview(event.currentTarget);
        }}
        size="xs"
        variant="secondary"
      >
        {offer.ask === "may" ? PRODUCTION_SLOT_WORDS.askOpen : PRODUCTION_SLOT_WORDS.takeBackOpen}
      </Button>
    );
    if (offer.ask === "may") return ask;
    return (
      <span className="flex min-w-0 items-center gap-2">
        <Text className="min-w-0" render={<span />} variant="remark">
          {PRODUCTION_SLOT_WORDS.asked}
        </Text>
        {ask}
      </span>
    );
  }
  // A roll back on its way says its own act, as the app bar's Release does.
  const words = offer.releasing
    ? {
        label: flowVerbLabel(
          offer.standing?.rollsBackTo === undefined ? "release" : "roll-back",
          true,
        ),
        sentence: undefined,
      }
    : changePressWords("release", {
        tag: offer.tag,
        carries: offer.carries,
        commits: offer.commits,
      });
  const press = (
    <Button
      onClick={(event) => {
        offer.onReview(event.currentTarget);
      }}
      size="xs"
      variant="secondary"
    >
      {words.label}
    </Button>
  );
  return words.sentence === undefined ? (
    press
  ) : (
    <Tooltip>
      <TooltipTrigger render={press} />
      <TooltipPopup>{words.sentence}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * The main lane's heading's end: History, main's commits in the Git browser, the one way from the
 * Board to everything that reached main, a person's push outside Mate too; then the next release.
 * A project of several repositories picks one first, as Live picks its version.
 */
function MainLaneActions({
  history,
  children,
}: {
  readonly history: ReadonlyArray<GitLink> | undefined;
  /** The next release's press, where one is offered. */
  readonly children: ReactNode;
}) {
  const [first, ...more] = history ?? [];
  if (first === undefined) return children;
  return (
    <span className="flex min-w-0 items-center gap-3 max-sm:contents">
      {more.length === 0 ? (
        <MainHistoryLink to={first} />
      ) : (
        <MainHistoryPicker repositories={[first, ...more]} />
      )}
      {children}
    </span>
  );
}

function MainHistoryLink({ to }: { readonly to: GitLink }) {
  const props = useGitLinkProps(to);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <InlineButton className="shrink-0" render={<a {...props} />}>
            History
          </InlineButton>
        }
      />
      <TooltipPopup>Everything in the merged code, day by day</TooltipPopup>
    </Tooltip>
  );
}

function MainHistoryPicker({ repositories }: { readonly repositories: ReadonlyArray<GitLink> }) {
  return (
    <Menu>
      <MenuTrigger
        render={<InlineButton aria-label="History: pick a repository" className="shrink-0" />}
      >
        History
        <ChevronDownIcon aria-hidden="true" className="ms-1 inline-block size-3.5 align-[-2px]" />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuGroup>
          <MenuGroupLabel>Pick a repository</MenuGroupLabel>
          {repositories.map((to) => (
            <MainHistoryItem key={to.repo} to={to} />
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

function MainHistoryItem({ to }: { readonly to: GitLink }) {
  const props = useGitLinkProps(to);
  return (
    <MenuItem render={<a {...props} />}>
      <span className="min-w-0 truncate">{to.repo}</span>
    </MenuItem>
  );
}

/**
 * HQ's release gate words, whole, while they are true: beside an open press (`note`) or why there
 * is none (`reason`). They stand after the lane's heading, and under it where the line has no room.
 */
function ReleaseGateWords({ words }: { readonly words: string | undefined }) {
  return words === undefined ? null : (
    <Text className="min-w-0" variant="remark">
      {words}
    </Text>
  );
}

/**
 * What holds two or more of the Board's changes, said once over its lanes (`boardHold`), whichever
 * lanes they stand in: the cause in its few words and the one press that frees them all.
 */
function BoardHoldPress({
  hold,
  changes,
}: {
  readonly hold: SharedHold;
  readonly changes: BoardChangesView;
}) {
  return (
    <div className={LINE} data-zerops-board-hold="">
      <Text render={<span />} variant="remark">
        {hold.cause}
      </Text>
      <Button
        onClick={() => {
          changes.onReconnectGithub(hold);
        }}
        size="xs"
        variant="secondary"
      >
        {hold.press}
      </Button>
    </div>
  );
}

const ALL_VERSIONS = "All versions";
const SHOW_EARLIER_VERSIONS = "Show earlier";

/**
 * Live's version, beside its count: the one whose changes the lane holds, else all of them,
 * opening every version production ran, newest first, each with how many rows Live holds once it
 * is picked (`brought`); production's own is marked, and each says when it was released on hover.
 */
function LiveVersionPicker({
  versions,
  brought,
  more,
  onMore,
  picked,
  onPick,
}: {
  readonly versions: ReadonlyArray<LiveVersion>;
  readonly brought: ReadonlyMap<string, number>;
  /** Older versions may follow the ones listed: its last item reads them (`onMore`). */
  readonly more: boolean;
  readonly onMore: () => void;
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
                    <Dot aria-label="Production runs it" tone="success" />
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
        {more ? (
          // Older versions, read into the menu where it stands open.
          <MenuItem closeOnClick={false} onClick={onMore}>
            <span className="flex items-center gap-2.5">
              <span aria-hidden="true" className="size-2" />
              <span className="min-w-0 flex-1">{SHOW_EARLIER_VERSIONS}</span>
            </span>
          </MenuItem>
        ) : null}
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
 * A lane's head, the kit's label over a group of rows (`SectionHeader size="group"`): its name
 * and its count, or what its count says ("3 this week"), in a badge; its one action after them.
 */
export function LaneHeading({
  id,
  lane,
  name,
  count,
  action,
}: {
  readonly id?: string | undefined;
  /** The Board's lane it heads, by which its moves are found (`useRowMotion`). */
  readonly lane?: Lane | undefined;
  readonly name: string;
  readonly count?: string | number | undefined;
  /** Its one action, right after its count (the sources' *Add*). */
  readonly action?: ReactNode;
}) {
  return (
    <SectionHeader
      action={action}
      className="min-h-8"
      count={count}
      data-zerops-lane={lane}
      id={id}
      level={3}
      size="group"
      title={name}
    />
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
  head,
  newTask,
}: {
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
  /**
   * What stands over the lanes, whatever they hold: the way their work goes once they are read
   * (`BoardWayFacts`), `null` until then, its room held.
   */
  readonly head?: ((way: BoardWayFacts | null | undefined) => ReactNode) | undefined;
  /**
   * New task as it stands at a place (`NewTaskAt`): at the Backlog's head, where the task it puts
   * lands, or as the one press of a Board with no task.
   */
  readonly newTask?: ((at: NewTaskAt) => ReactNode) | undefined;
}) {
  const { read } = board;
  // The lane under the pointer, which the drawing over the lanes lights.
  const [pointed, setPointed] = useState<Lane | null>(null);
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
  // The version Live holds: the one the reader picked; none picked, every change that is live.
  const history = board.history;
  const pickedTag = history?.picked ?? null;
  const versions = board.versions ?? NO_VERSIONS;
  const version = useMemo(() => livePick(versions, pickedTag), [versions, pickedTag]);
  const { lanes, hold, brought, standing } = boardLanes(
    read,
    changes?.read,
    opened,
    undefined,
    changes?.stages,
    version,
    changes?.failure,
    history,
    board.release?.offered === true || board.release?.releasing === true,
  );
  // On its first stand the Board waits whole: while a read is still out and none failed, its rows
  // stand in under the head rather than lanes of placeholders that grow as the rows arrive. Once its
  // lanes stood, a read out again keeps them, as placeholders where it has no rows.
  const [laned, setLaned] = useState(false);
  if (standing.kind === "read" && !laned) setLaned(true);
  const wholeWait = !laned && standing.kind === "settling" && standing.failures.length === 0;
  // Primed from the lanes' first paint, placeholders or rows: as the read lands, its rows arrive in
  // their lanes' places and the headings below glide to theirs.
  useRowMotion(
    list,
    lanes.length > 0 && !wholeWait && (standing.kind === "settling" || standing.kind === "read"),
  );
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
  const parts = sharedTitleParts(lanes.flatMap((lane) => [...lane.items, ...lane.rest]));
  const itemRow = (item: BoardItem, heading: string | undefined) =>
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
        part={parts.get(item.key)}
      />
    );
  const known = standing.kind === "read";
  const countOf = (id: Lane) => {
    const lane = lanes.find((each) => each.id === id);
    return lane === undefined ? 0 : lane.items.length + lane.rest.length;
  };
  const way: BoardWayFacts = {
    backlog: countOf("queued"),
    drafts: countOf("progress"),
    review: countOf("review"),
    shown: {
      ...WAY_AT_REST,
      step: pointed === null || pointed === "done" || pointed === "stopped" ? undefined : pointed,
    },
    // A step opens its lane, where it holds any work.
    onStep: (step) =>
      document
        .getElementById(`${ids}-${step}`)
        ?.closest("section")
        ?.scrollIntoView({ block: "start", behavior: "smooth" }),
  };
  // The head stands over the lanes in every state, its drawing once their counts are known; until
  // then the drawing's room is held (`null`), so the lanes never move down as it comes.
  const top = head?.(known || standing.kind === "none" ? way : null);
  const backlogId = `${ids}-queued`;
  // While its rows are read the Board stands as rows to come, never a blank page.
  const reading = (
    <div className={LANES_CLASS}>
      {top}
      <div className="flex flex-col gap-3">
        <Loading count={6} label="Reading the Board" shape="rows" />
        {changes?.reconnecting === true ? (
          <Loading label={BOARD_RECONNECTING_WORDS} shape="words" />
        ) : null}
      </div>
    </div>
  );
  switch (standing.kind) {
    case "reading":
      return reading;
    // Its tasks are withheld from the reader: the page's access line says why; no rows to come.
    case "withheld":
      return <div className={LANES_CLASS}>{top}</div>;
    // No task and no change yet: no lane stands; the Board says what is missing and offers the
    // first task, centred under the drawing.
    case "none":
      return (
        <div className={LANES_CLASS}>
          {top}
          <EmptyState
            action={newTask?.("board")}
            className="min-h-56"
            mark={
              <LogoTile size="xl">
                <SquareKanbanIcon />
              </LogoTile>
            }
            title={NO_TASKS_WORDS.none.title}
          >
            {NO_TASKS_WORDS.none.line}
          </EmptyState>
        </div>
      );
    case "settling":
      if (wholeWait) return reading;
      break;
    case "read":
      break;
    default:
      return standing satisfies never;
  }
  const laneSection = (lane: (typeof lanes)[number]) => {
    const heading = `${ids}-${lane.id}`;
    return (
      <section
        aria-labelledby={heading}
        className={cn(LANE, "scroll-mt-4")}
        data-zerops-board={lane.name}
        key={lane.id}
        onPointerEnter={() => setPointed(lane.id)}
        onPointerLeave={() => setPointed((was) => (was === lane.id ? null : was))}
      >
        <div className="flex flex-wrap items-center gap-x-2">
          <LaneHeading
            action={
              lane.id === "queued" ? (
                newTask?.("lane")
              ) : !known ? undefined : lane.id === "merged" ? (
                <MainLaneActions history={board.mainHistory}>
                  {board.release === undefined ? null : <ReleaseOfferPress offer={board.release} />}
                </MainLaneActions>
              ) : lane.id === "live" &&
                history !== undefined &&
                offersLivePick(versions, history.versionsMore) ? (
                <LiveVersionPicker
                  brought={brought}
                  more={history.versionsMore}
                  onMore={history.onShowEarlierVersions}
                  onPick={history.onPick}
                  picked={version?.tag ?? null}
                  versions={versions}
                />
              ) : undefined
            }
            id={heading}
            lane={lane.id}
            name={lane.name}
          />
          {!known || lane.id !== "merged" || board.release === undefined ? null : (
            <ReleaseGateWords
              words={
                board.release.releasing
                  ? undefined
                  : board.release.offered
                    ? board.release.note
                    : board.release.ask === undefined
                      ? board.release.reason
                      : undefined
              }
            />
          )}
        </div>
        {lane.items.length === 0 ? null : (
          <ul aria-labelledby={heading} className={ROWS} role="listbox">
            {lane.items.map((item) => itemRow(item, lane.name))}
          </ul>
        )}
        {lane.rest.length === 0 ? null : (
          // The rest, opened and shut in place: its room eases open and what stands under it
          // moves with it. The grounds reach past the page's edge as the rows' above do.
          <div className="-mx-2.5">
            <Collapsible open={lane.open}>
              <CollapsiblePanel>
                <ul aria-labelledby={heading} className={cn(ROWS, "mx-0 pt-0.5")} role="listbox">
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
        {lane.more ? (
          // An ended lane past its latest few: opened in place, its words on the titles' edge
          // in the rows' line ink, so it reads as the list going on rather than a link of its own.
          <Text className={MORE} render={<div />} variant="remark">
            <InlineFold
              onClick={() => {
                // Open, it reads what HQ holds beyond its rows while any is unread; shut, it
                // opens; open with nothing left to read, it shuts.
                const fewer = lane.open && lane.unread === 0;
                setOpened((was) => {
                  const next = new Set(was);
                  if (fewer) next.delete(lane.id);
                  else next.add(lane.id);
                  return next;
                });
                if (!fewer && lane.unread > 0) history?.onShowEarlier();
              }}
              open={lane.open && lane.unread === 0}
            >
              {lane.open && lane.unread === 0
                ? "Show fewer"
                : `Show ${String(lane.earlier)} earlier`}
            </InlineFold>
          </Text>
        ) : null}
      </section>
    );
  };
  return (
    <div className={LANES_CLASS} data-zerops-surface="project-automation-board" ref={list}>
      {top}
      {standing.failures.map((failure) =>
        failure.read === "tasks" ? (
          <ReadFailed board={board} key={failure.read} words={failure.words} />
        ) : (
          <div className={LINE} key={failure.read}>
            <Failure cause={failure.words} role="alert" size="line" />
          </div>
        ),
      )}
      {hold === undefined || changes === undefined ? null : (
        <BoardHoldPress changes={changes} hold={hold} />
      )}
      {known && !lanes.some((lane) => lane.id === "queued") ? (
        <EmptyBacklog id={backlogId} newTask={newTask?.("backlog")} />
      ) : null}
      {lanes.map(laneSection)}
      {!known && changes?.reconnecting === true ? (
        <div className={LINE}>
          <Loading label={BOARD_RECONNECTING_WORDS} shape="words" />
        </div>
      ) : null}
    </div>
  );
}

/** What the drawing over the Board's lanes draws from them: its counts, the lane pointed at, its presses. */
export interface BoardWayFacts {
  readonly backlog: number;
  readonly drafts: number;
  readonly review: number;
  readonly shown: WayShown;
  readonly onStep: (step: WayStep) => void;
}

/**
 * The Backlog with no task in it while other lanes hold work: its head kept, so the Board's first
 * lane stands where it always does, and Add task to backlog under it.
 */
function EmptyBacklog({ id, newTask }: { readonly id: string; readonly newTask: ReactNode }) {
  const name = WORK_PHASE_WORDS[0];
  return (
    <section aria-labelledby={id} className={LANE} data-zerops-board={name}>
      <LaneHeading id={id} lane="queued" name={name} />
      <div className="flex pt-1">{newTask}</div>
    </section>
  );
}

/**
 * An empty Backlog's state under its head in a Mate's work panel: what the lane is for, with New
 * task its press, on the panel's own ground, as the Backlog's rows stand. Smaller than a free
 * Mate's or an empty Board's: a tile, not a face, and no room claimed beyond its own.
 */
export function BacklogEmpty({
  newTask,
  mateName,
}: {
  readonly newTask: ReactNode;
  /** The Mate whose panel it stands in, offered first to take the Backlog's tasks. */
  readonly mateName: string;
}) {
  return (
    <EmptyState action={newTask} level={3} mark={<BacklogMark />} size="list">
      {/* Narrow enough that it breaks into two short lines, as one across the card reads harder. */}
      <span className="mx-auto block max-w-76">{NO_TASKS_WORDS.backlog.line(mateName)}</span>
    </EmptyState>
  );
}

/** Three task rows fading out, each a mark and a line of words: what the Backlog will hold. */
const BACKLOG_MARK_ROWS = [
  {
    row: "border-foreground/12 bg-background",
    glyph: "fill-foreground/60",
    words: "w-10.5 bg-foreground/10",
    path: "M5 .5 9.5 3.8 7.8 9H2.2L.5 3.8Z",
  },
  {
    row: "border-foreground/8 bg-background/50 opacity-60",
    glyph: "fill-foreground/35",
    words: "w-14 bg-foreground/8",
    path: "M5 .5C7.6.5 9.5 3.6 9.5 6S7.5 9.5 5 9.5.5 8.4.5 6 2.4.5 5 .5Z",
  },
  {
    row: "border-foreground/5 bg-background/25 opacity-30",
    glyph: "fill-foreground/15",
    words: "w-8 bg-foreground/5",
    path: "M5 .5 8.2 1.8 9.5 5 8.2 8.2 5 9.5 1.8 8.2.5 5 1.8 1.8Z",
  },
] as const;

function BacklogMark() {
  return (
    <div aria-hidden="true" className="grid w-24 translate-y-2 gap-0.75">
      {BACKLOG_MARK_ROWS.map(({ row, glyph, words, path }) => (
        <div
          className={cn("flex h-4 items-center gap-1.5 rounded-control border ps-1.25", row)}
          key={path}
        >
          <svg className={cn("size-2 shrink-0", glyph)} viewBox="0 0 10 10">
            <path d={path} />
          </svg>
          <span className={cn("h-1 rounded-full", words)} />
        </div>
      ))}
    </div>
  );
}

/**
 * A lane's rows, as the pill's list draws its: one grid whose columns run down it — the `#N`, the
 * title, the card's words, the press — every row 2 px from the next, no rule between them: the
 * lane's head parts the groups. Its grounds reach past the page's edge by their own padding, so
 * every `#N` stands on its head's edge, and every title on one edge down the lane.
 */
const ROWS =
  "-mx-2.5 my-0 grid min-w-0 list-none grid-cols-[minmax(3.5rem,auto)_minmax(0,1fr)_auto_auto] gap-y-0.5 p-0 [--row-pad-x:--spacing(2.5)] [--row-pad-y:--spacing(3)]";

/**
 * A row: its press across it, its end over it. It stays lit while its press is pointed at, unless
 * it stands picked.
 */
const ROW =
  "group/task relative col-span-full grid min-w-0 grid-cols-subgrid any-hover:[&:hover>[data-press]:not([data-picked])]:bg-item-hover [&:active>[data-press]:not([data-picked])]:bg-item-hover";
const PRESS = "col-span-full row-start-1 grid grid-cols-subgrid items-center";

/**
 * The `#N` or the bare `#`, on its lane's head's edge, in one column as wide as a two-figure `#N` with
 * its gap and the row's own padding (a subgrid's first track holds it), so every title starts on
 * one edge down the page; a longer `#N` widens its own lane.
 */
const LEAD = "col-start-1 row-start-1 me-2.5 flex h-5 items-center";
const TITLE = "col-start-2 row-start-1 min-w-0";
/**
 * The card's words at the row's end, right-aligned, on a wide page up to two fifths of the lane; a
 * press after them keeps its own column. On a phone they stand under the title: a lane shares its columns, so one row's long words beside its
 * title would leave every title in the lane no room.
 */
const WORDS =
  "col-start-3 row-start-1 ms-4 flex min-w-0 max-w-[max(--spacing(72),42cqi)] justify-end max-sm:col-start-2 max-sm:col-end-4 max-sm:row-start-2 max-sm:ms-0 max-sm:max-w-none max-sm:justify-start";

/** The row's end, inside its ground: the reader's press, else the sign that the row opens. */
const SEAT = "z-1 col-start-4 row-start-1 ms-3 me-2.5 self-center justify-self-end";

/**
 * The lanes: each a group 48 px under the last, its head hugging its rows, so its words stand
 * more than twice as far from the rows above as its rows stand from each other.
 */
const LANES_CLASS =
  "@container relative grid min-w-0 grid-cols-[minmax(0,1fr)] gap-12 max-sm:gap-7";
/**
 * A lane, on the page's edge: its head's name and its rows' `#N` stand on one edge, its head 8 px
 * over its first row.
 */
const LANE = "grid min-w-0 gap-2";
/** A row's quiet words on the Overview's card and the Board's other lists. */
const META = "truncate text-line leading-4.5 text-muted-foreground tabular-nums";

/** An ended lane past its latest few, on the titles' edge, and its stand-in while read. */
const MORE = "flex min-h-8 items-center ps-11.5";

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
