/**
 * A change's card under its Mate's answer (`changeCard`): `#N` that opens its detail
 * (the one place the card names its number), its title, minimise and ···; its path, In progress · In review · Merged · Live, each stop's phase in a
 * tooltip; the line under the path, what went wrong first after one cross, its Mate's face leading what it does
 * while it works; the Draft it includes or waits on, which opens it; its presses, each saying in a
 * tooltip what it does while hovering (or, on a phone, long-pressing) Accept or Merge draws an arrow
 * from where the card stands to where the press takes it, the stops it moves through in one tinted
 * band; its check running in the card at the line's size; and under its path, where it runs: its
 * tiles, its front door first, then the parts it changed, what it runs beside behind +N, or the
 * parts its preview builds or did not build (`changeCardLinks`, `ChangeTiles`). No picture: one rarely
 * stands for the work. A hover only
 * paints: nothing on the card moves or changes size.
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
import {
  CHANGE_CARD_WORDS,
  changeCard,
  type ChangeCardFacts,
  type ChangeCardModel,
  type ChangeCardPress,
  type ChangeCardRelation,
  type ChangeCardWords,
  type PathStop,
  type PhaseTip,
  phaseTips,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import type {
  ProcessAct,
  ProcessMate,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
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
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Dot } from "~/components/ui/dot";
import { Group } from "~/components/ui/group";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Progress } from "~/components/ui/progress";
import { Spinner } from "~/components/ui/spinner";
import { PASSED_STOP, StopGlyph, type StopGlyphTone, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type { ChangeCardLinks } from "@t3tools/client-runtime/zerops/changeSites";
import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";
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
  CrewWords,
  crewHasWords,
} from "../../ask/CrewWorker";
import { MateFace, PersonAvatar } from "../primitives";
import { QuotedRequest, type QuotedRequestPictures } from "./QuotedRequest";

/** How long a finger rests on a press before it shows where the press takes the card. */
const LONG_PRESS_MS = 450;

export interface ChangeCardProps {
  /** The moment it stands at (`changeWorkProcess`), for whom, with what its application offers. */
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts: ChangeCardFacts;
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
  readonly onPress: (act: ProcessAct) => void;
  readonly onCopyLink?: (() => void) | undefined;
  /** Drop's confirmation, where HQ offers the reader Drop. */
  readonly onDrop?: (() => void) | undefined;
  /** Opens a Draft it includes or waits on, by its number. */
  readonly onRelated?: ((number: number) => void) | undefined;
  /** A press under way: its stop breathes and the presses wait. */
  readonly pressing?: boolean | undefined;
  /**
   * How a press of an act stands (`changePressState`): `held`, it cannot be sent and is drawn
   * held, yet still takes the press, its why beside it on the open card ("Reconnecting…");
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
  presses: ReadonlyArray<ChangeCardPress>,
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

const glyphTone = (tone: ChangeCardModel["tone"]): StopGlyphTone =>
  tone === "failed" ? "failed" : "own";

/** The card's answer at its moment (`changeCard`): the card and its sheet each read this one. */
function useChangeCard(
  process: WorkProcess,
  reader: ProcessReader,
  facts: ChangeCardFacts,
): ChangeCardModel {
  return useMemo(() => changeCard(process, reader, facts), [facts, process, reader]);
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
  readonly facts: ChangeCardFacts;
  readonly minimised: boolean;
  readonly picked?: boolean | undefined;
  /** Its crew's task is over (`CrewOnCard.ended`): folded, it is the ended row. */
  readonly crewEnded?: boolean | undefined;
  readonly acting: ReactNode;
  readonly settled: ReactNode;
}) {
  const model = useChangeCard(process, reader, facts);
  const chosen = minimised && (picked || model.rowPress === undefined) ? settled : acting;
  // Over with its crew, folded, it is the ended row, a box of its own.
  if (minimised && crewEnded) return chosen;
  // The box stands here, above the choice: a fold that turns one drawing into the other still
  // moves its height, never cut by a box drawn anew.
  return (
    <ChangeCardBox at={model.at} minimised={minimised} picked={picked}>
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
  return (
    <Card
      className="@container"
      data-change-card={minimised ? "minimised" : at}
      picked={picked}
      variant="default"
    >
      <AnimatedHeight>{children}</AnimatedHeight>
    </Card>
  );
}

export function ChangeCard({ process, reader, facts, ...props }: ChangeCardProps) {
  const card = useChangeCard(process, reader, facts);
  // Nobody has it, proposed or over with its crew: no stop is lit, and its tips say so.
  const unheld = props.crew !== undefined && (props.crew.offered || props.crew.over !== null);
  const model = useMemo(
    () => (unheld ? { ...card, tips: phaseTips(process, -1, facts, []) } : card),
    [card, facts, process, unheld],
  );
  const pathAt = unheld ? null : model.at;
  const boxed = use(BoxedContext);
  // Its Draft opened while it was drawn: its number and title arrive once, where they stand.
  const [drawn, setDrawn] = useState(props.number);
  const [arriving, setArriving] = useState(false);
  if (drawn !== props.number) {
    setDrawn(props.number);
    setArriving(drawn === undefined);
  }
  const arrival = useMemo(() => ({ arriving, onArrived: () => setArriving(false) }), [arriving]);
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
  const form = props.minimised ? (
    <MinimisedCard {...props} arrival={arrival} mate={process.mate} model={model} pathAt={pathAt} />
  ) : (
    <OpenCard {...props} arrival={arrival} mate={process.mate} model={model} pathAt={pathAt} />
  );
  if (boxed) return form;
  return (
    <ChangeCardBox at={model.at} minimised={props.minimised} picked={props.picked === true}>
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
  readonly mate: ProcessMate;
  readonly arrival: HeadArrival;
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
          "flex min-w-0 gap-2 text-start",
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
 * A state's words in the line's own ink: what stands in its way first, after its one cross, then
 * what happened or who is on it, led by its Mate's face while it works. Never a red sentence.
 */
function CardWords({
  words,
  mate,
  terse = false,
}: {
  readonly words: ChangeCardWords;
  readonly mate: ProcessMate;
  /** A folded row's: on a narrow card its marks stay and its words go. */
  readonly terse?: boolean | undefined;
}) {
  const wordsGo = terse ? "@max-md:hidden" : undefined;
  return (
    <>
      {words.flag === undefined ? null : (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <XIcon aria-hidden="true" className="size-3.5 shrink-0 text-status-failed" />
          <span className={cn("min-w-0 truncate", wordsGo)}>{words.flag}</span>
        </span>
      )}
      {words.said === undefined ? null : (
        <span
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5",
            words.flag !== undefined && "ms-1",
          )}
        >
          {words.person === undefined ? null : (
            <PersonAvatar name={words.person.name} picture={words.person.picture} size={16} />
          )}
          {/* The glyph a running build's row wears, turning: nothing else on the row moves. */}
          {words.building === true ? (
            <CircleDashedIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 animate-turn text-primary motion-reduce:animate-none"
            />
          ) : null}
          {words.working === true || words.told === true || words.resting === true ? (
            <MateFace
              shape={(words.face ?? mate).shape}
              size={16}
              state={words.working === true ? "working" : words.resting === true ? "sleep" : "idle"}
              tint={(words.face ?? mate).tint}
            />
          ) : null}
          <span className={cn("min-w-0 truncate", wordsGo)}>{words.said}</span>
          {words.version === undefined ? null : (
            <span className={cn("flex", wordsGo)}>
              <Chip form="version">{words.version.tag}</Chip>
            </span>
          )}
        </span>
      )}
      {/* Its dot an item of its own, a space's width from each side as the dots inside words are. */}
      {words.next === undefined ? null : <span className={cn("-mx-0.5", wordsGo)}>·</span>}
      {words.next === undefined ? null : <span className={wordsGo}>{words.next}</span>}
    </>
  );
}

/** HQ's ask shows while nobody is at it: not while its Mate changes it, nor while Merge runs. */
const mayWait = (model: ChangeCardModel): boolean =>
  !model.mateAtIt && model.seat?.pending !== true;

/**
 * The card folded to one row: its stop's glyph (breathing while someone works on it, the reader's
 * mark where the step is theirs), its number, its title, its words short, and where the step is
 * the reader's its one press, saying in a tooltip what it does: the mark and the press say whose
 * move it is, never a label. Picked, it has no press: the open panel holds them.
 */
function MinimisedCard({
  model,
  mate,
  number,
  title,
  knownBy,
  pictures,
  arrival,
  onMinimised,
  onOpen,
  onPress,
  pressing = false,
  standingOf,
  said,
  waits,
  picked = false,
  crew,
  crewActions = NO_CREW_ACTIONS,
}: DrawnProps) {
  const name = model.tips[model.at]?.name ?? "";
  // While its crew leads, the row says the crew's word and carries the crew's first press.
  const leads = crew?.leads === true;
  const press = picked || leads ? undefined : model.rowPress;
  const crewPress =
    picked || !leads ? undefined : crew.presses.find((candidate) => candidate.look === "primary");
  const standing = press === undefined ? "free" : (standingOf?.(press.act) ?? "free");
  const line = said;
  const tone = crew?.failed === true ? "failed" : glyphTone(model.tone);
  const yours = leads ? crew.waits : waits === true && mayWait(model);
  return (
    <>
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4">
        <span
          className={cn(
            "flex shrink-0",
            ((leads ? crew.pulse : model.pulse) || pressing) &&
              "animate-status-pulse motion-reduce:animate-none",
          )}
        >
          <StopGlyph
            // Over with its crew, it wears the struck glyph its ended row does.
            ended={crew !== undefined && crew.over !== null}
            label={crew?.over ?? name}
            stop={(crew?.offered === true ? 0 : model.at + 1) as StopIndex}
            tone={tone}
            waits={yours}
          />
        </span>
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
              <PiecesMeter
                meter={crew.end.meter}
                words={`${String(crew.end.meter.done)} of ${String(crew.end.meter.total)}`}
              />
            )}
          </span>
        ) : model.word === undefined ? null : (
          // On a narrow row its marks stay and its words go.
          <Text
            className="flex max-w-[45%] min-w-0 shrink-0 items-center gap-1.5 overflow-hidden"
            render={<div />}
            variant="meta"
          >
            <CardWords mate={mate} terse words={model.word} />
          </Text>
        )}
        {crewPress === undefined ? null : (
          <Tooltip disabled={crewPress.does === null}>
            <TooltipTrigger
              render={
                <Button
                  disabled={crewPress.disabled}
                  onClick={(event) => crewActions.onPress(crewPress, event.currentTarget)}
                  size="xs"
                  variant="primary"
                />
              }
            >
              {crewPress.label}
            </TooltipTrigger>
            <TooltipPopup>{crewPress.does}</TooltipPopup>
          </Tooltip>
        )}
        {/* Merge running keeps its seat on the row too. */}
        {press !== undefined || model.seat?.pending !== true ? null : (
          <Button disabled size="xs" variant="primary">
            <Spinner />
            {model.seat.label}
          </Button>
        )}
        {press === undefined ? null : (
          <Tooltip disabled={press.tip === undefined}>
            <TooltipTrigger
              render={
                <Button
                  aria-disabled={typeof standing === "object" || undefined}
                  disabled={pressing || standing === "waits"}
                  onClick={() => onPress(press.act)}
                  size="xs"
                  variant={press.look === "quiet" ? "ghost" : press.look}
                />
              }
            >
              {press.label}
            </TooltipTrigger>
            <TooltipPopup>{press.tip}</TooltipPopup>
          </Tooltip>
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={CHANGE_CARD_WORDS.expand}
                onClick={() => onMinimised(false)}
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <ChevronsUpDownIcon />
          </TooltipTrigger>
          <TooltipPopup>{CHANGE_CARD_WORDS.expand}</TooltipPopup>
        </Tooltip>
      </div>
      {line === undefined ? null : (
        <div className="-mt-1.5 px-3 pb-2.5 sm:px-4">
          <PressLine said={line} />
        </div>
      )}
    </>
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
    <Card data-change-card="ended" variant="default">
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4">
        {/* Its work in a Draft, or a run that finished, is not off the path: this stretch of it is
            passed. Only a run stopped or put off wears the struck glyph. */}
        {crew.draft === null && !crew.finished ? (
          <StopGlyph ended label={word} stop={0} />
        ) : (
          <StopGlyph label={word} stop={PASSED_STOP} tone="muted" />
        )}
        <HeadPress align="center" number={number} onOpen={onOpen}>
          <Text className="min-w-0 flex-1" truncate variant="heading">
            {title}
          </Text>
        </HeadPress>
        {crew.end?.kind !== "meter" ? null : (
          <PiecesMeter
            meter={crew.end.meter}
            words={`${String(crew.end.meter.done)} of ${String(crew.end.meter.total)}`}
          />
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

/** The card's one line about the reader's press, read out as it changes. */
function PressLine({ said }: { readonly said: PressSaid }) {
  return (
    <Text
      className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1"
      render={<div role="status" />}
      variant="note"
    >
      {said.failed ? <Dot tone="danger" /> : null}
      <span>{said.line}</span>
    </Text>
  );
}

/** The Draft it includes or waits for, in the seat's line; each opens that Draft. */
function RelationNote({
  relation,
  onRelated,
  seated,
}: {
  readonly relation: ChangeCardRelation;
  readonly onRelated: ChangeCardProps["onRelated"];
  /** A press stands in the seat: the line keeps a step apart from it. */
  readonly seated: boolean;
}) {
  return (
    <Text
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5",
        seated && "ms-2 @max-md:ms-0 @max-md:basis-full",
      )}
      render={<div />}
      variant="remark"
    >
      <span>
        {relation.kind === "includes" ? CHANGE_CARD_WORDS.includes : CHANGE_CARD_WORDS.builtOn}
      </span>
      {relation.drafts.map(({ number, title }) => (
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

/**
 * Where a change runs, as its card and its sheet both draw it (`changeCardLinks`): its tiles, its
 * front door first, then the parts it changed, what it runs beside folded behind +N.
 */
function ChangeTiles({
  links,
}: {
  readonly links: Exclude<ChangeCardLinks, { readonly kind: "none" }>;
}) {
  return <ChangeSiteTiles parts={links.parts} place={links.place} said={links.kind !== "copy"} />;
}

function OpenCard({
  model,
  pathAt,
  mate,
  number,
  title,
  knownBy,
  pictures,
  arrival,
  onMinimised,
  onOpen,
  onPress,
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
}: DrawnProps) {
  // The press hovered or long-pressed: the arrow and the band say where it takes the card.
  const [hovered, setHovered] = useState<ChangeCardPress | undefined>(undefined);
  // The crew's pieces: a hand's choice stands; until one, open where the plan's Accept is for them.
  const [pieces, setPieces] = useState<boolean | null>(piecesOpen ? true : null);
  const shown = pressing ? undefined : hovered;
  // While its crew leads, the crew's words, progress and presses stand where the change's would.
  const leads = crew?.leads === true;
  const run = leads ? (crew.progress ?? undefined) : model.run;
  // Where it last ran stands while its group folds away.
  const [place, setPlace] = useState(model.links);
  if (model.links !== undefined && model.links !== place) setPlace(model.links);
  const piecesShown = crew !== undefined && (pieces ?? crew.unfolds);
  // What waits on the reader stands as their own part under the crew's line, before its pieces:
  // their move, their answer and its presses, and what their last press said.
  const turn = leads && crew.waits;
  const hasNext =
    (leads &&
      (crewHasWords(crew) || (!turn && (crew.reply !== null || crew.presses.length > 0)))) ||
    (!turn && said !== undefined) ||
    (!leads && model.line !== undefined && run === undefined) ||
    (!leads && model.relation !== undefined) ||
    run !== undefined ||
    (!leads && (model.presses.length > 0 || model.seat !== undefined));
  // Its build as one line, as tall as the presses beside it: the clock runs from its start.
  const progress = (shown: NonNullable<typeof run>) => (
    <Progress
      at={shown.at}
      className="min-w-0"
      identity={shown.label}
      label={shown.label}
      meter={shown.meter}
      nowMs={nowMs}
      paceMs={shown.usualMs ?? null}
      size="inline"
      startedAtMs={shown.startedAt === undefined ? null : Date.parse(shown.startedAt)}
      steps={shown.steps}
      turns={shown.turns === true}
    />
  );
  // A press stands in the seat: what it waits for keeps a step apart from it.
  const seated = !leads && (model.presses.length > 0 || model.seat !== undefined);
  // Held, its why stands beside its presses in place of what it waits for, said once.
  const held = leads ? undefined : heldWhy(model.presses, standingOf);
  const pressSaid = said?.line === held ? undefined : said;
  const menu = crew?.menu ?? [];
  // The crew's one line stands on the card: its pieces open under it.
  const lined =
    crew !== undefined && crew.lineUp === null && (crew.seats.length > 0 || crew.end !== null);
  const yours = !turn ? null : (
    <CrewTurn actions={crewActions} crew={crew}>
      {said === undefined ? null : <PressLine said={said} />}
    </CrewTurn>
  );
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
                  {/* A builder's own piece names its builder; a crew stands on its own line. */}
                  {model.builderName === undefined ? null : (
                    <>
                      {" "}
                      <span className="font-normal whitespace-nowrap text-muted-foreground">{`· ${model.builderName}`}</span>
                    </>
                  )}
                </span>
              </HeadPress>
            </Text>
            {/* Its presses keep to the title's first line: they never make the head taller. */}
            <div className="-my-0.5 flex shrink-0 items-center gap-0.5">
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
            pulse={(leads ? crew.pulse : model.pulse) || pressing}
            tips={model.tips}
            tone={crew?.failed === true ? "failed" : model.tone}
            // A move under way draws where it goes; else the press hovered.
            toward={leads ? shown?.toward : (model.toward ?? shown?.toward)}
            waits={leads ? crew.waits : waits && mayWait(model)}
          />
          {/* Who does it, where solo work shows its Mate: the crew's one line, its pieces under it. */}
          {/* A card with no crew to draw (none stands, the person has yet to pick) holds no room for one. */}
          {!lined ? null : (
            <CrewLineBlock
              actions={crewActions}
              crew={crew}
              onFold={() => setPieces(!piecesShown)}
              open={piecesShown}
              yours={turn ? yours : null}
            />
          )}
        </div>
        {/* Who would do it, while it is proposed: the crew as a crew is drawn everywhere. */}
        {crew === undefined || crew.lineUp === null ? null : <CrewProposed crew={crew} />}
        {/* With no line of the crew's to stand under, the reader's part follows who would do it. */}
        {turn && !lined ? yours : null}
        {/* Where it runs, a group of its own: its tiles, its front door first. */}
        {/* At its merge the group folds away, the card's one change of height; its gap folds with it. */}
        {/* The panel clips what leaves its box, and a changed tile's dot stands over its corner: the
            panel starts 6 px higher and its tiles 6 px lower, so the dot is inside and the tiles stay
            where they were; folded, the 6 px fold away with the panel. */}
        <div
          className={cn(
            "min-w-0 transition-[margin] duration-200 motion-reduce:transition-none",
            hasNext && "-mb-5",
            (model.links !== undefined || model.tilesReading === true) && "-mt-1.5",
          )}
        >
          <Collapsible open={model.links !== undefined || model.tilesReading === true}>
            {place === undefined && model.tilesReading !== true ? null : (
              <CollapsiblePanel>
                <div
                  className={cn("min-w-0 pt-1.5", hasNext && "pb-5")}
                  data-change-place={place?.kind}
                >
                  {/* While its tiles are read, their row's room: they fill it, nothing moves. */}
                  {place === undefined ? <div className="h-7" /> : <ChangeTiles links={place} />}
                </div>
              </CollapsiblePanel>
            )}
          </Collapsible>
        </div>
        {/* What happens next, a group of its own: the stop's press keeps one seat, its ask beside it, then what it waits for. */}
        {!hasNext ? null : (
          <div className="grid min-w-0 content-start gap-2.5">
            {!leads ? null : <CrewWords crew={crew} />}
            {!leads || run === undefined ? null : progress(run)}
            {!leads || turn ? null : <CrewPresses actions={crewActions} crew={crew} />}
            {leads ? null : (
              <div
                className="flex min-h-8 min-w-0 flex-wrap items-center gap-2"
                data-change-seat=""
              >
                {model.seat === undefined ? null : (
                  <SeatPress fills={model.presses.length > 0} seat={model.seat} />
                )}
                {model.presses.length === 0 ? null : (
                  <CardPresses
                    at={model.at}
                    names={model.tips.map((tip) => tip.name)}
                    disabled={pressing}
                    standingOf={standingOf}
                    number={number}
                    onHover={setHovered}
                    onPress={(press) => onPress(press.act)}
                    presses={model.presses}
                  />
                )}
                {/* On a narrow card what it waits for takes the line under its presses. */}
                {run === undefined ? null : (
                  <span
                    className={cn(
                      "flex min-w-0 @max-md:basis-full @max-md:*:flex-1",
                      seated && "ms-2 @max-md:ms-0",
                    )}
                  >
                    {progress(run)}
                  </span>
                )}
                {/* The Draft it includes or waits for, in the line's place: each opens its own. */}
                {model.relation === undefined || run !== undefined || held !== undefined ? null : (
                  <RelationNote onRelated={onRelated} relation={model.relation} seated={seated} />
                )}
                {model.line === undefined ||
                run !== undefined ||
                held !== undefined ||
                model.relation !== undefined ? null : (
                  <Text
                    className={cn(
                      "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5",
                      seated && "ms-2 @max-md:ms-0 @max-md:basis-full",
                    )}
                    render={<div />}
                    variant="remark"
                  >
                    <CardWords mate={mate} words={model.line} />
                  </Text>
                )}
              </div>
            )}
            {turn || pressSaid === undefined ? null : <PressLine said={pressSaid} />}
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
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly open: boolean;
  readonly onFold: () => void;
  readonly yours: ReactNode | null;
}) {
  return (
    <div className="grid min-w-0">
      <CrewLine
        crew={crew}
        faceOpens={actions.faceOpens}
        onFold={crewHoldsPieces(crew) ? onFold : null}
        open={open}
      />
      {/* A group of its own, twice the head's own step from the crew's line. */}
      {yours === null ? null : <div className="pt-5">{yours}</div>}
      <CrewPieces actions={actions} crew={crew} open={open} />
    </div>
  );
}

const NO_WAYS: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }> = [];

function CardMenu({
  onCopyLink,
  onDrop,
  ways = NO_WAYS,
}: {
  readonly onCopyLink?: (() => void) | undefined;
  readonly onDrop?: (() => void) | undefined;
  /** Its crew's quiet ways on (Stop, Not now), before the change's own. */
  readonly ways?: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }>;
}) {
  if (onCopyLink === undefined && onDrop === undefined && ways.length === 0) return null;
  return (
    <Menu modal={false}>
      <MenuTrigger
        render={<Button aria-label={CHANGE_CARD_WORDS.more} size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {ways.map((way) => (
          <MenuItem key={way.label} onClick={way.onPress}>
            {way.label}
          </MenuItem>
        ))}
        {ways.length === 0 || (onCopyLink === undefined && onDrop === undefined) ? null : (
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
  seat,
  fills,
}: {
  readonly seat: NonNullable<ChangeCardModel["seat"]>;
  /** Presses share its row: on a narrow card it fills it as its lit press will, so nothing beside it moves when it lights. */
  readonly fills: boolean;
}) {
  return (
    <Button
      className={fills ? "@max-md:flex-1" : undefined}
      disabled
      size="md"
      variant={seat.pending ? "primary" : "secondary"}
    >
      {seat.pending ? <Spinner /> : null}
      {seat.label}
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
  names,
  number,
  disabled,
  standingOf,
  onHover,
  onPress,
}: {
  readonly presses: ReadonlyArray<ChangeCardPress>;
  readonly at: PathStop;
  /** Each stop's name, in path order (the card's phase tips). */
  readonly names: ReadonlyArray<string>;
  readonly number: number | undefined;
  readonly disabled: boolean;
  readonly standingOf?: ((act: ProcessAct) => PressStanding) | undefined;
  readonly onHover: (press: ChangeCardPress | undefined) => void;
  readonly onPress: (press: ChangeCardPress) => void;
}) {
  // Waiting on another press, it stands disabled; held, it is drawn held and takes the press, its
  // why beside the presses with its mark turning.
  const waitsPress = (press: ChangeCardPress) => disabled || standingOf?.(press.act) === "waits";
  const heldPress = (press: ChangeCardPress) => typeof standingOf?.(press.act) === "object";
  const why = heldWhy(presses, standingOf);
  const note = why === undefined ? null : <HeldNote why={why} />;
  const destinations = presses.filter((press) => press.toward !== undefined);
  const [lead] = destinations;
  const pathPress = (press: ChangeCardPress) => (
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
  const howFar = CHANGE_CARD_WORDS.howFar(number);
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
            <MenuGroup>
              <MenuGroupLabel>{howFar}</MenuGroupLabel>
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
                      <MiniPath at={at} names={names} toward={destination.toward ?? at} />
                    </span>
                    {destination.tip === undefined ? null : (
                      <Text variant="note">{destination.tip}</Text>
                    )}
                  </span>
                </MenuItem>
              ))}
            </MenuGroup>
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

/** A destination's own small path: the stops it moves through lit, those behind a dot. */
function MiniPath({
  at,
  names,
  toward,
}: {
  readonly at: PathStop;
  readonly names: ReadonlyArray<string>;
  readonly toward: PathStop;
}) {
  const stops: ReadonlyArray<PathStop> = [0, 1, 2, 3];
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center">
      {stops.map((stop) => (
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
              label={names[stop] ?? ""}
              stop={stop <= toward ? ((stop + 1) as StopIndex) : 0}
              tone={stop <= toward ? "own" : "muted"}
            />
          )}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * A press that shows, hovered, focused or long-pressed, where it takes the card; what it does is
 * its tooltip.
 */
function PathPress({
  press,
  disabled,
  standsHeld,
  onHover,
  onPress,
}: {
  readonly press: ChangeCardPress;
  readonly disabled: boolean;
  /** Drawn held: it cannot be sent, and its press says why. */
  readonly standsHeld: boolean;
  readonly onHover: (press: ChangeCardPress | undefined) => void;
  readonly onPress: (press: ChangeCardPress) => void;
}) {
  const held = useRef<{ timer: number | undefined; shown: boolean }>({
    timer: undefined,
    shown: false,
  });
  // What it does, said to a screen reader as well as in its tooltip.
  const tipId = useId();
  const release = () => {
    window.clearTimeout(held.current.timer);
    held.current.timer = undefined;
  };
  const button = (
    <Button
      aria-describedby={press.tip === undefined ? undefined : tipId}
      aria-disabled={standsHeld || undefined}
      // On a narrow card the stop's press fills the row its quiet ask shares; an ask that wraps
      // under a wide press stands centred under it.
      className={press.look === "quiet" ? "@max-md:mx-auto" : "@max-md:flex-1"}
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
      variant={press.look === "quiet" ? "ghost" : press.look}
    />
  );
  return (
    <Tooltip disabled={press.tip === undefined}>
      <TooltipTrigger render={button}>{press.label}</TooltipTrigger>
      {press.tip === undefined ? null : (
        <span hidden id={tipId}>
          {press.tip}
        </span>
      )}
      {/* Below: above it would cover the stops its hover lights. */}
      <TooltipPopup side="bottom">{press.tip}</TooltipPopup>
    </Tooltip>
  );
}

/** How a press's move fades out on the path, in about 120 ms (each piece draws in over its own 200 ms), at once where the reader asks for less motion. */
const MOVE = "transition duration-120 ease-out motion-reduce:transition-none";

/**
 * The stops a press moves the card through share one tint, each stop and the connector between
 * them its own piece of it: a stop rounds only where the band ends, so its pieces read as one.
 */
const BAND =
  "data-band:bg-primary/10 data-band:duration-200 data-[band=start]:rounded-e-none data-[band=end]:rounded-s-none data-[band=mid]:rounded-none";

interface StopMark {
  readonly stop: StopIndex;
  readonly tone: StopGlyphTone;
  readonly waits: boolean;
}

/**
 * A stop's mark from where it stands (`PhaseTip.standing`), the one its path and its tooltip wear:
 * passed, the full circle, quiet; the one it stands at, its own glyph in the work's ink with the
 * reader's mark where it waits on them; ahead, the open ring.
 */
function stopMark(tip: PhaseTip, tone: ChangeCardModel["tone"], waits: boolean): StopMark {
  switch (tip.standing) {
    case "passed":
      return { stop: PASSED_STOP, tone: "muted", waits: false };
    case "here":
      return { stop: (tip.stop + 1) as StopIndex, tone: glyphTone(tone), waits };
    case "ahead":
      return { stop: 0, tone: "muted", waits: false };
  }
}

/** Where a stop stands in the band of a press's move. */
type BandPart = "start" | "mid" | "end" | "both";

/**
 * One stop on the path: its glyph and its name, its phase in a tooltip on hover or tap. A stop it
 * passed is done, its circle full; the one it stands at wears its own glyph. A stop ahead holds its
 * glyph in the muted ink under the hollow one, so a press's preview only cross-fades the two and
 * never looks like a stop the work reached.
 */
function PathStopMark({
  tip,
  at,
  tone,
  pulse,
  band,
  waits,
  open,
  onOpenChange,
  size,
}: {
  readonly tip: PhaseTip;
  /** Where the work stands; -1 before anyone has it: no stop is lit. */
  readonly at: PathStop | -1;
  readonly tone: ChangeCardModel["tone"];
  readonly pulse: boolean;
  readonly band: BandPart | undefined;
  /** The work waits on the reader: the stop it stands at wears their mark. */
  readonly waits: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly size: PathSize;
}) {
  const i = tip.stop;
  const glyph = size === "sheet" ? "md" : "sm";
  const ahead = tip.standing === "ahead";
  const lit = band === undefined ? undefined : "";
  const mark = stopMark(tip, tone, waits);
  return (
    <Tooltip onOpenChange={onOpenChange} open={open}>
      <TooltipTrigger
        render={
          <Button className="cursor-default" onClick={() => onOpenChange(!open)} variant="bare" />
        }
      >
        <span
          className={cn("flex items-center gap-1.5 rounded-full px-1.5 py-0.5", MOVE, BAND)}
          data-band={band}
        >
          <span
            className={cn(
              "grid",
              i === at && pulse && "animate-status-pulse motion-reduce:animate-none",
            )}
          >
            <span
              className={cn(
                "col-start-1 row-start-1 flex",
                ahead && cn("data-lit:opacity-0 data-lit:duration-200", MOVE),
              )}
              data-lit={lit}
            >
              <StopGlyph label={tip.name} size={glyph} {...mark} />
            </span>
            {ahead ? (
              <span
                aria-hidden="true"
                className={cn(
                  "col-start-1 row-start-1 flex opacity-0 data-lit:opacity-100 data-lit:duration-200",
                  MOVE,
                )}
                data-lit={lit}
              >
                <StopGlyph label={tip.name} size={glyph} stop={(i + 1) as StopIndex} tone="muted" />
              </span>
            ) : null}
          </span>
          <span
            className={cn(
              size === "sheet" ? "text-line" : "text-caption",
              "whitespace-nowrap",
              i === at ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {tip.name}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipPopup align="center" side="bottom" variant="rich">
        <PhaseTipBody mark={mark} tip={tip} />
      </TooltipPopup>
    </Tooltip>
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

/** The card's own size, or its sheet's: names at 13 px, glyphs at 16 px, wrapped rows 6 px apart. */
type PathSize = "card" | "sheet";

/**
 * In progress · In review · Merged · Live, where it stands; with `toward`, the arrow draws from it
 * to the stop a hovered press takes it to, and the stops it moves through stand in one tinted band.
 * The move only paints: no stop, connector or line moves. While the work waits on the reader the
 * stop it stands at wears their mark, the one sign of it: no label says it again.
 */
function Path({
  at: stands,
  tone,
  pulse,
  tips,
  toward,
  waits,
  size = "card",
}: {
  /** Where the work stands; `null` before anyone has it: no stop is lit. */
  readonly at: PathStop | null;
  readonly tone: ChangeCardModel["tone"];
  readonly pulse: boolean;
  readonly tips: ReadonlyArray<PhaseTip>;
  readonly toward?: PathStop | undefined;
  readonly waits: boolean;
  readonly size?: PathSize;
}) {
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
        "-ms-1.5 flex min-w-0 items-center",
        // The card's stops keep one line, a phone's included: their connectors give way.
        size === "sheet" ? "flex-wrap gap-y-1.5" : "flex-nowrap",
      )}
      data-slot="path"
    >
      {tips.map((tip) => (
        <Fragment key={tip.stop}>
          {tip.stop === 0 ? null : (
            <Connector
              arrow={
                to !== undefined && tip.stop > at && tip.stop <= to ? tip.stop - at : undefined
              }
              band={inBand(tip.stop - 1) && inBand(tip.stop)}
              head={tip.stop === to ? to - at : undefined}
              walked={tip.stop <= at}
            />
          )}
          <PathStopMark
            at={at}
            band={bandPart(tip.stop)}
            onOpenChange={(open) => setOpenTip(open ? tip.stop : undefined)}
            open={openTip === tip.stop}
            pulse={pulse}
            size={size}
            tip={tip}
            tone={tone}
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
 * says what the card says of work `mate` builds in `app`.
 */
export function WorkPath({
  mate,
  reader,
  app,
  at,
  failed,
  pulse,
  waits,
}: {
  readonly mate: ProcessMate;
  readonly reader: ProcessReader;
  readonly app: string;
  readonly at: PathStop | null;
  readonly failed: boolean;
  readonly pulse: boolean;
  readonly waits: boolean;
}) {
  // Its tips as the card's for work its Mate has not begun: no press, no step, only the stops.
  const process = useMemo(
    (): WorkProcess => ({ process: "work", mate, owner: reader.person, at: "planning" }),
    [mate, reader.person],
  );
  const facts = useMemo(
    (): ChangeCardFacts => ({ number: undefined, app, production: undefined }),
    [app],
  );
  const model = useChangeCard(process, reader, facts);
  // Its tips stand against where the task stands, as its stops do: no press, no step.
  const tips = useMemo(() => phaseTips(process, at ?? -1, facts, []), [at, facts, process]);
  return (
    <Path
      at={at}
      pulse={pulse}
      size="sheet"
      tips={tips}
      tone={failed ? "failed" : model.tone}
      waits={waits}
    />
  );
}

/**
 * A stop's phase: what it is, where the work is, what happens there and what it means. Its mark is
 * the stop's own on the path (`stopMark`): a stop not reached never wears a done one.
 */
function PhaseTipBody({ tip, mark }: { readonly tip: PhaseTip; readonly mark: StopMark }) {
  return (
    <div className="grid w-[300px] max-w-full gap-3 px-1.5 py-2">
      <div className="flex items-center gap-2.5">
        <StopGlyph label={tip.name} size="lg" {...mark} />
        <div className="grid">
          <Text variant="heading">{tip.name}</Text>
          <Text variant="note">{tip.head}</Text>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {tip.places.map((place, i) => (
          <span className="flex items-center gap-1" key={place}>
            {i === 0 ? null : <ChevronRightIcon className="size-3 text-muted-foreground/60" />}
            <span
              className={cn(
                "rounded-mark border px-1.5 py-px text-2xs",
                i === tip.place
                  ? "border-foreground/25 bg-foreground/5 font-medium text-foreground"
                  : "border-transparent text-muted-foreground",
              )}
            >
              {place}
            </span>
          </span>
        ))}
      </div>
      <div className="grid gap-0.5">
        <Text variant="label">{CHANGE_CARD_WORDS.happens}</Text>
        <Text variant="description">{tip.happens}</Text>
      </div>
      <div className="grid gap-0.5">
        <Text variant="label">{CHANGE_CARD_WORDS.means}</Text>
        <Text variant="description">{tip.means}</Text>
      </div>
      <div className="border-t pt-2">
        <Text variant="note">{tip.foot}</Text>
      </div>
    </div>
  );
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
  steps,
}: {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly facts: ChangeCardFacts;
  /** Its Draft's number; none before its Mate saves it (a Board task's sheet). */
  readonly number: number | undefined;
  /** A press under way: the presses wait. */
  readonly pressing?: boolean | undefined;
  /** How each press stands, as on the card (`ChangeCardProps.standingOf`). */
  readonly standingOf?: ((act: ProcessAct) => PressStanding) | undefined;
  readonly note?: ReactNode;
  readonly onPress: (press: ChangeCardPress) => void;
  readonly steps: (run: ChangeCardModel["run"], presses: ReactNode | null) => ReactNode;
}) {
  const model = useChangeCard(process, reader, facts);
  // The press hovered or long-pressed: the arrow and the band say where it takes the card.
  const [hovered, setHovered] = useState<ChangeCardPress | undefined>(undefined);
  const presses =
    model.presses.length === 0 ? null : (
      <CardPresses
        at={model.at}
        disabled={pressing}
        names={model.tips.map((tip) => tip.name)}
        number={number}
        onHover={setHovered}
        onPress={onPress}
        standingOf={standingOf}
        presses={model.presses}
      />
    );
  return (
    <>
      <Path
        at={model.at}
        pulse={model.pulse || pressing}
        size="sheet"
        tips={model.tips}
        tone={model.tone}
        toward={model.toward ?? (pressing ? undefined : hovered?.toward)}
        // The sheet says that the step is the reader's once: their face with its dot, beside the
        // press their step offers (`ProcessLine`), never again on its path or at the path's end.
        waits={false}
      />
      {model.links !== undefined ? (
        <ChangeTiles links={model.links} />
      ) : model.tilesReading === true ? (
        // While its tiles are read, their row's room: they fill it, nothing moves.
        <div className="h-7" />
      ) : null}
      {note}
      <div className="min-w-0 pt-4">{steps(model.run, presses)}</div>
    </>
  );
}
