/**
 * A change's card under its Mate's answer (`changeCard`), three groups. What it is and where it
 * stands: `#N` and its title, one press that opens its detail, minimise and ···, and its path, Draft
 * · Pull request · main · Production, each stop's phase in a tooltip. Where it runs: its tiles, its front door first, then the parts
 * it changed, what runs beside it behind +N (`changeCardLinks`, `ChangeTiles`). What happens next, one row: the
 * stop's press in its seat, dimmed while it is nobody's to press and turning once pressed, "Ask ‹Mate›
 * to change it" right beside it, then the card's one status: what went wrong first after one
 * cross, its Mate's face leading what it does, its check running at the line's size, or the Draft
 * it includes or waits on, which opens it.
 * Its height never moves from the first request to the merge: the seat always holds a press and
 * the tiles keep their row, in every state, through the merge until it is live: its own copy until
 * main runs it, then main's address, and after the tiles how long that address lasts (`HowLong`). What a press does is its tooltip; hovering, focusing or, on a phone, long-pressing Accept
 * or Merge draws an arrow from where the card stands to where the press takes it, the stops it moves through in one
 * tinted band: a hover only paints. No picture: one rarely stands for the work.
 * Minimised, it is one row. What a press does is the caller's.
 *
 * Before a Draft numbers it, the number's seat wears what the work is known by instead
 * (`knownBy`): the Board's mark for a task taken from the Board, else a quote, and work known only
 * by the person's request draws those words as theirs, muted, never as a title, and its pictures
 * after them (`QuotedRequest`). The seat keeps the number's footprint, so when the Draft opens the
 * number and its title fade in where they stand and nothing beside them moves.
 *
 * A task a crew takes is this same card (`crew`, `crewOnCard`), from the crew proposed for it to
 * Live: no stop lit while nobody has it, the crew under the path where solo work shows its Mate
 * (proposed, its line-up; at work, its one line with who works and its pieces done of planned),
 * and while the crew leads, its words and presses where the change's would stand. Ended with its
 * crew and no Draft, it is the ended row.
 */
import { AnimatedHeight } from "~/components/AnimatedHeight";
import { TimelineRowKeyCtx } from "~/components/chat/keptOpens";
import { RowHeightStepsCtx, useRowHeightSteps } from "~/components/chat/useRowHeightSteps";
import { PROCESS_PRESS_WORDS, STOP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  CHANGE_CARD_WORDS,
  cardRun,
  changeCard,
  type CardFacts,
  type CardPress,
  type CardStatus,
  type ChangeCardModel,
  type ChangeCardRun,
  type PathStop,
  type PhaseTip,
  phaseTips,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import type {
  PressedAct,
  ProcessAct,
  ProcessMate,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  askConfirmWords,
  MERGE_ASK_WORDS,
  mergeAskLabel,
  type ProcessMergeAsk,
} from "@t3tools/client-runtime/zerops/work/mergeAsk";
import type { DraftlessName } from "@t3tools/client-runtime/zerops/work/workTitle";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  CircleDashedIcon,
  EllipsisIcon,
  QuoteIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
import {
  createContext,
  Fragment,
  use,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Dot } from "~/components/ui/dot";
import { Group } from "~/components/ui/group";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { StopGlyph, type StopIndex, type StopStanding } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type { ChangeCardLinks } from "@t3tools/client-runtime/zerops/changeSites";
import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";
import { OnCanvasPress } from "../designs/review/ChangeOnCanvas";
import {
  type CrewCardAct,
  type CrewCardActions,
  type CrewOnCard,
  crewHoldsPieces,
} from "../../ask/crewOnCard.logic";
import { PiecesMeter } from "../../ask/EndedRunRow";
import {
  CrewLine,
  CrewPieces,
  CrewPresses,
  CrewProposed,
  CrewTurn,
  CrewSays,
  crewSaysFirst,
  CrewWords,
  crewHasWords,
} from "../../ask/CrewWorker";
import { AskPeople, type AskPeopleWords } from "../AskPeople";
import { MateFace, PersonAvatar } from "../primitives";
import { QuotedRequest, type QuotedRequestPictures } from "./QuotedRequest";
import { StopAtWork, type StopWorker } from "./StopAtWork";

export interface ChangeCardProps {
  /** The moment it stands at (`changeWorkProcess`), for whom, with what its application offers. */
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts?: CardFacts | undefined;
  /** Its Draft's number; none before its Mate saves it. */
  readonly number: number | undefined;
  readonly title: string;
  /**
   * What it is known by while no Draft numbers it (`draftlessName`): `task`, its Board task, whose
   * title names it; `request`, only the person's own words, which `title` then holds and the card
   * draws as theirs. Absent, a name its conversation gave it (a crew's task).
   */
  readonly knownBy?: DraftlessName["kind"] | undefined;
  /** Known by the person's request: its pictures, quoted after its words (`draftlessName`). */
  readonly pictures?: QuotedRequestPictures | undefined;
  readonly minimised: boolean;
  readonly onMinimised: (minimised: boolean) => void;
  /** Opens the change's detail. */
  readonly onOpen: () => void;
  readonly onPress: (press: PressedAct) => void;
  readonly onCopyLink?: (() => void) | undefined;
  /** Drop's confirmation, where HQ offers the reader Drop. */
  readonly onDrop?: (() => void) | undefined;
  /** Opens a Draft it includes or waits on, by its number. */
  readonly onRelated?: ((number: number) => void) | undefined;
  /** A press under way: its stop turns and the presses wait. */
  readonly pressing?: boolean | undefined;
  /**
   * How a press of an act stands (`changePressState`): `held`, it cannot be sent and is drawn
   * held, yet still takes the press, its why beside it on the open card ("Reconnecting. Try again in a moment.");
   * `waits`, another press is on its way and it stands disabled.
   */
  readonly standingOf?: ((act: ProcessAct) => PressStanding) | undefined;
  /** What came of the reader's last press (`changePressSaid`), said on the card until the next. */
  readonly said?: PressSaid | undefined;
  /** HQ asks the reader for its next step: the stop it stands at wears their mark. */
  readonly waits?: boolean | undefined;
  /**
   * Its side panel is open, or a message is aimed at it: it stands on the picked ground, and folded
   * it carries no press (the panel holds them).
   */
  readonly picked?: boolean | undefined;
  /** The caller's clock, for a still picture of a run. */
  readonly nowMs?: number | undefined;
  /**
   * The crew that does the work (`crewOnCard`), from its proposal on: the card draws it under its
   * path, and while it leads, its words and presses in place of the change's.
   */
  readonly crew?: CrewOnCard | undefined;
  /** What the crew's presses do; a crew drawn with none is drawn only. */
  readonly crewActions?: CrewCardActions | undefined;
  /** The crew's pieces stand open from the first frame: a still picture of them. */
  readonly piecesOpen?: boolean | undefined;
}

/**
 * How a press stands (`ChangeCardProps.standingOf`): free, waiting on another, or drawn held with
 * why it cannot be sent (`held`).
 */
export type PressStanding = "free" | "waits" | { readonly held: string };

/** Why the first held press of `presses` cannot be sent, where one is held. */
function heldWhy(
  presses: ReadonlyArray<CardPress>,
  standingOf: ((act: ProcessAct) => PressStanding) | undefined,
): string | undefined {
  for (const press of presses) {
    const standing = standingOf?.(press.act);
    if (typeof standing === "object") return standing.held;
  }
  return undefined;
}

/** A crew drawn with no host for its presses: every press is drawn and does nothing. */
const NO_CREW_ACTIONS: CrewCardActions = {
  onPress: () => {},
  onReply: () => {},
  onMenu: () => {},
  onPiece: () => {},
  faces: [],
};

/** A press as the card draws it: the first filled, what moves it nowhere quiet. */
interface DrawnPress extends CardPress {
  readonly look: "primary" | "secondary" | "quiet";
}

/** The reader's presses at its seat; none while it holds its stop's own, dimmed or just pressed. */
function drawnPresses(model: ChangeCardModel): ReadonlyArray<DrawnPress> {
  if (model.press === undefined || !("offers" in model.press)) return NO_PRESSES;
  return model.press.offers.map((offer, index) => ({
    ...offer,
    look:
      offer.act === "drop"
        ? "quiet"
        : index > 0 || offer.act === "open-release"
          ? "secondary"
          : "primary",
  }));
}

const NO_PRESSES: ReadonlyArray<DrawnPress> = [];

/**
 * The one way back: it asks its Mate, or a piece's builder, by name to change it. At Pull request
 * it also takes the Accept back, and its tooltip says so.
 */
const askPress = (mate: string, stop: PathStop, number: number | undefined): DrawnPress => ({
  act: "ask-to-change",
  label: PROCESS_PRESS_WORDS.askToChangeDraft(mate).label,
  look: "quiet",
  ...(stop === 1 && number !== undefined ? { does: CHANGE_CARD_WORDS.tipAskBack(number) } : {}),
});

/** Asking for its merge: whom to ask, by name or from the list; once asked, someone else, or take it back. */
const mergeAskPresses = (
  ask: ProcessMergeAsk | undefined,
  listed: boolean,
): ReadonlyArray<DrawnPress> => {
  if (ask === undefined) return NO_PRESSES;
  const [first, ...others] = ask.choices;
  return [
    ...(first === undefined || listed
      ? []
      : [
          {
            act: "ask-merge" as const,
            label: mergeAskLabel(ask),
            look: "quiet" as const,
            ...(others.length === 0 ? { people: [first.id] } : {}),
          },
        ]),
    ...(ask.mine === true
      ? [{ act: "take-back-ask" as const, label: MERGE_ASK_WORDS.takeBack, look: "quiet" as const }]
      : []),
  ];
};

/** The folded row's ask, while nobody is asked: beside no press of the reader's, it is the row's one. */
const rowAskOf = (model: ChangeCardModel): DrawnPress | undefined =>
  model.mergeAsking === undefined ||
  model.mergeAsking.asked.length > 0 ||
  rowPressOf(model) !== undefined
    ? undefined
    : mergeAskPresses(model.mergeAsking, false).find(({ act }) => act === "ask-merge");

/** The list of whom to ask for its merge: opened by its press, or with its sheet (`opened`). */
interface MergeAskList {
  /** The order it opened with (`AskPeople`); none while it is closed. */
  readonly order: ReadonlyArray<string> | null;
  /** Takes the card's presses: the ask that names nobody opens the list, every other goes on. */
  readonly press: (press: CardPress) => void;
  readonly close: () => void;
}

function useMergeAskList(
  ask: ProcessMergeAsk | undefined,
  onPress: (press: CardPress) => void,
  opened = false,
): MergeAskList {
  const [order, setOrder] = useState<ReadonlyArray<string> | null>(null);
  const [opens, setOpens] = useState(opened);
  const open = () => setOrder(ask?.choices.map(({ id }) => id) ?? null);
  if (opens && ask !== undefined) {
    setOpens(false);
    if (ask.choices.length > 1) open();
  }
  // Merged, gone or asked of everyone while it stood open: nobody is left to pick.
  if (order !== null && (ask?.choices.length ?? 0) === 0) setOrder(null);
  const close = useCallback(() => setOrder(null), []);
  return {
    order,
    press: (press) =>
      press.act === "ask-merge" && press.people === undefined ? open() : onPress(press),
    close,
  };
}

const MERGE_LIST_WORDS: AskPeopleWords = {
  who: MERGE_ASK_WORDS.who,
  last: MERGE_ASK_WORDS.last,
  confirm: askConfirmWords,
};

/** Whom to ask for its merge, under its presses, in the row's place of the ask that opened it. */
function MergeAskPeople({
  ask,
  list,
  pressing,
  standingOf,
}: {
  readonly ask: ProcessMergeAsk | undefined;
  readonly list: MergeAskList;
  readonly pressing: boolean;
  readonly standingOf: ((act: ProcessAct) => PressStanding) | undefined;
}) {
  if (ask === undefined || list.order === null) return null;
  return (
    <AskPeople
      key={list.order.join()}
      onClose={list.close}
      order={list.order}
      pick={{
        choices: ask.choices,
        more: ask.asked.length > 0,
        held: standingOf?.("ask-merge") === "waits",
        view: (_, word) => ({ word, busy: pressing, cue: pressing, line: null, failure: null }),
        onAsk: (people) => list.press({ act: "ask-merge", label: MERGE_ASK_WORDS.open, people }),
      }}
      words={MERGE_LIST_WORDS}
    />
  );
}

/** Its presses as the card and its sheet draw them: the stop's, the quiet way back beside them, then who to ask for its merge. */
const seatPresses = (
  model: ChangeCardModel,
  mate: string,
  number: number | undefined,
  /** The list of whom to ask stands open: the press that opened it is gone. */
  listed: boolean,
): ReadonlyArray<DrawnPress> => [
  ...drawnPresses(model),
  ...(model.reply ? [askPress(mate, model.stop, number)] : []),
  ...mergeAskPresses(model.mergeAsking, listed),
];

/** The word of the press that runs in its seat (Accepting…, Merging…). */
const runningOf = ({ press }: ChangeCardModel): string | undefined =>
  press !== undefined && "running" in press ? press.running : undefined;

/** The folded row's one press: the card's first, where the step is the reader's. */
const rowPressOf = (model: ChangeCardModel): DrawnPress | undefined =>
  drawnPresses(model).find(({ look }) => look === "primary");

/** The card's answer at its moment (`changeCard`): the card and its sheet each read this one. */
function useChangeCard(
  process: WorkProcess,
  reader: ProcessReader,
  facts: CardFacts | undefined,
): ChangeCardModel {
  return useMemo(() => changeCard(process, reader, facts), [facts, process, reader]);
}

/**
 * What each stop of its path says (`phaseTips`), against where it stands (`null`: nobody has it,
 * every stop ahead), naming the press that brings it to a stop ahead; none before its application's
 * name is known, and its stops say nothing.
 */
function usePhaseTips(
  process: WorkProcess,
  model: ChangeCardModel,
  at: PathStop | null,
  facts: CardFacts | undefined,
  number: number | undefined,
): ReadonlyArray<PhaseTip> | undefined {
  const app = facts?.app;
  const appProduction = facts?.appProduction;
  return useMemo(
    () =>
      app === undefined
        ? undefined
        : phaseTips(
            process,
            at ?? -1,
            { number, app, appProduction },
            at === null || model.press === undefined || !("offers" in model.press)
              ? []
              : model.press.offers,
          ),
    [app, appProduction, at, model.press, number, process],
  );
}

/**
 * Which of a card's two drawings stands: `acting`, which reads what sends its presses, wherever the
 * card draws a press (open, or folded with the reader's press on its row), else `settled`, which
 * reads nothing more. One model decides both what the card draws and whether it can send it.
 */
export function ChangeCardActing({
  process,
  reader,
  facts,
  minimised,
  picked = false,
  crewEnded = false,
  acting,
  settled,
}: {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts?: CardFacts | undefined;
  readonly minimised: boolean;
  readonly picked?: boolean | undefined;
  /** Its crew's task is over (`CrewOnCard.ended`): folded, it is the ended row. */
  readonly crewEnded?: boolean | undefined;
  readonly acting: ReactNode;
  readonly settled: ReactNode;
}) {
  const model = useChangeCard(process, reader, facts);
  const presses = rowPressOf(model) !== undefined || rowAskOf(model) !== undefined;
  const chosen = minimised && (picked || !presses) ? settled : acting;
  // Over with its crew, folded, it is the ended row, a box of its own.
  if (minimised && crewEnded) return chosen;
  // The box stands here, above the choice: a fold that turns one drawing into the other still
  // moves its height, never cut by a box drawn anew.
  return (
    <ChangeCardBox at={model.stop} minimised={minimised} picked={picked}>
      <BoxedContext value={true}>{chosen}</BoxedContext>
    </ChangeCardBox>
  );
}

/** A card drawn inside a box that already moves its height (`ChangeCardActing`) draws none. */
const BoxedContext = createContext(false);

/**
 * The card's one box, open or folded: its height moves between them (a request sent after it
 * folds it), never cut from one form to the other in a frame.
 */
function ChangeCardBox({
  at,
  minimised,
  picked,
  children,
}: {
  readonly at: PathStop;
  readonly minimised: boolean;
  readonly picked: boolean;
  readonly children: ReactNode;
}) {
  // In a conversation's row its height steps with the list (`useRowHeightSteps`), unless a box
  // around it steps it already; elsewhere it eases (`AnimatedHeight`).
  const steps = use(TimelineRowKeyCtx) !== null && !use(RowHeightStepsCtx);
  const boxRef = useRef<HTMLDivElement>(null);
  useRowHeightSteps(boxRef, steps, CHANGE_CARD_STEP_MS);
  const card = (
    <Card
      className="@container"
      data-change-card={minimised ? "minimised" : at}
      picked={picked}
      variant="default"
    >
      <AnimatedHeight>{children}</AnimatedHeight>
    </Card>
  );
  return steps ? <div ref={boxRef}>{card}</div> : card;
}

/** How long the card's height takes to move: `AnimatedHeight`'s span, in a row and out of one. */
export const CHANGE_CARD_STEP_MS = 200;

export function ChangeCard({ process, reader, facts, ...props }: ChangeCardProps) {
  const model = useChangeCard(process, reader, facts);
  // Nobody has it, proposed or over with its crew: no stop is lit.
  const unheld = props.crew !== undefined && (props.crew.offered || props.crew.over !== null);
  const pathAt = unheld ? null : model.stop;
  const tips = usePhaseTips(process, model, pathAt, facts, props.number);
  const boxed = use(BoxedContext);
  // Its Draft opened while it was drawn: its number and title arrive once, where they stand.
  const [drawn, setDrawn] = useState(props.number);
  const [arriving, setArriving] = useState(false);
  if (drawn !== props.number) {
    setDrawn(props.number);
    setArriving(drawn === undefined);
  }
  const arrival = useMemo(() => ({ arriving, onArrived: () => setArriving(false) }), [arriving]);
  // Held here, over both forms: the folded row's press unfolds the card with the list open.
  const list = useMergeAskList(model.mergeAsking, props.onPress);
  if (props.minimised && props.crew !== undefined && props.crew.ended !== null)
    return (
      <EndedCrewTask
        crew={props.crew}
        crewActions={props.crewActions ?? NO_CREW_ACTIONS}
        number={props.number}
        onExpand={() => props.onMinimised(false)}
        onOpen={props.onOpen}
        title={props.title}
      />
    );
  const drawing = {
    ...props,
    arrival,
    list,
    model,
    pathAt,
    tips,
    builder: process.part?.builder.name,
  };
  const form = props.minimised ? (
    <MinimisedCard {...drawing} />
  ) : (
    <OpenCard {...drawing} mate={process.mate.name} />
  );
  if (boxed) return form;
  return (
    <ChangeCardBox at={model.stop} minimised={props.minimised} picked={props.picked === true}>
      {form}
    </ChangeCardBox>
  );
}

/** Its Draft opening under the reader's eyes: what arrives with it fades in once (`ARRIVES`). */
interface HeadArrival {
  readonly arriving: boolean;
  readonly onArrived: () => void;
}

type DrawnProps = Omit<ChangeCardProps, "process" | "reader" | "facts"> & {
  readonly model: ChangeCardModel;
  /** Where its path stands; `null` while nobody has it: no stop is lit. */
  readonly pathAt: PathStop | null;
  /** What each stop of its path says, hovered or tapped (`phaseTips`); none, they say nothing. */
  readonly tips: ReadonlyArray<PhaseTip> | undefined;
  /** The builder whose own piece it carries, named after the title. */
  readonly builder: string | undefined;
  readonly arrival: HeadArrival;
  /** Whom to ask for its merge (`MergeAskPeople`). */
  readonly list: MergeAskList;
};

/** What arrives with a Draft fades in where it stands, once: nothing beside it moves. */
const ARRIVES = "transition-opacity duration-200 ease-out starting:opacity-0";

/**
 * The seat its number stands in, `#N`: on the card inside its head's press; at the head of its
 * sheet, larger. Before a Draft numbers it, what it is known by on the number's
 * own ground and footprint: the Board's mark for a task taken from the Board, else a quote, for
 * words said in its conversation. Never a number left blank: no Draft is missing, none exists yet.
 */
export function HeadSeat({
  number,
  knownBy,
  arrival,
  size = "card",
}: {
  readonly number: number | undefined;
  readonly knownBy?: DraftlessName["kind"] | undefined;
  readonly arrival?: HeadArrival | undefined;
  readonly size?: PathSize;
}) {
  const arriving = arrival?.arriving === true;
  // One chip throughout: its ground stands while what it holds changes.
  return (
    <Chip
      form={number === undefined ? "mark" : "change"}
      muted={number === undefined}
      size={size === "sheet" ? "lg" : "md"}
    >
      {number === undefined ? (
        <>
          {knownBy === "task" ? (
            <SquareKanbanIcon aria-hidden="true" />
          ) : (
            <QuoteIcon aria-hidden="true" />
          )}
          <span className="sr-only">{CHANGE_CARD_WORDS.noDraft}</span>
        </>
      ) : (
        <span className={arriving ? ARRIVES : undefined} onTransitionEnd={arrival?.onArrived}>
          {`#${String(number)}`}
        </span>
      )}
    </Chip>
  );
}

/**
 * What the head calls the work: its title; known only by the person's request, those words as
 * theirs, muted and no heavier than the line, so they never pose as its name, and its pictures
 * after them (`QuotedRequest`).
 */
function HeadTitle({
  title,
  knownBy,
  pictures,
  size,
  arrival,
}: {
  readonly title: string;
  readonly knownBy: DraftlessName["kind"] | undefined;
  readonly pictures: QuotedRequestPictures | undefined;
  readonly size: "row" | "card";
  readonly arrival?: HeadArrival | undefined;
}) {
  const arriving = arrival?.arriving === true;
  return (
    <span
      className={cn(
        knownBy === "request" && "font-normal text-muted-foreground",
        arriving && ARRIVES,
      )}
      // Arriving, it is drawn anew: only a new element fades in.
      key={arriving ? "arriving" : "stands"}
    >
      {knownBy === "request" ? (
        <QuotedRequest pictures={pictures} size={size} words={title} />
      ) : (
        title
      )}
    </span>
  );
}

/**
 * The card's number and title as one press that opens its side panel: the whole head, never the
 * chip alone. `align` is the row's: the open card's title may wrap, the folded row's is one line.
 */
function HeadPress({
  number,
  knownBy,
  arrival,
  onOpen,
  align,
  children,
}: {
  /** Absent: no Draft numbers it yet. */
  readonly number: number | undefined;
  readonly knownBy?: DraftlessName["kind"] | undefined;
  readonly arrival?: HeadArrival | undefined;
  readonly onOpen: (from: HTMLElement) => void;
  readonly align: "start" | "center";
  readonly children: ReactNode;
}) {
  const seat = <HeadSeat arrival={arrival} knownBy={knownBy} number={number} />;
  return (
    <Button
      className="min-w-0 flex-1"
      onClick={(event) => onOpen(event.currentTarget)}
      variant="bare"
    >
      <span
        className={cn(
          // Under a finger its room reaches over the head's own, the head as tall as before.
          "flex min-w-0 gap-2 text-start pointer-coarse:-my-2 pointer-coarse:py-2",
          align === "start" ? "items-start" : "items-center",
        )}
      >
        {align === "start" ? <span className="flex h-6 shrink-0 items-center">{seat}</span> : seat}
        {children}
      </span>
    </Button>
  );
}

/**
 * The card's one status in the line's own ink: what is wrong first, after its one cross, then who is
 * on it or whom it waits for, led by their face. Never a red sentence. On the open card what is
 * wrong stands whole, on the lines it needs; the rest keeps to one line, whole where it is cut.
 */
function StatusWords({
  wrong,
  who,
  says,
  terse = false,
}: Pick<CardStatus, "wrong" | "who" | "says"> & {
  /** A folded row's: on a narrow card what is wrong stands whole, and without it only marks stay. */
  readonly terse?: boolean;
}) {
  const wordsGo = terse && wrong === undefined ? "@max-md:hidden" : undefined;
  return (
    <>
      {wrong === undefined ? null : (
        <span className="inline-flex min-w-0 items-start gap-1.5">
          <span className="flex h-lh shrink-0 items-center">
            <XIcon aria-hidden="true" className="size-3.5 text-status-failed" />
          </span>
          {terse ? (
            <TooltipWhole
              render={
                <span className="min-w-0 truncate @max-md:text-pretty @max-md:wrap-anywhere @max-md:whitespace-normal" />
              }
            >
              {wrong}
            </TooltipWhole>
          ) : (
            <span className="min-w-0 text-pretty wrap-anywhere">{wrong}</span>
          )}
        </span>
      )}
      {says === undefined ? null : (
        <span
          className={cn("inline-flex min-w-0 items-center gap-1.5", wrong !== undefined && "ms-1")}
        >
          {who === undefined || who.at === "work" ? null : "tint" in who.face ? (
            <MateFace
              shape={who.face.shape}
              size={16}
              state={FACE_STATE[who.at]}
              tint={who.face.tint}
            />
          ) : (
            <PersonAvatar name={who.face.name} picture={who.face.picture} size={16} />
          )}
          <TooltipWhole render={<span className={cn("min-w-0 truncate", wordsGo)} />}>
            {says}
          </TooltipWhole>
        </span>
      )}
    </>
  );
}

const FACE_STATE = { work: "working", rest: "idle", asleep: "sleep" } as const;

/** The status as the folded row says it: its words short where it has them, its Drafts by number. */
function foldedStatus({ status }: ChangeCardModel): CardStatus | undefined {
  if (status === undefined) return undefined;
  const says = [
    status.short?.says ?? status.says,
    status.drafts?.map(({ number }) => `#${String(number)}`).join(", "),
  ].filter((part) => part !== undefined);
  return {
    ...status,
    wrong: status.short?.wrong ?? status.wrong,
    says: says.length === 0 ? undefined : says.join(" "),
  };
}

/**
 * Who moves it now, as the stop it stands at draws them: the Mate its status names at work, else no
 * one face (a crew, whose faces stand on its own line, a check, a merge, a release, a press on its
 * way); absent while it rests.
 */
function workerOf(
  { moves, status }: ChangeCardModel,
  crew: CrewOnCard | undefined,
  pressing: boolean,
): StopWorker | undefined {
  if (crew !== undefined)
    return crew.pulse || crew.progress !== null || pressing ? "faceless" : undefined;
  if (status?.who?.at === "work" && "tint" in status.who.face) return status.who.face;
  return moves || pressing ? "faceless" : undefined;
}

/** HQ's ask shows while nobody is at it: not while its Mate has it, nor while a press runs. */
const mayWait = ({ now }: ChangeCardModel): boolean =>
  now.is !== "worked-on" &&
  now.is !== "asks" &&
  now.is !== "paused" &&
  now.is !== "told" &&
  now.is !== "pressed";

/**
 * The card folded to one row: its stop with who works on it (`StopAtWork`, the reader's
 * mark where the step is theirs), its number, its title, its words short, and where the step is
 * the reader's its one press: the mark and the press say whose move it is, never a label. Picked, it
 * has no press: the open panel holds them.
 */
function MinimisedCard({
  model,
  number,
  title,
  knownBy,
  pictures,
  arrival,
  onMinimised,
  onOpen,
  list,
  pressing = false,
  standingOf,
  said,
  waits,
  picked = false,
  crew,
  crewActions = NO_CREW_ACTIONS,
}: DrawnProps) {
  // While its crew leads, the row says the crew's word and carries the crew's first press.
  const leads = crew?.leads === true;
  const press = picked || leads ? undefined : (rowPressOf(model) ?? rowAskOf(model));
  const running = runningOf(model);
  const status = foldedStatus(model);
  const crewPress =
    picked || !leads ? undefined : crew.presses.find((candidate) => candidate.look === "primary");
  const standing = press === undefined ? "free" : (standingOf?.(press.act) ?? "free");
  const tone = crew?.failed === true ? "failed" : "own";
  const yours = leads ? crew.waits : waits === true && mayWait(model);
  return (
    <>
      <div className="flex min-w-0 items-center gap-x-2 gap-y-1 px-3 py-2.5 @max-md:flex-wrap sm:px-4">
        <StopAtWork
          // Over with its crew, it wears the struck glyph its ended row does.
          ended={crew !== undefined && crew.over !== null}
          label={crew?.over ?? STOP_WORDS[model.stop]}
          stop={(crew?.offered === true ? 0 : model.stop + 1) as StopIndex}
          tone={tone}
          waits={yours}
          worker={workerOf(model, leads ? crew : undefined, pressing)}
        />
        <HeadPress
          align="center"
          arrival={arrival}
          knownBy={knownBy}
          number={number}
          onOpen={onOpen}
        >
          <Text className="min-w-0 flex-1" truncate variant="heading">
            <HeadTitle
              arrival={arrival}
              knownBy={knownBy}
              pictures={pictures}
              size="row"
              title={title}
            />
          </Text>
        </HeadPress>
        {leads ? (
          <span className="hidden max-w-[45%] min-w-0 shrink-0 items-center gap-3 overflow-hidden sm:flex">
            {crew.word === null || crew.end?.kind === "meter" ? null : (
              <Text className="min-w-0" truncate variant="meta">
                {crew.word}
              </Text>
            )}
            {crew.end?.kind !== "meter" ? null : (
              <PiecesMeter barGoes="@max-md:hidden" meter={crew.end.meter} />
            )}
          </span>
        ) : status === undefined ? null : (
          <Text
            className={cn(
              "flex max-w-[45%] min-w-0 shrink-0 items-center gap-1.5 overflow-hidden",
              // On a narrow card what is wrong takes the line under the title, so both can be read.
              status.wrong !== undefined &&
                "@max-md:order-last @max-md:max-w-full @max-md:basis-full @max-md:flex-wrap",
            )}
            render={<div />}
            variant="meta"
          >
            <StatusWords {...status} terse />
          </Text>
        )}
        {crewPress === undefined ? null : (
          <Button
            disabled={crewPress.disabled}
            onClick={(event) => crewActions.onPress(crewPress, event.currentTarget)}
            size="xs"
            variant="primary"
          >
            {crewPress.label}
          </Button>
        )}
        {/* Merge running keeps its seat on the row too. */}
        {press !== undefined || running === undefined ? null : (
          <Button disabled size="xs" variant="primary">
            <Spinner />
            {running}
          </Button>
        )}
        {press === undefined ? null : (
          <PressTip does={press.does}>
            <Button
              aria-disabled={typeof standing === "object" || undefined}
              disabled={pressing || standing === "waits"}
              onClick={() => {
                list.press(press);
                // Whom to ask is picked on the open card.
                if (press.act === "ask-merge" && press.people === undefined) onMinimised(false);
              }}
              size="xs"
              variant={press.look === "quiet" ? "outline" : press.look}
            >
              {press.label}
            </Button>
          </PressTip>
        )}
        <ExpandPress onExpand={() => onMinimised(false)} />
      </div>
      {said === undefined ? null : (
        <div className="-mt-1.5 px-3 pb-2.5 sm:px-4">
          <PressAnswer said={said} />
        </div>
      )}
    </>
  );
}

/** What a press does, in its tooltip: under it, so it never covers the stops its hover lights. */
function PressTip({
  does,
  children,
}: {
  readonly does: string | undefined;
  readonly children: ReactElement;
}) {
  // Said to a screen reader too.
  const id = useId();
  if (does === undefined) return children;
  return (
    <Tooltip>
      <TooltipTrigger aria-describedby={id} render={children} />
      <span hidden id={id}>
        {does}
      </span>
      <TooltipPopup side="bottom">{does}</TooltipPopup>
    </Tooltip>
  );
}

/** Opens a folded card; the open card's minimise wears the same mark the other way. */
function ExpandPress({ onExpand }: { readonly onExpand: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={CHANGE_CARD_WORDS.expand}
            onClick={onExpand}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <ChevronsUpDownIcon />
      </TooltipTrigger>
      <TooltipPopup>{CHANGE_CARD_WORDS.expand}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A task that ended with its crew and no Draft (stopped, finished with nothing to add, its crew
 * removed), as the card folded to one row where it happened: its struck-through glyph, its seat
 * and its title, which open its sheet, how far its pieces got, and how it ended with when.
 * It opens to the card again while its crew stands; a removed crew leaves nothing to open.
 */
/** A press or way of the card's Board task's, the one thing its ended row still offers. */
const ofTask = (item: { readonly act: CrewCardAct } | { readonly action: CrewCardAct }): boolean =>
  ("act" in item ? item.act : item.action).kind === "task";

function EndedCrewTask({
  crew,
  crewActions,
  number,
  title,
  onOpen,
  onExpand,
}: {
  readonly crew: CrewOnCard;
  readonly crewActions: CrewCardActions;
  readonly number: number | undefined;
  readonly title: string;
  readonly onOpen: () => void;
  readonly onExpand: () => void;
}) {
  const word = crew.ended ?? "";
  return (
    <Card className="@container" data-change-card="ended" variant="default">
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4">
        {/* Its work in a Draft, or a run that finished, is not off the path: this stretch of it is
            passed. Only a run stopped or put off wears the struck glyph. */}
        {crew.draft === null && !crew.finished ? (
          <StopGlyph ended label={word} stop={0} />
        ) : (
          <StopGlyph label={word} standing="passed" stop={1} />
        )}
        <HeadPress align="center" number={number} onOpen={onOpen}>
          <Text className="min-w-0 flex-1" truncate variant="heading">
            {title}
          </Text>
        </HeadPress>
        {crew.end?.kind !== "meter" ? null : (
          <PiecesMeter barGoes="@max-md:hidden" meter={crew.end.meter} />
        )}
        <Text className="shrink-0 ps-1 whitespace-nowrap" variant="meta">
          {word}
        </Text>
        {/* Its Board task's Mark done, where it is that task's one card and done by hand. */}
        {crew.presses.filter(ofTask).map((press) => (
          <Button
            key={press.label}
            onClick={(event) => crewActions.onPress(press, event.currentTarget)}
            size="sm"
            variant="secondary"
          >
            {press.label}
          </Button>
        ))}
        {!crew.menu.some(ofTask) ? null : (
          <CardMenu
            ways={crew.menu.filter(ofTask).map((item) => ({
              label: item.label,
              onPress: () => crewActions.onMenu(item.action),
            }))}
          />
        )}
        {/* Its crew gone, nothing opens here; its work in a Draft, only while the run left a way on
            (work left to start again on): the Draft's own card stands for the rest. */}
        {crew.gone || (crew.draft !== null && crew.menu.every(ofTask)) ? null : (
          <ExpandPress onExpand={onExpand} />
        )}
      </div>
    </Card>
  );
}

/**
 * A change that left the ladder without landing (dropped), as the card folded to one row: its
 * struck-through glyph, its number and title, which open its sheet, and how it ended in a word.
 * Nothing is left on it to press or unfold.
 */
export function EndedChangeCard({
  number,
  title,
  word,
  stop,
  onOpen,
}: {
  readonly number: number;
  readonly title: string;
  /** How it ended, as its standing says it: Dropped, or Merged with #N. */
  readonly word: string;
  /** Another's landing carried it: the stop it stands at there, never the dropped mark. */
  readonly stop?: StopIndex | undefined;
  /** Opens where its work is, from what was pressed. */
  readonly onOpen: (from: HTMLElement) => void;
}) {
  return (
    <Card data-change-card="ended" variant="default">
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4">
        <StopGlyph ended={stop === undefined} label={word} stop={stop ?? 0} />
        <HeadPress align="center" number={number} onOpen={onOpen}>
          <Text className="min-w-0 flex-1" truncate variant="heading">
            {title}
          </Text>
        </HeadPress>
        <Text className="shrink-0 whitespace-nowrap" variant="meta">
          {word}
        </Text>
      </div>
    </Card>
  );
}

/** What a surface says of the reader's press: why it cannot be sent, or what came of it. */
export type PressSaid = { readonly line: string; readonly failed: boolean };

/** The one line about the reader's press, on the card or under a list's row, read out as it changes. */
export function PressAnswer({
  said,
  className,
}: {
  readonly said: PressSaid;
  /** Layout only: where the line stands on its surface. */
  readonly className?: string | undefined;
}) {
  return (
    <Text
      className={cn("flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1", className)}
      render={<div role="status" />}
      variant="note"
    >
      {said.failed ? <Dot tone="danger" /> : null}
      <span>{said.line}</span>
    </Text>
  );
}

/** The card's status in its last row: a machine's progress, the Drafts it names, or its words. */
function StatusLine({
  model,
  onRelated,
  nowMs,
  seated,
}: {
  readonly model: ChangeCardModel;
  readonly onRelated: ChangeCardProps["onRelated"];
  readonly nowMs: number | undefined;
  /** A press stands before it: the line keeps a step apart from it, and takes its own on a narrow card. */
  readonly seated: boolean;
}) {
  const { status } = model;
  if (status === undefined) return null;
  const apart = seated && "ms-2 @max-md:ms-0 @max-md:basis-full";
  const run = status.meter === undefined ? undefined : cardRun(model);
  if (run !== undefined)
    return (
      <span className={cn("flex min-w-0 @max-md:basis-full @max-md:*:flex-1", apart)}>
        <RunLine nowMs={nowMs} run={run} />
      </span>
    );
  return (
    <Text
      className={cn("flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5", apart)}
      render={<div />}
      variant="remark"
    >
      <StatusWords {...status} />
      {/* Each opens its own Draft. */}
      {status.drafts?.map(({ number, title }) => (
        <Button key={number} onClick={() => onRelated?.(number)} variant="bare">
          <span className="flex min-w-0 items-center gap-1.5">
            <Chip form="change">{`#${String(number)}`}</Chip>
            {title === undefined ? null : (
              <span className="min-w-0 truncate text-foreground">{title}</span>
            )}
          </span>
        </Button>
      ))}
    </Text>
  );
}

/** A build or a release as one line, as tall as the presses beside it: the clock runs from its start. */
function RunLine({
  run,
  nowMs,
}: {
  readonly run: ChangeCardRun;
  readonly nowMs: number | undefined;
}) {
  return (
    <Progress
      at={run.at}
      className="min-w-0"
      // The stop above turns while it runs: no second mark says so.
      glyph={false}
      identity={run.label}
      label={run.label}
      meter={run.meter}
      nowMs={nowMs}
      paceMs={run.usualMs ?? null}
      size="inline"
      startedAtMs={run.startedAt === undefined ? null : Date.parse(run.startedAt)}
      steps={run.steps}
    />
  );
}

/** Where a change runs, its links once they are read and hold a part (`changeCardLinks`). */
type DrawnLinks = Exclude<ChangeCardLinks, { readonly kind: "none" }>;

const drawnLinks = ({ links }: ChangeCardModel): DrawnLinks | undefined =>
  links === undefined || links === "reading" || links.parts.length === 0 ? undefined : links;

/**
 * Where a change runs, as its card and its sheet both draw it: its tiles, its front door first, then
 * the parts it changed, what it runs beside folded behind +N; at the row's end the one press that
 * stands the change's pages on the canvas (`OnCanvasPress`), where its host offers it.
 */
function ChangeTiles({ links }: { readonly links: DrawnLinks }) {
  return (
    <ChangeSiteTiles
      after={
        <>
          <HowLong links={links} />
          <OnCanvasPress />
        </>
      }
      parts={links.parts}
      place={links.place}
      said={links.kind !== "copy"}
    />
  );
}

/**
 * How long the addresses last, quiet in the room the tiles leave in their row: the longest of its
 * words that fits, so it never takes a row of its own. Nothing where no tile opens anything.
 */
function HowLong({ links }: { readonly links: DrawnLinks }) {
  if (!links.parts.some(({ address }) => address !== undefined)) return null;
  const { open, merged, main } = CHANGE_CARD_WORDS.lasts;
  const [word, short, whole] =
    links.place === "main" ? main : links.main === undefined ? open : merged;
  return (
    <Text className="@container -ms-2 min-w-0 flex-1 basis-0" render={<span />} variant="meta">
      <span className="hidden ps-3 whitespace-nowrap @min-[4.75rem]:block @min-[10.5rem]:hidden">
        {word}
      </span>
      <span className="hidden ps-3 whitespace-nowrap @min-[10.5rem]:block @min-[22rem]:hidden">
        {short}
      </span>
      <span className="hidden ps-3 whitespace-nowrap @min-[22rem]:block">{whole}</span>
    </Text>
  );
}

function OpenCard({
  model,
  pathAt,
  tips,
  builder,
  mate,
  number,
  title,
  knownBy,
  pictures,
  arrival,
  onMinimised,
  onOpen,
  onPress,
  list,
  onCopyLink,
  onDrop,
  onRelated,
  pressing = false,
  standingOf,
  said,
  nowMs,
  waits = false,
  crew,
  crewActions = NO_CREW_ACTIONS,
  piecesOpen = false,
}: DrawnProps & {
  /** Its Mate's name, who is asked to change it. */
  readonly mate: string;
}) {
  // The press hovered or focused: the arrow and the band say where it takes the card.
  const [hovered, setHovered] = useState<CardPress | undefined>(undefined);
  // The crew's pieces: a hand's choice stands; until one, open while its run is on (`unfolds`).
  const [pieces, setPieces] = useState<boolean | null>(piecesOpen ? true : null);
  const shown = pressing ? undefined : hovered;
  // While its crew leads, the crew's words, progress and presses stand where the change's would.
  const leads = crew?.leads === true;
  const running = runningOf(model);
  const presses = seatPresses(model, builder ?? mate, number, list.order !== null);
  const piecesShown = crew !== undefined && (pieces ?? crew.unfolds);
  // What waits on the reader stands as their own part under the crew's line, before its pieces:
  // their move, their answer and its presses, and what their last press said.
  const turn = leads && crew.waits;
  // Held, its why stands beside its presses in place of what it waits for, said once.
  const held = leads ? undefined : heldWhy(presses, standingOf);
  const pressSaid = said?.line === held ? undefined : said;
  const menu = crew?.menu ?? [];
  // The crew's one line stands on the card: its pieces open under it.
  const lined =
    crew !== undefined && crew.lineUp === null && (crew.seats.length > 0 || crew.end !== null);
  // What happens now is read before the pieces, as in the crew's own window.
  const saysFirst = leads && lined && crewSaysFirst(crew);
  const yours = !turn ? null : (
    <CrewTurn actions={crewActions} crew={crew} listed={piecesShown && lined}>
      {said === undefined ? null : <PressAnswer said={said} />}
    </CrewTurn>
  );
  // Where it last ran stands while its group folds away; while its tiles are read, their row's room.
  const links = drawnLinks(model);
  const reading = model.links === "reading";
  const [place, setPlace] = useState(links);
  if (links !== undefined && links !== place) setPlace(links);
  const runs = links !== undefined || reading;
  const seated = model.press !== undefined || presses.length > 0;
  const hasNext = leads
    ? crew.progress !== null ||
      (!saysFirst && crewHasWords(crew)) ||
      (!turn &&
        (pressSaid !== undefined ||
          (!saysFirst && (crew.reply !== null || crew.presses.length > 0))))
    : seated || model.status !== undefined || pressSaid !== undefined;
  return (
    <>
      {/* A column, not a grid: the folded place's negative margin takes its gap back only here. */}
      <div className="flex min-w-0 flex-col gap-5 px-3 py-4 sm:px-4">
        {/* What it is and where it stands: the stops hug the title. */}
        <div className="grid min-w-0 gap-2.5">
          <div className="flex min-w-0 items-start gap-2">
            <Text className="flex min-w-0 flex-1" render={<h3 />} variant="headline">
              <HeadPress
                align="start"
                arrival={arrival}
                knownBy={knownBy}
                number={number}
                onOpen={onOpen}
              >
                <span className="line-clamp-2 min-w-0">
                  <HeadTitle
                    arrival={arrival}
                    knownBy={knownBy}
                    pictures={pictures}
                    size="card"
                    title={title}
                  />
                  {builder === undefined ? null : (
                    <>
                      {" "}
                      <span className="font-normal whitespace-nowrap text-muted-foreground">{`· ${builder}`}</span>
                    </>
                  )}
                </span>
              </HeadPress>
            </Text>
            {/* Its presses keep to the title's first line: they never make the head taller. */}
            <div className="-my-0.5 flex shrink-0 items-center gap-0.5 pointer-coarse:gap-4">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={CHANGE_CARD_WORDS.minimise}
                      onClick={() => onMinimised(true)}
                      size="icon-sm"
                      variant="ghost"
                    />
                  }
                >
                  <ChevronsDownUpIcon />
                </TooltipTrigger>
                <TooltipPopup>{CHANGE_CARD_WORDS.minimise}</TooltipPopup>
              </Tooltip>
              {number === undefined && menu.length === 0 ? null : (
                <CardMenu
                  onStop={model.mayStop ? () => onPress({ act: "stop-check" }) : undefined}
                  onCopyLink={number === undefined ? undefined : onCopyLink}
                  onDrop={number === undefined ? undefined : onDrop}
                  ways={menu.map((item) => ({
                    label: item.label,
                    onPress: () => crewActions.onMenu(item.action),
                  }))}
                />
              )}
            </div>
          </div>
          <Path
            at={pathAt}
            last={model.last}
            tips={tips}
            failed={crew?.failed === true}
            worker={workerOf(model, leads ? crew : undefined, pressing)}
            // A move under way draws where it goes; else the press hovered.
            toward={leads ? shown?.toward : (model.toward ?? shown?.toward)}
            waits={leads ? crew.waits : waits && mayWait(model)}
          />
          {/* Who does it, where solo work shows its Mate: the crew's one line, its pieces under it. */}
          {!lined ? null : (
            <CrewLineBlock
              actions={crewActions}
              crew={crew}
              onFold={() => setPieces(!piecesShown)}
              open={piecesShown}
              says={
                saysFirst ? (
                  <CrewSays actions={crewActions} crew={crew} listed={piecesShown} />
                ) : null
              }
              yours={yours}
            />
          )}
        </div>
        {/* Who would do it, while it is proposed: the crew as a crew is drawn everywhere. */}
        {crew === undefined || crew.lineUp === null ? null : <CrewProposed crew={crew} />}
        {/* With no line of the crew's to stand under, the reader's part follows who would do it. */}
        {turn && !lined ? yours : null}
        {/* Where it runs, a group of its own. Once it is live it folds away, the card's one change of
            height, and its gap folds with it. The panel clips what leaves its box, and a changed
            tile's dot stands over its corner: the panel starts 6 px higher and its tiles 6 px lower,
            so the dot is inside and the tiles stay where they were. */}
        <div
          className={cn(
            "min-w-0 transition-[margin] duration-200 motion-reduce:transition-none",
            hasNext && "-mb-5",
            // Nothing after it either: the head ends the card, with no gap of its own.
            runs ? "-mt-1.5" : !hasNext && "-mt-5",
          )}
        >
          <Collapsible open={runs}>
            {place === undefined && !reading ? null : (
              <CollapsiblePanel>
                <div
                  className={cn("min-w-0 pt-1.5", hasNext && "pb-5")}
                  data-change-place={place?.kind}
                >
                  {place === undefined ? <div className="h-7" /> : <ChangeTiles links={place} />}
                </div>
              </CollapsiblePanel>
            )}
          </Collapsible>
        </div>
        {/* What happens next, a group of its own: the stop's press keeps one seat, its ask right
            beside it, then what it waits for. */}
        {!hasNext ? null : (
          <div className="grid min-w-0 content-start gap-2.5">
            {!leads ? null : (
              <>
                {saysFirst ? null : <CrewWords crew={crew} />}
                {crew.progress === null ? null : <RunLine nowMs={nowMs} run={crew.progress} />}
                {turn || saysFirst ? null : <CrewPresses actions={crewActions} crew={crew} />}
              </>
            )}
            {leads ? null : (
              <div
                className="flex min-h-8 min-w-0 flex-wrap items-center gap-2"
                data-change-seat=""
              >
                {running === undefined ? null : (
                  <SeatPress fills={presses.length > 0} label={running} running />
                )}
                {model.press === undefined || !("held" in model.press) ? null : (
                  <SeatPress fills={presses.length > 0} label={model.press.held} />
                )}
                {presses.length === 0 ? null : (
                  <CardPresses
                    at={model.stop}
                    disabled={pressing}
                    standingOf={standingOf}
                    number={number}
                    onHover={setHovered}
                    onPress={list.press}
                    presses={presses}
                  />
                )}
                {held !== undefined ? null : (
                  <StatusLine model={model} nowMs={nowMs} onRelated={onRelated} seated={seated} />
                )}
              </div>
            )}
            {leads ? null : (
              <MergeAskPeople
                ask={model.mergeAsking}
                list={list}
                pressing={pressing}
                standingOf={standingOf}
              />
            )}
            {turn || pressSaid === undefined ? null : <PressAnswer said={pressSaid} />}
          </div>
        )}
      </div>
    </>
  );
}

/**
 * The crew's one line under the path and its pieces opened under it, with the reader's part
 * (`yours`) between them where something of the crew waits on them: the card's and its sheet's.
 */
export function CrewLineBlock({
  crew,
  actions,
  open,
  onFold,
  yours,
  says = null,
  named,
  whole,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly open: boolean;
  readonly onFold: () => void;
  readonly yours: ReactNode | null;
  /** What the run says of itself now (`crewSaysFirst`), read before the pieces. */
  readonly says?: ReactNode | null;
  /** Off where the crew's name already stands beside the line (`CrewLine`). */
  readonly named?: boolean | undefined;
  /** In the work's own sheet, which cuts nothing of what comes next (`CrewPieceList`). */
  readonly whole?: boolean | undefined;
}) {
  return (
    <div className="grid min-w-0">
      <CrewLine
        crew={crew}
        faceOpens={actions.faceOpens}
        named={named}
        onFold={crewHoldsPieces(crew) ? onFold : null}
        open={open}
      />
      {/* A group of its own, twice the head's own step from the crew's line. */}
      {yours === null ? null : <div className="pt-5 empty:hidden">{yours}</div>}
      {says === null ? null : <div className="pt-4 empty:hidden">{says}</div>}
      <CrewPieces
        actions={actions}
        crew={crew}
        open={open}
        ruled={yours === null && says === null}
        whole={whole}
      />
    </div>
  );
}

const NO_WAYS: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }> = [];

/** The card's ···: what is rarely pressed. */
function CardMenu({
  onStop,
  onCopyLink,
  onDrop,
  ways = NO_WAYS,
}: {
  readonly onStop?: (() => void) | undefined;
  readonly onCopyLink?: (() => void) | undefined;
  readonly onDrop?: (() => void) | undefined;
  /** Its crew's quiet ways on (Stop, Not now), before the change's own link and Drop. */
  readonly ways?: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }>;
}) {
  if (onStop === undefined && onCopyLink === undefined && onDrop === undefined && ways.length === 0)
    return null;
  return (
    <Menu modal={false}>
      <MenuTrigger
        render={<Button aria-label={CHANGE_CARD_WORDS.more} size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {onStop === undefined ? null : (
          <MenuItem onClick={onStop}>{CHANGE_CARD_WORDS.stopCheck}</MenuItem>
        )}
        {ways.map((way) => (
          <MenuItem key={way.label} onClick={way.onPress}>
            {way.label}
          </MenuItem>
        ))}
        {(onStop === undefined && ways.length === 0) ||
        (onCopyLink === undefined && onDrop === undefined) ? null : (
          <MenuSeparator />
        )}
        {onCopyLink === undefined ? null : (
          <MenuItem onClick={onCopyLink}>{CHANGE_CARD_WORDS.copyLink}</MenuItem>
        )}
        {onCopyLink === undefined || onDrop === undefined ? null : <MenuSeparator />}
        {onDrop === undefined ? null : (
          <MenuItem onClick={onDrop}>{CHANGE_CARD_WORDS.drop}</MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );
}

/**
 * The stop's press while nothing of the reader's stands in its seat: dimmed while it waits (its
 * words beside it say for what), or running in place once pressed, its spinner leading.
 */
function SeatPress({
  label,
  running = false,
  fills,
}: {
  readonly label: string;
  readonly running?: boolean;
  /** Presses share its row: on a narrow card it fills it as its lit press will, so nothing beside it moves when it lights. */
  readonly fills: boolean;
}) {
  return (
    <Button
      className={fills ? "@max-md:flex-1" : undefined}
      disabled
      size="md"
      variant={running ? "primary" : "secondary"}
    >
      {running ? <Spinner /> : null}
      {label}
    </Button>
  );
}

/**
 * A card's presses in one row. Where it can go more than one stop on, the nearest leads and ▾
 * lists every destination, each with its own small path and what it does; the rest follow.
 */
function CardPresses({
  presses,
  at,
  number,
  disabled,
  standingOf,
  onHover,
  onPress,
}: {
  readonly presses: ReadonlyArray<DrawnPress>;
  readonly at: PathStop;
  readonly number: number | undefined;
  readonly disabled: boolean;
  readonly standingOf?: ((act: ProcessAct) => PressStanding) | undefined;
  readonly onHover: (press: CardPress | undefined) => void;
  readonly onPress: (press: CardPress) => void;
}) {
  // Waiting on another press, it stands disabled; held, it is drawn held and takes the press, its
  // why beside the presses with its mark turning.
  const waitsPress = (press: CardPress) => disabled || standingOf?.(press.act) === "waits";
  const heldPress = (press: CardPress) => typeof standingOf?.(press.act) === "object";
  const why = heldWhy(presses, standingOf);
  const note = why === undefined ? null : <HeldNote why={why} />;
  const destinations = presses.filter((press) => press.toward !== undefined);
  const [lead] = destinations;
  const pathPress = (press: DrawnPress) => (
    <PathPress
      disabled={waitsPress(press)}
      key={press.act}
      standsHeld={heldPress(press)}
      onHover={onHover}
      onPress={onPress}
      press={press}
    />
  );
  if (lead === undefined || destinations.length < 2 || number === undefined)
    return (
      <>
        {presses.map(pathPress)}
        {note}
      </>
    );
  const howFar = CHANGE_CARD_WORDS.howFar(lead.label);
  return (
    <>
      <Group className="@max-md:flex-1">
        {pathPress(lead)}
        <Menu
          modal={false}
          onOpenChange={(open) => {
            if (!open) onHover(undefined);
          }}
        >
          <MenuTrigger
            render={
              <Button
                aria-disabled={heldPress(lead) || undefined}
                aria-label={howFar}
                disabled={destinations.every(waitsPress)}
                size="icon-md"
                variant="primary"
              />
            }
          >
            <ChevronDownIcon />
          </MenuTrigger>
          <MenuPopup align="start" className="w-96 max-w-[calc(100vw-2rem)]">
            {destinations.map((destination) => (
              <MenuItem
                aria-disabled={heldPress(destination) || undefined}
                className="items-start"
                disabled={waitsPress(destination)}
                key={destination.act}
                onClick={() => onPress(destination)}
                onFocus={() => onHover(destination)}
                onPointerEnter={() => onHover(destination)}
              >
                <span className="grid w-full min-w-0 gap-1">
                  <span className="flex items-center justify-between gap-3">
                    <span className="font-medium">{destination.label}</span>
                    <MiniPath at={at} toward={destination.toward ?? at} />
                  </span>
                  {destination.does === undefined ? null : (
                    <Text variant="note">{destination.does}</Text>
                  )}
                </span>
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      </Group>
      {presses.filter((press) => press.toward === undefined).map(pathPress)}
      {note}
    </>
  );
}

/** Why its presses are held, beside them: its mark turns until they can be sent. */
function HeldNote({ why }: { readonly why: string }) {
  return (
    <Text
      className="ms-2 flex min-w-0 items-center gap-1.5 @max-md:ms-0 @max-md:basis-full"
      render={<div role="status" />}
      variant="remark"
    >
      <CircleDashedIcon
        aria-hidden="true"
        className="size-3.5 shrink-0 animate-turn motion-reduce:animate-none"
      />
      <span className="min-w-0">{why}</span>
    </Text>
  );
}

const STOPS: ReadonlyArray<PathStop> = [0, 1, 2, 3];

/** A destination's own small path: the stops it moves through lit, those behind a dot. */
function MiniPath({ at, toward }: { readonly at: PathStop; readonly toward: PathStop }) {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center">
      {STOPS.map((stop) => (
        <Fragment key={stop}>
          {stop === 0 ? null : (
            <span
              className={cn(
                "h-px w-2.5",
                stop > at && stop <= toward ? "bg-foreground/45" : "bg-foreground/12",
              )}
            />
          )}
          {stop < at ? (
            <span className="flex size-3.5 items-center justify-center">
              <Dot size="sm" tone="neutral" />
            </span>
          ) : (
            <StopGlyph
              label={STOP_WORDS[stop]}
              standing={stop <= toward ? "here" : "ahead"}
              stop={(stop + 1) as StopIndex}
              tone={stop <= toward ? "own" : "muted"}
            />
          )}
        </Fragment>
      ))}
    </span>
  );
}

/** A press that draws, hovered or focused, where it takes the card; what it does is its tooltip. */
function PathPress({
  press,
  disabled,
  standsHeld,
  onHover,
  onPress,
}: {
  readonly press: DrawnPress;
  readonly disabled: boolean;
  /** Drawn held: it cannot be sent, and its press says why. */
  readonly standsHeld: boolean;
  readonly onHover: (press: CardPress | undefined) => void;
  readonly onPress: (press: CardPress) => void;
}) {
  // On a phone, a long press shows where it goes, as a hover does.
  const held = useRef<{ timer: number | undefined; shown: boolean }>({
    timer: undefined,
    shown: false,
  });
  const release = () => {
    window.clearTimeout(held.current.timer);
    held.current.timer = undefined;
  };
  return (
    <PressTip does={press.does}>
      <Button
        aria-disabled={standsHeld || undefined}
        // On a narrow card the stop's press fills the row its quiet ask shares; an ask that wraps
        // under a wide press stands centred under it. One with no press before it starts the row.
        className={press.look === "quiet" ? "@max-md:not-first:mx-auto" : "@max-md:flex-1"}
        disabled={disabled}
        onBlur={() => onHover(undefined)}
        onClick={() => {
          // A long press showed where it goes: lifting the finger is no press.
          if (held.current.shown) {
            held.current.shown = false;
            return;
          }
          onHover(undefined);
          onPress(press);
        }}
        onFocus={() => onHover(press)}
        onPointerCancel={release}
        onPointerDown={(event) => {
          if (event.pointerType !== "touch") return;
          held.current.shown = false;
          held.current.timer = window.setTimeout(() => {
            held.current.shown = true;
            onHover(press);
          }, LONG_PRESS_MS);
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") onHover(press);
        }}
        onPointerLeave={(event) => {
          release();
          if (event.pointerType === "mouse") onHover(undefined);
        }}
        onPointerUp={release}
        size="md"
        variant={press.look === "quiet" ? "outline" : press.look}
      >
        {press.label}
      </Button>
    </PressTip>
  );
}

/** How long a finger rests on a press before it shows where the press goes. */
const LONG_PRESS_MS = 450;

/** How a press's move fades out on the path, in about 120 ms (each piece draws in over its own 200 ms), at once where the reader asks for less motion. */
const MOVE = "transition duration-120 ease-out motion-reduce:transition-none";

/**
 * The stops a press moves the card through share one tint, each stop and the connector between
 * them its own piece of it: a stop rounds only where the band ends, so its pieces read as one.
 */
const BAND =
  "data-band:bg-primary/10 data-band:duration-200 data-[band=start]:rounded-e-none data-[band=end]:rounded-s-none data-[band=mid]:rounded-none";

/** Where a stop stands in the band of a press's move. */
type BandPart = "start" | "mid" | "end" | "both";

/** A stop's mark: its glyph, its ink and whether it wears the reader's mark. */
interface StopMark {
  readonly stop: StopIndex;
  readonly standing: StopStanding;
  readonly tone: "failed" | "own" | "muted";
  readonly waits: boolean;
}

/**
 * One stop on the path: its glyph and its name, its phase in a tooltip on hover or tap (`tip`). A
 * stop it passed is done, its circle full; the one it stands at wears its own glyph. A stop ahead
 * holds its glyph in the muted ink under the hollow one, so a press's preview only cross-fades the
 * two and never looks like a stop the work reached.
 */
function PathStopMark({
  stop: i,
  tip,
  open,
  onOpenChange,
  at,
  failed,
  worker,
  band,
  waits,
  size,
}: {
  readonly stop: PathStop;
  /** What the stop is; none, it says nothing. */
  readonly tip: PhaseTip | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Where the work stands; -1 before anyone has it: no stop is lit. */
  readonly at: PathStop | -1;
  readonly failed: boolean;
  readonly worker: StopWorker | undefined;
  readonly band: BandPart | undefined;
  /** The work waits on the reader: the stop it stands at wears their mark. */
  readonly waits: boolean;
  readonly size: PathSize;
}) {
  const glyph = size === "sheet" ? "md" : "sm";
  const ahead = i > at;
  // A release is Production's own work: its ring turns there, while main keeps its branch.
  const worked = worker !== undefined && i === (at === 2 && worker === "faceless" ? 3 : at);
  const lit = band === undefined ? undefined : "";
  const own = (i + 1) as StopIndex;
  // Passed, the full circle, quiet; the one it stands at, its own glyph in the work's ink with the
  // reader's mark where it waits on them; ahead, the open ring.
  const mark: StopMark =
    i === at
      ? { stop: own, standing: "here", tone: failed ? "failed" : "own", waits }
      : { stop: own, standing: ahead ? "ahead" : "passed", tone: "muted", waits: false };
  const drawn = (
    <span
      className={cn(
        "flex items-center gap-2 rounded-full px-1.5 py-0.5 @max-[22rem]:gap-1.5 @max-[22rem]:px-1 @max-[20rem]:px-0.5",
        size === "sheet" && "max-sm:gap-1.5 max-sm:px-1",
        tip !== undefined && "tap-room",
        MOVE,
        BAND,
      )}
      data-band={band}
    >
      <span className="grid">
        <span
          className={cn(
            "col-start-1 row-start-1 flex",
            ahead && !worked && cn("data-lit:opacity-0 data-lit:duration-200", MOVE),
          )}
          data-lit={lit}
        >
          <StopAtWork
            label={STOP_WORDS[i]}
            size={glyph}
            {...mark}
            worker={worked ? worker : undefined}
          />
        </span>
        {ahead && !worked ? (
          <span
            aria-hidden="true"
            className={cn(
              "col-start-1 row-start-1 flex opacity-0 data-lit:opacity-100 data-lit:duration-200",
              MOVE,
            )}
            data-lit={lit}
          >
            <StopAtWork label={STOP_WORDS[i]} size={glyph} stop={own} tone="muted" />
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          size === "sheet" ? "text-line max-sm:text-caption" : "text-caption",
          "whitespace-nowrap",
          i === at ? "font-medium text-foreground" : "text-muted-foreground",
        )}
      >
        {STOP_WORDS[i]}
      </span>
    </span>
  );
  if (tip === undefined) return drawn;
  return (
    <Tooltip onOpenChange={onOpenChange} open={open}>
      <TooltipTrigger
        render={
          <Button className="cursor-default" onClick={() => onOpenChange(!open)} variant="bare" />
        }
      >
        {drawn}
      </TooltipTrigger>
      <TooltipPopup align="center" side="bottom" variant="rich">
        <PhaseTipBody mark={mark} tip={tip} />
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * A stop's phase: its name and what it is for the work now, one line of what happens there, and for
 * a stop ahead the press that brings the work there. Its mark is the stop's own on the path: a stop
 * not reached never wears a done one.
 */
function PhaseTipBody({ tip, mark }: { readonly tip: PhaseTip; readonly mark: StopMark }) {
  return (
    <div className="grid w-[300px] max-w-full gap-2.5 px-1.5 py-2">
      <div className="flex items-center gap-2.5">
        <StopGlyph label={tip.name} size="lg" {...mark} />
        <div className="grid">
          <Text variant="heading">{tip.name}</Text>
          <Text variant="note">{tip.head}</Text>
        </div>
      </div>
      <Text variant="description">{tip.line}</Text>
      {tip.foot === undefined ? null : (
        <div className="border-t pt-2">
          <Text variant="note">{tip.foot}</Text>
        </div>
      )}
    </div>
  );
}

/**
 * The line between two stops; on a press's move it carries the arrow, which draws from the stop it
 * stands at toward the one the press takes it to (`arrow` counts its pieces from there, `head`
 * marks the last of `head` pieces, where its point stands).
 */
function Connector({
  walked,
  band,
  arrow,
  head,
}: {
  readonly walked: boolean;
  readonly band: boolean;
  readonly arrow: number | undefined;
  readonly head: number | undefined;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("relative flex w-5 min-w-1 shrink items-center self-stretch", MOVE, BAND)}
      data-band={band ? "mid" : undefined}
    >
      <span className={cn("h-px w-full", walked ? "bg-foreground/35" : "bg-foreground/12")} />
      <span
        className={cn(
          "absolute inset-x-0 top-1/2 h-px origin-left scale-x-0 bg-foreground/70 opacity-0 data-arrow:scale-x-100 data-arrow:opacity-100 data-arrow:duration-200 data-[arrow=2]:delay-100",
          MOVE,
        )}
        data-arrow={arrow}
      />
      <ChevronRightIcon
        className={cn(
          "absolute -right-1 top-1/2 size-3 -translate-y-1/2 text-foreground/70 opacity-0 data-head:opacity-100 data-[head=1]:delay-150 data-[head=2]:delay-250",
          MOVE,
        )}
        data-head={head}
      />
    </span>
  );
}

/**
 * The card's own size, or its sheet's: names at 13 px, glyphs at 16 px, wrapped rows 6 px apart; on
 * a phone the sheet's names are the card's, so the whole path stands on one line.
 */
type PathSize = "card" | "sheet";

/**
 * Draft · Pull request · main · Production, where it stands; with `toward`, the arrow draws from it
 * to the stop a hovered press takes it to, and the stops it moves through stand in one tinted band.
 * The move only paints: no stop, connector or line moves. While the work waits on the reader the
 * stop it stands at wears their mark, the one sign of it: no label says it again.
 */
function Path({
  at: stands,
  last = 3,
  tips,
  failed,
  worker,
  toward,
  waits,
  size = "card",
}: {
  /** Where the work stands; `null` before anyone has it: no stop is lit. */
  readonly at: PathStop | null;
  /** The stop its way ends at. */
  readonly last?: PathStop | undefined;
  /** What each stop says, hovered or tapped; none, they say nothing. */
  readonly tips: ReadonlyArray<PhaseTip> | undefined;
  /** The stop it stands at wears the failed ink. */
  readonly failed: boolean;
  readonly worker: StopWorker | undefined;
  readonly toward?: PathStop | undefined;
  readonly waits: boolean;
  readonly size?: PathSize;
}) {
  // One stop's tip open at a time: a tap opens it, another stop's closes it.
  const [openTip, setOpenTip] = useState<PathStop | undefined>(undefined);
  // Before anyone has it, it stands before the first stop.
  const at = stands ?? -1;
  const to = toward !== undefined && toward > at ? toward : undefined;
  const inBand = (i: number) => to !== undefined && i > at && i <= to;
  const bandPart = (i: number): BandPart | undefined =>
    to === undefined || !inBand(i)
      ? undefined
      : to === at + 1
        ? "both"
        : i === at + 1
          ? "start"
          : i === to
            ? "end"
            : "mid";
  return (
    <div
      className={cn(
        "-ms-1.5 flex min-w-0 items-center @max-[22rem]:-ms-1 @max-[20rem]:-ms-0.5",
        // The stops keep one line, a phone's included: their connectors give way.
        size === "sheet" ? "sm:flex-wrap sm:gap-y-1.5" : "flex-nowrap",
      )}
      data-slot="path"
    >
      {STOPS.slice(0, last + 1).map((stop) => (
        <Fragment key={stop}>
          {stop === 0 ? null : (
            <Connector
              arrow={to !== undefined && stop > at && stop <= to ? stop - at : undefined}
              band={inBand(stop - 1) && inBand(stop)}
              head={stop === to ? to - at : undefined}
              walked={stop <= at}
            />
          )}
          <PathStopMark
            at={at}
            band={bandPart(stop)}
            onOpenChange={(open) => setOpenTip(open ? stop : undefined)}
            open={openTip === stop}
            tip={tips?.[stop]}
            worker={worker}
            size={size}
            stop={stop}
            failed={failed}
            waits={waits}
          />
        </Fragment>
      ))}
    </div>
  );
}

/**
 * The card's path at its sheet's scale where its page holds no card of the work: a Board task with
 * no Draft whose Mate's conversation the page does not hold, or that nobody has taken. It stands
 * at `at` (`null`: nobody has it, no stop lit), in the failed ink where it failed; each stop's tip
 * says what the card says of work `mate` builds in `app`, with no press.
 */
export function WorkPath({
  mate,
  app,
  ...props
}: {
  readonly mate: ProcessMate;
  readonly app: string;
  readonly at: PathStop | null;
  readonly failed: boolean;
  readonly worker: StopWorker | undefined;
  readonly waits: boolean;
}) {
  const at = props.at ?? -1;
  const tips = useMemo(
    () => phaseTips({ mate }, at, { number: undefined, app }, []),
    [app, at, mate],
  );
  return <Path size="sheet" tips={tips} {...props} />;
}

/**
 * The card in its expanded mode, as its sheet draws it under the head: its path at the sheet's
 * scale, `note` under it, then its line grown
 * into `steps`, handed the check the card runs and the card's own presses (`null`: none), so the
 * reader's step offers what the card does. Where its card says it runs (`links`), the card's own
 * tiles under the path (`ChangeTiles`), the same in every sheet.
 */
export function ChangeCardExpanded({
  process,
  reader,
  facts,
  number,
  pressing = false,
  standingOf,
  note,
  onPress,
  asksMerge = false,
  steps,
}: {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts?: CardFacts | undefined;
  /** Its Draft's number; none before its Mate saves it (a Board task's sheet). */
  readonly number: number | undefined;
  /** A press under way: the presses wait. */
  readonly pressing?: boolean | undefined;
  /** How each press stands, as on the card (`ChangeCardProps.standingOf`). */
  readonly standingOf?: ((act: ProcessAct) => PressStanding) | undefined;
  readonly note?: ReactNode;
  /** It opens on the list of whom to ask for its merge. */
  readonly asksMerge?: boolean | undefined;
  readonly onPress: (press: CardPress) => void;
  readonly steps: (run: ChangeCardRun | undefined, presses: ReactNode | null) => ReactNode;
}) {
  const model = useChangeCard(process, reader, facts);
  const tips = usePhaseTips(process, model, model.stop, facts, number);
  const links = drawnLinks(model);
  // The press hovered or focused: the arrow and the band say where it takes the card.
  const [hovered, setHovered] = useState<CardPress | undefined>(undefined);
  const list = useMergeAskList(model.mergeAsking, onPress, asksMerge);
  const listed = list.order !== null;
  const mate = (process.part?.builder ?? process.mate).name;
  const offered = seatPresses(model, mate, number, listed);
  const presses =
    offered.length === 0 && !listed ? null : (
      <>
        {offered.length === 0 ? null : (
          <CardPresses
            at={model.stop}
            disabled={pressing}
            number={number}
            onHover={setHovered}
            onPress={list.press}
            standingOf={standingOf}
            presses={offered}
          />
        )}
        <MergeAskPeople
          ask={model.mergeAsking}
          list={list}
          pressing={pressing}
          standingOf={standingOf}
        />
      </>
    );
  return (
    <>
      <Path
        at={model.stop}
        last={model.last}
        tips={tips}
        failed={false}
        worker={workerOf(model, undefined, pressing)}
        size="sheet"
        toward={model.toward ?? (pressing ? undefined : hovered?.toward)}
        // The sheet says that the step is the reader's once: the press at its foot
        // (`WorkSheetDock`), never again on its path or at the path's end.
        waits={false}
      />
      {links !== undefined ? (
        <ChangeTiles links={links} />
      ) : model.links === "reading" ? (
        // While its tiles are read, their places: they fill them, nothing moves.
        <div aria-hidden="true" className="flex h-7 gap-2">
          <Skeleton className="h-full w-20" surface="card" />
          <Skeleton className="h-full w-16" surface="card" />
        </div>
      ) : null}
      {note}
      <div className="min-w-0 pt-4">{steps(cardRun(model), presses)}</div>
    </>
  );
}
