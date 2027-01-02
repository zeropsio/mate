/**
 * A change's card under its Mate's answer (`changeCard`), three groups, the same at every width. What
 * it is and where it stands: `#N` and its title, one press that opens its detail, minimise and ···,
 * and its path (`WorkTrack`), each stop's phase in a tooltip. What can be done with it stands on one
 * line (`ChangeSeat`): one press that says on itself what happens, the quiet ask, and Open, which opens
 * where it runs (`changeCardLinks`, `ChangeOpens`); then the card's one line (`CardWords`), which a
 * narrow card says beside its stop. Everything starts on one of two edges: the number, the stop's
 * mark and the press on the card's, the title and the stop's name on the title's (`LEAD`). Its
 * height never moves from its first Draft until it is live: the seat always holds a press and Open
 * stands at the presses' end: its own copy until main runs it, then main's address, its tooltip
 * saying how long the address lasts. What a press does is its tooltip; hovering, focusing or, on a
 * phone, long-pressing Accept or Merge fills the path's line to where the press takes it: a hover only
 * paints. No picture: one rarely stands for the work. Minimised, it is one row. What a press does is
 * the caller's.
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
  changeCard,
  LINE_HOLDS,
  type CardFacts,
  type CardPress,
  type CardStatus,
  type ChangeCardModel,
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
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  EllipsisIcon,
  QuoteIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
import {
  createContext,
  use,
  type CSSProperties,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { Dot } from "~/components/ui/dot";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { Spinner } from "~/components/ui/spinner";
import { StopGlyph, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "~/components/ui/tooltip";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import {
  CHANGE_SITES_WORDS,
  type ChangeCardLinks,
} from "@t3tools/client-runtime/zerops/changeSites";
import { OpenApp } from "../addresses/OpenApp";
import { ON_CANVAS_WORD, useOnCanvas } from "../designs/review/ChangeOnCanvas";
import type { CrewCardAct, CrewCardActions, CrewOnCard } from "../../ask/crewOnCard.logic";
import { PiecesMeter } from "../../ask/EndedRunRow";
import { CrewBody } from "../../ask/CrewBody";
import {
  CrewPresses,
  CrewProposed,
  CrewTurn,
  useReplyDraft,
  CrewSays,
  crewSaysFirst,
  CrewWords,
  crewHasWords,
} from "../../ask/CrewWorker";
import { AskPeople, type AskPeopleWords } from "../AskPeople";
import { MateFace, PersonAvatar } from "../primitives";
import {
  useWorkSheetDock,
  WorkSheetDocked,
  WorkSheetDockProvider,
  WorkSheetNow,
} from "../review/workSheetDock";
import { CardWords, ChangeSeat, type PressSaid, RunSeat, seatLeaves, StopName } from "./ChangeSeat";
import { type DrawnPress, HeldNote, heldWhy, type PressStanding, PressTip } from "./PathPresses";
import { QuotedRequest, type QuotedRequestPictures } from "./QuotedRequest";
import { StopAtWork, type StopWorker } from "./StopAtWork";
import { namesGo, PathDots, type TrackSize, WorkTrack } from "./WorkTrack";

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
  /** The reader's next message is aimed at it: the card says what sending it does. */
  readonly aimed?: "asks" | "takes-back" | undefined;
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

/** A crew drawn with no host for its presses: every press is drawn and does nothing. */
const NO_CREW_ACTIONS: CrewCardActions = {
  onPress: () => {},
  onReply: () => {},
  onMenu: () => {},
  onPiece: () => {},
  faces: [],
};

/** The reader's presses at its seat; none while it holds its stop's own, dimmed or just pressed. */
function drawnPresses(model: ChangeCardModel): ReadonlyArray<DrawnPress> {
  const { press } = model;
  if (press === undefined || !("offers" in press) || press.offers === undefined) return NO_PRESSES;
  return press.offers.map((offer, index) => ({
    ...offer,
    look:
      offer.act === "drop"
        ? "quiet"
        : index > 0 || offer.act === "open-release" || offer.act === "force-merge"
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

/** What stands beside its first press: trying a failure once more, else the ask to change it. */
const besidePress = (
  { repair, stop }: ChangeCardModel,
  mate: string,
  number: number | undefined,
): DrawnPress | undefined =>
  repair === undefined
    ? askPress(mate, stop, number)
    : repair.again && { ...repair.again, look: "quiet" };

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
            // The line beside it names them whole.
            label: mergeAskLabel({
              ...ask,
              choices: ask.choices.map((one) => ({
                ...one,
                name: one.name.split(" ", 1)[0] ?? "",
              })),
            }),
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
    : mergeAskPresses(model.mergeAsking, false)
        .filter(({ act }) => act === "ask-merge")
        .map((press) => ({ ...press, look: "primary" as const }))[0];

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
  const [openedAsk, setOpenedAsk] = useState<ProcessMergeAsk | null>(null);
  const order = useMemo(() => openedAsk?.choices.map(({ id }) => id) ?? null, [openedAsk]);
  const [opens, setOpens] = useState(opened);
  const open = () => setOpenedAsk(ask ?? null);
  if (opens && ask !== undefined) {
    setOpens(false);
    if (ask.choices.length > 1) open();
  }
  // Merged, gone or asked of everyone while it stood open: nobody is left to pick.
  if (order !== null && (ask?.choices.length ?? 0) === 0) setOpenedAsk(null);
  const close = useCallback(() => setOpenedAsk(null), []);
  return {
    order,
    press: (press) =>
      press.act !== "ask-merge"
        ? onPress(press)
        : press.people === undefined
          ? open()
          : onPress({ ...press, askOffer: (openedAsk ?? ask)?.offer }),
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
  ...(model.reply === "free" ? [askPress(mate, model.stop, number)] : []),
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
  const releaseGate = facts?.releaseGate;
  const links = facts?.links;
  const mainBuilds = links?.kind === "copy" && links.main === "building";
  return useMemo(
    () =>
      app === undefined
        ? undefined
        : phaseTips(
            process,
            at ?? -1,
            { number, app, appProduction, mainBuilds, releaseGate },
            at === null || model.press === undefined || !("offers" in model.press)
              ? []
              : (model.press.offers ?? []),
          ),
    [app, appProduction, at, mainBuilds, model.press, number, process, releaseGate],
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
  readonly size?: TrackSize;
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
        {align === "start" ? (
          <span className="flex h-6 w-(--card-lead) shrink-0 items-center *:flex-1">{seat}</span>
        ) : (
          seat
        )}
        {children}
      </span>
    </Button>
  );
}

/**
 * The folded row's status in the line's own ink: what is wrong first, after its one cross, then who
 * is on it or whom it waits for, led by their face. Never a red sentence. On a narrow card what is
 * wrong, or that it then merges by itself, stands whole; without either only marks stay.
 */
function StatusWords({
  wrong,
  who,
  says,
  then,
}: Pick<CardStatus, "wrong" | "who" | "says" | "then">) {
  const marksOnly = wrong === undefined && then === undefined;
  return (
    <>
      {wrong === undefined ? null : (
        <span className="inline-flex min-w-0 items-start gap-1.5">
          <span className="flex h-lh shrink-0 items-center">
            <XIcon aria-hidden="true" className="size-3.5 text-status-failed" />
          </span>
          <TooltipWhole
            render={
              <span className="min-w-0 truncate @max-md:text-pretty @max-md:wrap-anywhere @max-md:whitespace-normal" />
            }
          >
            {wrong}
          </TooltipWhole>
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
          <TooltipWhole
            render={<span className={cn("min-w-0 truncate", marksOnly && "@max-md:hidden")} />}
          >
            {says}
          </TooltipWhole>
        </span>
      )}
    </>
  );
}

const EASE_OUT_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";

const FACE_STATE = { rest: "idle", asleep: "sleep" } as const;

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
    says:
      says.length === 0
        ? undefined
        : `${says.join(" ")}${status.then === undefined ? "" : `, ${status.then}`}`,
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

const mayWait = ({ moves, press }: ChangeCardModel): boolean =>
  !moves && !(press && "running" in press);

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
              // On a narrow card these words take the line under the title, so both can be read.
              (status.wrong !== undefined || status.then !== undefined) &&
                "@max-md:order-last @max-md:max-w-full @max-md:basis-full @max-md:flex-wrap",
            )}
            render={<div />}
            variant="meta"
          >
            <StatusWords {...status} />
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
      {/* As tall without its chevron as with it: its Draft's number takes the chevron away. */}
      <div className="flex min-h-12 min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4 pointer-coarse:min-h-14">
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
        {/* On a phone the title has its room: how it ended stands there, its count in the card. */}
        {crew.end?.kind !== "meter" ? null : (
          <span className="flex shrink-0 @max-md:hidden">
            <PiecesMeter meter={crew.end.meter} />
          </span>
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
      {said.onAskAgain === undefined ? null : (
        <Button onClick={said.onAskAgain} size="xs" variant="secondary">
          Try again
        </Button>
      )}
    </Text>
  );
}

/** Why the reader's last press was refused, where they made it; `null` while none was. */
export const pressRefused = (why: string | null): ReactNode =>
  why === null ? null : <PressAnswer said={{ line: why, failed: true }} />;

/** Where a change runs, its links once they are read and hold a part (`changeCardLinks`). */
type DrawnLinks = Exclude<ChangeCardLinks, { readonly kind: "none" }>;

const drawnLinks = ({ links }: ChangeCardModel): DrawnLinks | undefined =>
  links === undefined || links.parts.length === 0 ? undefined : links;

/**
 * Merged, its copies answer no more and main does not run it yet: where it last ran, its parts in
 * their places with nothing to open, until main runs them.
 */
const builtOnMain = (
  { links }: ChangeCardModel,
  last: DrawnLinks | undefined,
): DrawnLinks | undefined =>
  last === undefined || links === undefined || links.main !== "building" || links.parts.length > 0
    ? undefined
    : {
        ...links,
        parts: last.parts.map(({ key, name, changed }) => ({
          key,
          name,
          changed,
          mark: "busy" as const,
          words: CHANGE_SITES_WORDS.building,
        })),
      };

/**
 * Where its card and its sheet say it runs: `links`, what stands now, its last parts in their places
 * while main builds them; `last`, what stood last, for a row that leaves.
 */
function useWhereItRuns(model: ChangeCardModel): {
  readonly links: DrawnLinks | undefined;
  readonly last: DrawnLinks | undefined;
} {
  const drawn = drawnLinks(model);
  const [ran, setRan] = useState(drawn);
  if (drawn !== undefined && drawn !== ran) setRan(drawn);
  const builds = useMemo(() => builtOnMain(model, ran), [model, ran]);
  const links = drawn ?? builds;
  // A failure that waits for its reader stands no dead Open: its words say which part did not build.
  const dead =
    model.repair !== undefined &&
    links?.parts.every(({ address, start }) => address === undefined && start === undefined);
  return { links: dead ? undefined : links, last: links ?? ran };
}

/** Whether its card or its sheet says what is wrong in words. */
const saysWrong = ({ status }: ChangeCardModel): boolean =>
  status?.wrong !== undefined || status?.reason !== undefined || status?.fails === true;

/** Opens where a change runs, among the presses of its card and its sheet alike (`OpenApp`). */
function ChangeOpens({
  links,
  said,
}: {
  readonly links: DrawnLinks;
  /** The card says what is wrong in words of its own. */
  readonly said: boolean;
}) {
  return (
    <OpenApp
      lasts={
        links.place === "main"
          ? undefined
          : CHANGE_CARD_WORDS.lasts[links.main === undefined ? "open" : "merged"]
      }
      parts={links.parts}
      place={links.place}
      said={said}
      size="card"
    />
  );
}

/**
 * The card's lead column, which its number and its stop's mark stand in: one width for every number
 * a project counts to in its first thousand, so a title never moves as its Draft opens.
 */
const LEAD = { short: "2.5rem", long: "3rem" } as const;

const leadOf = (number: number | undefined): CSSProperties => {
  const width = number !== undefined && number > 999 ? LEAD.long : LEAD.short;
  return {
    "--card-lead": width,
    "--card-words": `calc(${width} + 0.5rem)`,
    "--path-lead": `calc((${width} - 1rem) / 2)`,
  } as CSSProperties;
};

/**
 * A row of the open card that comes and goes with a step: its presses. It takes and
 * gives its room at once, since one thing moves the card's height (`ChangeCardBox`): the rows after
 * it glide from where they stood as the card's foot does, and it fades in where it stands.
 */
function CardRow({ open, children }: { readonly open: boolean; readonly children: ReactNode }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const stood = useRef(open);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (row === null || stood.current === open) return;
    stood.current = open;
    const held = row.firstElementChild;
    if (held === null || prefersReducedMotion()) return;
    const timing = { duration: CHANGE_CARD_STEP_MS, easing: EASE_OUT_STRONG };
    const from = held.getBoundingClientRect().height * (open ? -1 : 1);
    for (let next = row.nextElementSibling; next !== null; next = next.nextElementSibling)
      next.animate([{ transform: `translateY(${String(from)}px)` }, { transform: "none" }], timing);
    if (open) held.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  }, [open]);
  return (
    <div className={cn("min-w-0", !open && "h-0 overflow-hidden")} inert={!open} ref={rowRef}>
      <div className="min-w-0">{children}</div>
    </div>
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
  aimed,
  nowMs,
  waits = false,
  crew,
  crewActions = NO_CREW_ACTIONS,
  piecesOpen = false,
}: DrawnProps & {
  /** Its Mate's name, who is asked to change it. */
  readonly mate: string;
}) {
  // The press hovered or focused: the path's line fills up to where it takes the card.
  const [hovered, setHovered] = useState<CardPress | undefined>(undefined);
  const draftState = useReplyDraft();
  const shown = pressing ? undefined : hovered;
  // While its crew leads, the crew's words, progress and presses stand where the change's would.
  const leads = crew?.leads === true;
  const presses = seatPresses(model, builder ?? mate, number, list.order !== null);
  // Those that move it: the ask to change it stands in its own place.
  const movePresses = presses.filter(
    ({ act }) => act !== "ask-to-change" && act !== "take-back-ask",
  );
  // What waits on the reader stands as their own part under the crew's line, before its pieces:
  // their move, their answer and its presses, and what their last press said.
  const turn = leads && crew.waits;
  // Held, its why stands beside its presses in place of what it waits for, said once.
  const held = leads ? undefined : heldWhy(presses, standingOf);
  const pressSaid = said?.line === held ? undefined : said;
  // The crew has the task: its body stands on the card (`CrewBody`).
  const lined =
    crew !== undefined && crew.lineUp === null && (crew.seats.length > 0 || crew.end !== null);
  // Who has it, named after the title: a piece's builder, or the crew.
  const doneBy = builder ?? (lined && crew.name !== "" ? crew.name : undefined);
  // What happens now is read before the pieces, as in the crew's own window.
  const saysFirst = leads && lined && crewSaysFirst(crew);
  const yours = !turn ? null : (
    <CrewTurn draftState={draftState} actions={crewActions} crew={crew} listed={lined} tucks>
      {said === undefined ? null : <PressAnswer said={said} />}
    </CrewTurn>
  );
  // Where it last ran stands while its room leaves.
  const { links, last: place } = useWhereItRuns(model);
  const seated = !leads && (model.press !== undefined || presses.length > 0);
  // Too long for the card's one line, or with a press of its own, an answer stands whole under its presses.
  const longAnswer =
    !leads &&
    pressSaid !== undefined &&
    (pressSaid.line.length > LINE_HOLDS || pressSaid.onAskAgain !== undefined);
  const takeBack = presses.find(({ act }) => act === "take-back-ask");
  const { mergeNow } = model;
  // Before the crew has the task, what its press started stands where the press stood; after, its row.
  const crewSeat = leads && (crew.rests !== null || (!lined && crew.progress !== null));
  const crewNext =
    leads &&
    (crewSeat ||
      (!saysFirst && crewHasWords(crew)) ||
      (!turn &&
        (pressSaid !== undefined ||
          (!saysFirst && (crew.reply !== null || crew.presses.length > 0)))));
  const words = (beside: boolean) => (
    <CardWords
      aimed={aimed}
      beside={beside}
      held={held}
      model={model}
      onRelated={onRelated}
      said={longAnswer ? undefined : pressSaid}
      seated={seatLeaves(model, movePresses)}
    />
  );
  return (
    <div className="flex min-w-0 flex-col p-4" style={leadOf(number)}>
      <div className="flex min-w-0 items-start gap-2">
        <Text className="flex min-w-0 flex-1" render={<h3 />} variant="headline">
          <HeadPress
            align="start"
            arrival={arrival}
            knownBy={knownBy}
            number={number}
            onOpen={onOpen}
          >
            {/* Their own words stand whole right above: here one line names the work. */}
            <span
              className={cn("min-w-0", knownBy === "request" ? "line-clamp-1" : "line-clamp-2")}
            >
              <HeadTitle
                arrival={arrival}
                knownBy={knownBy}
                pictures={pictures}
                size="card"
                title={title}
              />
              {doneBy === undefined ? null : (
                <>
                  {" "}
                  <span
                    className={cn(
                      "font-normal whitespace-nowrap text-muted-foreground",
                      // A narrow head is the title's: the crew's people stand right under it.
                      builder === undefined && "@max-md:hidden",
                    )}
                  >{`· ${doneBy}`}</span>
                </>
              )}
            </span>
          </HeadPress>
        </Text>
        <HeadEnd
          onCopyLink={number === undefined ? undefined : onCopyLink}
          onDrop={number === undefined ? undefined : onDrop}
          onMinimise={() => onMinimised(true)}
          onStop={model.mayStop ? () => onPress({ act: "stop-check" }) : undefined}
          runs={links !== undefined}
          tucked={(turn || crewSeat ? crew.presses : [])
            .filter((press) => press.second && !press.disabled)
            .map((press) => ({
              label: press.label,
              onPress: () => crewActions.onMenu(press.act),
            }))}
          ways={[
            ...(crew?.menu ?? []).map((item) => ({
              label: item.label,
              onPress: () => crewActions.onMenu(item.action),
            })),
            ...(takeBack === undefined
              ? []
              : [{ label: takeBack.label, onPress: () => list.press(takeBack) }]),
            ...(model.menu ?? []).map((item) => ({
              label: item.label,
              onPress: () => list.press(item),
            })),
            ...(mergeNow === undefined
              ? []
              : [{ label: mergeNow.label, onPress: () => list.press(mergeNow) }]),
          ]}
        />
      </div>
      {/* Where it stands hugs the title, its mark under the number and its names under the title's
          edge; a narrow card says there what a wide one says beside its presses. */}
      <div className="mt-2 flex min-w-0 items-center gap-3 ps-(--path-lead)">
        <WorkTrack
          at={pathAt}
          failed={crew?.failed === true}
          last={model.last}
          names={leads ? "card" : "beside"}
          releases={model.toward === 3}
          tips={tips}
          // A move under way fills the line to where it goes; else the press hovered.
          toward={leads ? shown?.toward : (model.toward ?? shown?.toward)}
          waits={leads ? crew.waits : waits && mayWait(model)}
          waitsAfterRun={model.stop === 1}
          worker={workerOf(model, leads ? crew : undefined, pressing)}
        />
        {/* Its words start on the title's edge, as the stops' names do on a wide card. */}
        <span
          className={cn(
            "ms-[calc(var(--path-lead)-0.25rem)] flex min-w-0",
            leads ? namesGo("card") : namesGo("beside"),
          )}
        >
          {!leads ? words(false) : pathAt === null ? null : <StopName stop={pathAt} />}
        </span>
        <PathDots at={pathAt} last={model.last} names={leads ? "card" : "beside"} />
      </div>
      {leads || model.status?.reason === undefined ? null : (
        <Text
          className="mt-1.5 flex min-w-0 items-start gap-1.5 ps-(--card-words)"
          render={<p />}
          variant="remark"
        >
          <span className="flex h-lh w-4 shrink-0 items-center justify-center">
            <XIcon aria-hidden="true" className="size-3.5 text-status-failed" />
          </span>
          <span className="min-w-0 text-pretty wrap-anywhere">{model.status.reason}</span>
        </Text>
      )}
      {leads || model.status?.aside === undefined ? null : (
        <Text className="mt-1.5 ps-(--card-words)" render={<p />} variant="remark">
          {model.status.aside}
        </Text>
      )}
      {/* Who does it, where solo work shows its Mate: the crew as every place draws it. */}
      {!lined ? null : (
        <div className="mt-2.5 min-w-0">
          <CrewBody actions={crewActions} crew={crew} open={piecesOpen}>
            {saysFirst ? <CrewSays actions={crewActions} crew={crew} listed /> : yours}
          </CrewBody>
        </div>
      )}
      {/* Who would do it, while it is proposed: the crew as a crew is drawn everywhere. */}
      {crew === undefined || crew.lineUp === null ? null : (
        <div className="mt-5 min-w-0">
          <CrewProposed crew={crew} />
        </div>
      )}
      {/* With no line of the crew's to stand under, the reader's part follows who would do it. */}
      {turn && !lined ? <div className="mt-5 min-w-0">{yours}</div> : null}
      {!crewNext ? null : (
        <div
          className={cn(
            "grid min-w-0 content-start gap-2.5",
            // Under the reader's own step its note hugs it, as it does under what the step started.
            turn && !lined ? "pt-2.5" : "pt-5",
          )}
        >
          {/* Under its line-up the seat stands where the press stood, its words under both. */}
          {!crewSeat ? null : (
            <RunSeat nowMs={nowMs} rests={crew.rests} run={crew.progress}>
              {turn ? null : <CrewPresses actions={crewActions} crew={crew} tucks />}
            </RunSeat>
          )}
          {saysFirst ? null : <CrewWords crew={crew} />}
          {turn || saysFirst || crewSeat ? null : <CrewPresses actions={crewActions} crew={crew} />}
          {turn || pressSaid === undefined ? null : <PressAnswer said={pressSaid} />}
        </div>
      )}
      {/* What can be done with it: the next press, its ask, Open, and what else there is to know. */}
      <CardRow open={seated || links !== undefined}>
        <div className="min-w-0 pt-4">
          <ChangeSeat
            ask={besidePress(model, builder ?? mate, number)}
            mate={builder ?? mate}
            model={model}
            nowMs={nowMs}
            onHover={setHovered}
            onPress={list.press}
            open={seated}
            opened={links !== undefined}
            opens={
              place === undefined ? undefined : (
                <ChangeOpens links={place} said={saysWrong(model)} />
              )
            }
            presses={movePresses}
            pressing={pressing}
            standingOf={standingOf}
          >
            {words(true)}
          </ChangeSeat>
        </div>
      </CardRow>
      {leads ? null : (
        <div className="min-w-0 pt-2.5 empty:hidden">
          <MergeAskPeople
            ask={model.mergeAsking}
            list={list}
            pressing={pressing}
            standingOf={standingOf}
          />
          {longAnswer ? <PressAnswer said={pressSaid} /> : null}
        </div>
      )}
    </div>
  );
}

/**
 * What ends the open card's head: its fold and its ···, which stands its pages on the canvas where
 * it has any. A narrow card has room for one, so there the ··· folds it too. Its presses keep to the title's first line: they never make the head taller.
 */
function HeadEnd({
  onMinimise,
  runs,
  tucked,
  ways,
  ...menu
}: {
  readonly onMinimise: () => void;
  /** It runs somewhere, so it may have pages to look at. */
  readonly runs: boolean;
  /** Ways a narrow card has no room to press beside its first (`CrewCardPress.second`). */
  readonly tucked: ReadonlyArray<CardWay>;
  readonly ways: ReadonlyArray<CardWay>;
  readonly onStop: (() => void) | undefined;
  readonly onCopyLink: (() => void) | undefined;
  readonly onDrop: (() => void) | undefined;
}) {
  const foldRef = useRef<HTMLSpanElement>(null);
  const onCanvas = useOnCanvas();
  const [narrow, setNarrow] = useState(false);
  const finger = useMediaQuery({ pointer: "coarse" });
  const canvas =
    runs && onCanvas !== undefined ? [{ label: ON_CANVAS_WORD, onPress: onCanvas }] : [];
  const bare =
    ways.length === 0 &&
    canvas.length === 0 &&
    menu.onStop === undefined &&
    menu.onCopyLink === undefined &&
    menu.onDrop === undefined;
  return (
    <div className="-me-1.5 flex h-6 shrink-0 items-center">
      <span className="hidden @2xl:flex" ref={foldRef}>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={CHANGE_CARD_WORDS.minimise}
                onClick={onMinimise}
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <ChevronsDownUpIcon />
          </TooltipTrigger>
          <TooltipPopup>{CHANGE_CARD_WORDS.minimise}</TooltipPopup>
        </Tooltip>
      </span>
      {/* With nothing in it on a wide card its seat stays, so the fold keeps its place. */}
      <span className={cn("flex", bare && "@2xl:invisible")}>
        <CardMenu
          {...menu}
          onOpenChange={(open) => {
            if (open) setNarrow(foldRef.current?.offsetWidth === 0);
          }}
          ways={[
            ...(narrow && finger ? tucked : []),
            ...ways,
            ...canvas,
            ...(narrow || bare ? [{ label: CHANGE_CARD_WORDS.minimise, onPress: onMinimise }] : []),
          ]}
        />
      </span>
    </div>
  );
}

/** One more way in the card's ···: its crew's (Stop, Not now), or what a narrow card has no room for. */
interface CardWay {
  readonly label: string;
  readonly onPress: () => void;
}
const NO_WAYS: ReadonlyArray<CardWay> = [];

/** The card's ···: what is rarely pressed. */
function CardMenu({
  onStop,
  onCopyLink,
  onDrop,
  onOpenChange,
  ways = NO_WAYS,
}: {
  readonly onStop?: (() => void) | undefined;
  readonly onCopyLink?: (() => void) | undefined;
  readonly onDrop?: (() => void) | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
  /** Before the change's own link and Drop. */
  readonly ways?: ReadonlyArray<CardWay>;
}) {
  if (onStop === undefined && onCopyLink === undefined && onDrop === undefined && ways.length === 0)
    return null;
  return (
    <Menu modal={false} onOpenChange={onOpenChange}>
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

/** The work's path at its sheet's scale: every stop named, or where the sheet is a phone's, the one it is at. */
function SheetTrack(props: Omit<ComponentProps<typeof WorkTrack>, "size" | "names">) {
  return (
    <div className="@container min-w-0">
      <div className="flex min-w-0 items-center gap-3">
        <WorkTrack size="sheet" {...props} />
        <span className={cn("flex min-w-0 flex-1", namesGo("sheet"))}>
          {props.at === null ? null : <StopName stop={props.at} />}
        </span>
      </div>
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
  return <SheetTrack tips={tips} {...props} />;
}

/**
 * The card in its expanded mode, as its sheet draws it under the head: its path at the sheet's
 * scale, `note` under it, then its line grown into `steps`. Its presses are the card's own seat, in
 * one place whatever step it stands at: at the sheet's foot, and on a change's own page, which has
 * none, under the path. Where it runs is opened at their end; with no press of the change's (its
 * crew leads, or it has none) it is opened under the path.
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
  leads = false,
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
  /** Its crew leads, as it does while its run is on: the crew's own presses stand in the sheet, never the change's. */
  readonly leads?: boolean | undefined;
  readonly onPress: (press: CardPress) => void;
  readonly steps: ReactNode;
}) {
  const model = useChangeCard(process, reader, facts);
  const tips = usePhaseTips(process, model, model.stop, facts, number);
  const { links } = useWhereItRuns(model);
  // The press hovered or focused: the arrow and the band say where it takes the card.
  const [hovered, setHovered] = useState<CardPress | undefined>(undefined);
  const list = useMergeAskList(model.mergeAsking, onPress, asksMerge);
  const listed = list.order !== null;
  const mate = (process.part?.builder ?? process.mate).name;
  const offered = seatPresses(model, mate, number, listed);
  // A change's own page has no foot: its row under the path is the one its seat and its steps use.
  const foot = useWorkSheetDock();
  const [row, setRow] = useState<HTMLElement | null>(null);
  const dock = foot ?? row;
  const crewLeads = leads || process.crew?.run !== undefined;
  // A setup change that is not the reader's to merge has no press but the ask.
  const footed =
    !crewLeads &&
    (model.press !== undefined || mergeAskPresses(model.mergeAsking, false).length > 0);
  return (
    <>
      <div className="min-w-0">
        <SheetTrack
          at={model.stop}
          failed={false}
          last={model.last}
          releases={model.toward === 3}
          tips={tips}
          toward={model.toward ?? (pressing ? undefined : hovered?.toward)}
          // The sheet says that the step is the reader's once: the press at its foot
          // (`WorkSheetDock`), never again on its path or at the path's end.
          waits={false}
          worker={workerOf(model, undefined, pressing)}
        />
        {/* Gone live, it runs at no address of its own: its row closes in one ease, its gap with it. */}
        <AnimatedHeight>
          <div className="pt-4 empty:hidden">
            {links === undefined || footed ? null : (
              <span className="flex">
                <ChangeOpens links={links} said={saysWrong(model)} />
              </span>
            )}
            {foot !== null ? null : (
              <div className="@container grid gap-2.5 empty:hidden" ref={setRow} />
            )}
          </div>
        </AnimatedHeight>
      </div>
      {note}
      {/* Before its steps, which add to the foot what their step says of its press. */}
      {!footed || dock === null ? null : (
        <WorkSheetDocked dock={dock}>
          <SheetSeat
            links={links}
            list={list}
            mate={mate}
            model={model}
            number={number}
            onHover={setHovered}
            presses={offered}
            pressing={pressing}
            standingOf={standingOf}
          />
        </WorkSheetDocked>
      )}
      {/* A check that runs says how far it is on the press it holds: its step is a row like any
          other, so nothing under the steps moves as it starts and ends. */}
      <WorkSheetDockProvider value={dock}>
        <WorkSheetNow>{steps}</WorkSheetNow>
      </WorkSheetDockProvider>
    </>
  );
}

/**
 * The card's one seat (`ChangeSeat`) at its sheet's foot or under its page's path, from the first request until the work is
 * live: what was just pressed runs on it and the next step's press takes its place, so the foot
 * never goes and comes back; it goes once, for a reader whose release it is not. Under it, why its
 * presses are held, and whom to ask for the merge.
 */
function SheetSeat({
  links,
  model,
  mate,
  number,
  presses,
  list,
  pressing,
  standingOf,
  onHover,
}: {
  /** Where it runs, opened at the presses' end. */
  readonly links: DrawnLinks | undefined;
  readonly model: ChangeCardModel;
  readonly mate: string;
  readonly number: number | undefined;
  readonly presses: ReadonlyArray<DrawnPress>;
  readonly list: MergeAskList;
  readonly pressing: boolean;
  readonly standingOf: ((act: ProcessAct) => PressStanding) | undefined;
  readonly onHover: (press: CardPress | undefined) => void;
}) {
  const why = heldWhy(presses, standingOf);
  const takeBack = presses.find(({ act }) => act === "take-back-ask");
  const seated = presses.filter(({ act }) => act !== "ask-to-change" && act !== "take-back-ask");
  return (
    <div className="grid min-w-0 flex-1 gap-2">
      <ChangeSeat
        ask={besidePress(model, mate, number)}
        docked
        mate={mate}
        model={model}
        nowMs={undefined}
        onHover={onHover}
        onPress={list.press}
        // Only an ask to take back: no seat stands empty over it.
        open={model.press !== undefined || seated.length > 0}
        opened={links !== undefined}
        opens={
          links === undefined ? undefined : <ChangeOpens links={links} said={saysWrong(model)} />
        }
        presses={seated}
        pressing={pressing}
        standingOf={standingOf}
      />
      {why === undefined ? null : <HeldNote why={why} />}
      {takeBack === undefined ? null : (
        <span className="flex">
          <Button
            disabled={pressing}
            onClick={() => list.press(takeBack)}
            size="sm"
            variant="secondary"
          >
            {takeBack.label}
          </Button>
        </span>
      )}
      <MergeAskPeople
        ask={model.mergeAsking}
        list={list}
        pressing={pressing}
        standingOf={standingOf}
      />
    </div>
  );
}
