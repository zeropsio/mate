/**
 * A change's card under its Mate's answer (`changeCard`), three rows. The head: `#N` and its title,
 * one press that opens its detail, Reply, which aims the composer at it, and ···. Where it stands:
 * its path, Draft · Pull request · main · Production, and at its end the card's one status, what
 * went wrong first after one cross, its Mate's face leading what it does while it works, its check
 * running at the line's size, or the Draft it includes or waits on, which opens it. What to open and
 * what to press: its tiles (`changeCardLinks`, `ChangeTiles`), its own first, main's under their
 * word, and its press at the end edge; with nothing to open the press stands beside the status. A
 * narrow card wraps the same three rows. Hovering or focusing Accept or Merge draws an arrow from
 * where the card stands to where the press takes it, the stops it moves through in one tinted band:
 * a hover only paints, nothing on the card moves, and nothing on it explains itself in a tooltip.
 * No picture: one rarely stands for the work.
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
  CircleDashedIcon,
  EllipsisIcon,
  QuoteIcon,
  ReplyIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
import { createContext, Fragment, use, useId, useMemo, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { Dot } from "~/components/ui/dot";
import { Group } from "~/components/ui/group";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { Progress } from "~/components/ui/progress";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { PASSED_STOP, StopGlyph, type StopGlyphTone, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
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
} from "../../ask/CrewWorker";
import { MateFace, PersonAvatar } from "../primitives";
import { QuotedRequest, type QuotedRequestPictures } from "./QuotedRequest";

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
   * Its sheet or the side panel's Changes shows it, or a message is aimed at it: it stands on the
   * picked ground, its presses quiet, and folded it carries no press (the panel holds them), so one
   * primary press stands on the screen.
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
    () => (unheld ? { ...card, tips: phaseTips(process, -1, facts) } : card),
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
      className="-mx-1.5 -my-1 min-w-0 max-w-full"
      onClick={(event) => onOpen(event.currentTarget)}
      variant="title"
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
}: {
  readonly words: ChangeCardWords;
  readonly mate: ProcessMate;
}) {
  return (
    <>
      {words.flag === undefined ? null : (
        // What went wrong is read whole: it wraps, its cross on its first line.
        <span className="inline-flex min-w-0 items-start gap-1.5">
          <XIcon aria-hidden="true" className="h-lh w-3.5 shrink-0 text-status-failed" />
          <span className="min-w-0">{words.flag}</span>
        </span>
      )}
      {words.said === undefined ? null : (
        <span className="inline-flex min-w-0 items-center gap-1.5">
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
          <span className="min-w-0">{words.said}</span>
          {words.version === undefined ? null : (
            <span className="flex">
              <Chip form="version">{words.version.tag}</Chip>
            </span>
          )}
        </span>
      )}
      {/* Its dot an item of its own, a space's width from each side as the dots inside words are. */}
      {words.next === undefined ? null : <span className="-mx-0.5">·</span>}
      {words.next === undefined ? null : <span>{words.next}</span>}
    </>
  );
}

/** HQ's ask shows while nobody is at it: not while its Mate changes it, nor while Merge runs. */
const mayWait = (model: ChangeCardModel): boolean => !model.mateAtIt && model.seat === undefined;

/**
 * The card folded to one row: its stop's glyph (breathing while someone works on it, the reader's
 * mark where the step is theirs), its number, its title, its words short, and where the step is
 * the reader's its one press: the mark and the press say whose move it is, never a label. On a
 * narrow row its words stand under its title. Picked, it has no press: the open panel holds them.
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
  const tone = crew?.failed === true ? "failed" : glyphTone(model.tone);
  const yours = leads ? crew.waits : waits === true && mayWait(model);
  // What the press does, for a screen reader: its label says it to everyone else.
  const tipId = useId();
  return (
    <>
      <div className="flex min-w-0 items-start gap-x-2 px-3 py-2.5 sm:px-4 sm:py-3">
        <span
          className={cn(
            "flex h-7 shrink-0 items-center",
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
        <span className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="flex min-w-0 flex-[1_1_12rem]">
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
          </span>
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
            // Beside its title where it fits, else under it, whole.
            <Text
              className="flex max-w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5"
              render={<div />}
              variant="meta"
            >
              <CardWords mate={mate} words={model.word} />
            </Text>
          )}
        </span>
        <span className="flex h-7 shrink-0 items-center gap-1">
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
          {press !== undefined || model.seat === undefined ? null : (
            <Button disabled size="xs" variant="primary">
              <Spinner />
              {model.seat.label}
            </Button>
          )}
          {press === undefined ? null : (
            <Button
              aria-describedby={press.tip === undefined ? undefined : tipId}
              aria-disabled={typeof standing === "object" || undefined}
              disabled={pressing || standing === "waits"}
              onClick={() => onPress(press.act)}
              size="xs"
              variant={press.look === "quiet" ? "ghost" : press.look}
            >
              {press.label}
            </Button>
          )}
          {press?.tip === undefined ? null : (
            <span hidden id={tipId}>
              {press.tip}
            </span>
          )}
          <Button
            aria-label={CHANGE_CARD_WORDS.expand}
            className="-me-1.5"
            onClick={() => onMinimised(false)}
            size="icon-sm"
            variant="ghost"
          >
            <ChevronDownIcon />
          </Button>
        </span>
      </div>
      {said === undefined ? null : (
        <div className="-mt-1.5 px-3 pb-2.5 sm:px-4">
          <PressLine said={said} />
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
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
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
          <Button
            aria-label={CHANGE_CARD_WORDS.expand}
            onClick={onExpand}
            size="icon-sm"
            variant="ghost"
          >
            <ChevronDownIcon />
          </Button>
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
      <div className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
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

/** The Draft it includes or waits for, as its status; each opens that Draft. */
function RelationNote({
  relation,
  onRelated,
}: {
  readonly relation: ChangeCardRelation;
  readonly onRelated: ChangeCardProps["onRelated"];
}) {
  return (
    <Text
      className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5"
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
 * Where a change runs, as its card and its sheet both draw it (`changeCardLinks`): its own tiles,
 * its front door first, then main's under their word.
 */
function ChangeTiles({
  links,
  lead,
}: {
  readonly links: Exclude<ChangeCardLinks, { readonly kind: "none" }>;
  readonly lead?: ReactNode;
}) {
  return (
    <ChangeSiteTiles
      lead={lead}
      parts={links.parts}
      place={links.place}
      said={links.kind !== "copy"}
    />
  );
}

/**
 * How long a change's own addresses last, before its tiles: Temporary preview before its own copy's,
 * Main once main runs it; nothing where none of them opens. Main's beside a Draft say so themselves.
 */
function TilesLead({
  links,
  className,
}: {
  readonly links: Exclude<ChangeCardLinks, { readonly kind: "none" }>;
  readonly className?: string | undefined;
}) {
  const addresses = links.parts.filter(
    ({ address, main }) => address !== undefined && main !== true,
  ).length;
  if (addresses === 0) return null;
  return (
    <Text className={className} render={<span />} variant="meta">
      {links.place === "main" ? CHANGE_CARD_WORDS.onMain : CHANGE_CARD_WORDS.temporary(addresses)}
    </Text>
  );
}

/**
 * What the card draws of where its change runs: a part that opens or starts, and one its own copy
 * still builds or wakes. A part with nothing to open and nothing under way is no tile: the card's
 * status names one that did not build.
 */
function cardTiles(
  links: ChangeCardModel["links"],
): Exclude<ChangeCardLinks, { readonly kind: "none" }> | undefined {
  if (links === undefined) return undefined;
  const parts = links.parts.filter(
    ({ mark, address, start }) =>
      address !== undefined ||
      start !== undefined ||
      (links.kind === "copy" && mark !== "unknown" && mark !== "failed"),
  );
  return parts.length === 0 ? undefined : { ...links, parts };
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
  picked = false,
}: DrawnProps) {
  // The press hovered or focused: the arrow and the band say where it takes the card.
  const [hovered, setHovered] = useState<ChangeCardPress | undefined>(undefined);
  // The crew's pieces: a hand's choice stands; until one, open where the plan's Accept is for them.
  const [pieces, setPieces] = useState<boolean | null>(piecesOpen ? true : null);
  const shown = pressing ? undefined : hovered;
  // While its crew leads, the crew's words, progress and presses stand where the change's would.
  const leads = crew?.leads === true;
  const run = leads ? (crew.progress ?? undefined) : model.run;
  const piecesShown = crew !== undefined && (pieces ?? crew.unfolds);
  // What waits on the reader stands as their own part under the crew's line, before its pieces:
  // their move, their answer and its presses, and what their last press said.
  const turn = leads && crew.waits;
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
  // Asking its Mate is no move on: it stands in the head, the composer's own aim glyph with its word.
  const ask = leads
    ? undefined
    : model.presses.find((press) => press.act === "ask-to-change" && press.look === "quiet");
  const presses =
    ask === undefined ? model.presses : model.presses.filter((press) => press !== ask);
  const status = leads ? null : run !== undefined ? (
    progress(run)
  ) : held !== undefined ? null : model.relation !== undefined ? (
    <RelationNote onRelated={onRelated} relation={model.relation} />
  ) : model.line === undefined ? null : (
    <Text
      className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1"
      render={<div />}
      variant="remark"
    >
      <CardWords mate={mate} words={model.line} />
    </Text>
  );
  const tiles = cardTiles(model.links);
  const reading = tiles === undefined && model.tilesReading === true;
  const pressed = !leads && (presses.length > 0 || model.seat !== undefined);
  // The press ends the card's last row: beside what opens, or, with nothing to open, beside its status.
  const bare = pressed && tiles === undefined && !reading;
  const pressSeat = !pressed ? null : (
    <div
      className={cn(
        "flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2",
        !bare && "ms-auto",
      )}
    >
      {model.seat === undefined ? null : <SeatPress seat={model.seat} />}
      {presses.length === 0 ? null : (
        <CardPresses
          at={model.at}
          names={model.tips.map((tip) => tip.name)}
          disabled={pressing}
          standingOf={standingOf}
          number={number}
          onHover={setHovered}
          onPress={(press) => onPress(press.act)}
          presses={presses}
          // Its sheet or the side panel shows it: their press is the one that stands out.
          quiet={picked}
        />
      )}
    </div>
  );
  return (
    <>
      <div className="flex min-w-0 flex-col gap-3 px-3 py-3.5 sm:px-4 sm:py-4">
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
          <div className="-my-0.5 -me-1.5 flex shrink-0 items-center gap-0.5">
            {ask === undefined ? null : (
              // It aims the composer at this change (`ComposerAim`).
              <Button
                aria-label={ask.label}
                disabled={pressing}
                onClick={() => onPress(ask.act)}
                size="xs"
                variant="ghost-muted"
              >
                <ReplyIcon />
                {CHANGE_CARD_WORDS.reply}
              </Button>
            )}
            {number === undefined && menu.length === 0 ? (
              <Button
                aria-label={CHANGE_CARD_WORDS.minimise}
                onClick={() => onMinimised(true)}
                size="icon-sm"
                variant="ghost"
              >
                <ChevronDownIcon className="rotate-180" />
              </Button>
            ) : (
              <CardMenu
                onStop={model.mayStop === true ? () => onPress("stop-check") : undefined}
                onMinimise={() => onMinimised(true)}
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
        {/* Where it stands and how: on a narrow card its status takes the line under the stops. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2.5">
          <div className="min-w-0 grow-999">
            <Path
              at={pathAt}
              pulse={(leads ? crew.pulse : model.pulse) || pressing}
              tips={model.tips}
              tone={crew?.failed === true ? "failed" : model.tone}
              // A move under way draws where it goes; else the press hovered.
              toward={leads ? shown?.toward : (model.toward ?? shown?.toward)}
              waits={leads ? crew.waits : waits && mayWait(model)}
            />
          </div>
          {/* Beside the stops where it fits, else its own line from the start edge: the stops take the room between. */}
          {bare ? (
            <div
              className="flex min-w-0 max-w-full grow items-center justify-between gap-x-4"
              data-change-seat=""
            >
              {status === null ? <span /> : <div className="flex min-w-0">{status}</div>}
              {pressSeat}
            </div>
          ) : status === null ? null : (
            <div className="flex min-w-0 max-w-full">{status}</div>
          )}
        </div>
        {!lined ? null : (
          <CrewLineBlock
            actions={crewActions}
            crew={crew}
            onFold={() => setPieces(!piecesShown)}
            open={piecesShown}
            yours={turn ? yours : null}
          />
        )}
        {crew === undefined || crew.lineUp === null ? null : <CrewProposed crew={crew} />}
        {turn && !lined ? yours : null}
        {/* What to open and what to press: one row, the press at the end edge; wrapped, under. */}
        {bare || (tiles === undefined && !reading && !pressed) ? null : (
          <div
            className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-3 @max-md:items-end"
            data-change-seat=""
          >
            {tiles === undefined ? (
              reading ? (
                // While its tiles are read, their row's room: they fill it, nothing moves.
                <div className="flex h-7 items-center gap-2" aria-hidden="true">
                  <Text render={<span />} variant="meta">
                    {CHANGE_CARD_WORDS.temporary(1)}
                  </Text>
                  <Skeleton className="h-7 w-17" still surface="card" />
                </div>
              ) : null
            ) : (
              <div className="min-w-0" data-change-place={tiles.kind}>
                <ChangeTiles
                  lead={
                    <TilesLead
                      // Before several tiles a narrow card gives it the line above them.
                      className={
                        tiles.parts.filter(({ main }) => main !== true).length > 1
                          ? "@max-md:-mb-1 @max-md:-me-2 @max-md:w-0 @max-md:min-w-full"
                          : undefined
                      }
                      links={tiles}
                    />
                  }
                  links={tiles}
                />
              </div>
            )}
            {pressSeat}
          </div>
        )}
        {leads ? (
          <div className="grid min-w-0 content-start gap-2.5">
            <CrewWords crew={crew} />
            {run === undefined ? null : progress(run)}
            {turn ? null : <CrewPresses actions={crewActions} crew={crew} />}
          </div>
        ) : null}
        {turn || pressSaid === undefined ? null : <PressLine said={pressSaid} />}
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
  named,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly open: boolean;
  readonly onFold: () => void;
  readonly yours: ReactNode | null;
  /** Off where the crew's name already stands beside the line (`CrewLine`). */
  readonly named?: boolean | undefined;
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
      {yours === null ? null : <div className="pt-5">{yours}</div>}
      <CrewPieces actions={actions} crew={crew} open={open} />
    </div>
  );
}

const NO_WAYS: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }> = [];

/** The card's ···: what is rarely pressed, Minimise among it. */
function CardMenu({
  onStop,
  onMinimise,
  onCopyLink,
  onDrop,
  ways = NO_WAYS,
}: {
  readonly onStop?: (() => void) | undefined;
  readonly onMinimise?: (() => void) | undefined;
  readonly onCopyLink?: (() => void) | undefined;
  readonly onDrop?: (() => void) | undefined;
  /** Its crew's quiet ways on (Stop, Not now), before the change's own link and Drop. */
  readonly ways?: ReadonlyArray<{ readonly label: string; readonly onPress: () => void }>;
}) {
  if (
    onMinimise === undefined &&
    onCopyLink === undefined &&
    onDrop === undefined &&
    ways.length === 0
  )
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
        {onMinimise === undefined ? null : (
          <MenuItem onClick={onMinimise}>{CHANGE_CARD_WORDS.minimise}</MenuItem>
        )}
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
 * The stop's press once pressed: it runs in its place, its spinner leading.
 */
function SeatPress({ seat }: { readonly seat: NonNullable<ChangeCardModel["seat"]> }) {
  return (
    <Button disabled size="md" variant="primary">
      <Spinner />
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
  quiet = false,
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
  /** Another surface shows the work with its own press: no press of these stands out. */
  readonly quiet?: boolean | undefined;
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
      press={quiet && press.look === "primary" ? { ...press, look: "secondary" } : press}
    />
  );
  if (lead === undefined || destinations.length < 2 || number === undefined)
    return (
      <>
        {note}
        {presses.map(pathPress)}
      </>
    );
  const howFar = CHANGE_CARD_WORDS.howFar(lead.label);
  return (
    <>
      {note}
      <Group>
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
                variant={quiet ? "secondary" : "primary"}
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
                    <MiniPath at={at} names={names} toward={destination.toward ?? at} />
                  </span>
                  {destination.tip === undefined ? null : (
                    <Text variant="note">{destination.tip}</Text>
                  )}
                </span>
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      </Group>
      {presses.filter((press) => press.toward === undefined).map(pathPress)}
    </>
  );
}

/** Why its presses are held, beside them: its mark turns until they can be sent. */
function HeldNote({ why }: { readonly why: string }) {
  return (
    <Text
      className="me-1 flex min-w-0 items-center gap-1.5"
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
 * A press that draws, hovered or focused, where it takes the card. Its name says what it does; the
 * sentence about it is for a screen reader and, where it can go further, for its ▾.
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
  const tipId = useId();
  return (
    <>
      <Button
        aria-describedby={press.tip === undefined ? undefined : tipId}
        aria-disabled={standsHeld || undefined}
        disabled={disabled}
        onBlur={() => onHover(undefined)}
        onClick={() => {
          onHover(undefined);
          onPress(press);
        }}
        onFocus={() => onHover(press)}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") onHover(press);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") onHover(undefined);
        }}
        size="md"
        variant={press.look === "quiet" ? "ghost" : press.look}
      >
        {press.label}
      </Button>
      {press.tip === undefined ? null : (
        <span hidden id={tipId}>
          {press.tip}
        </span>
      )}
    </>
  );
}

/** How a press's move fades out on the path, in about 120 ms (each piece draws in over its own 200 ms), at once where the reader asks for less motion. */
const MOVE = "transition duration-120 ease-out motion-reduce:transition-none";

/**
 * The stops a press moves the card through share one tint, each stop and the connector between
 * them its own piece of it: a stop rounds only where the band ends, so its pieces read as one.
 */
const BAND =
  "data-band:bg-foreground/6 data-band:duration-200 data-[band=start]:rounded-e-none data-[band=end]:rounded-s-none data-[band=mid]:rounded-none";

interface StopMark {
  readonly stop: StopIndex;
  readonly tone: StopGlyphTone;
  readonly waits: boolean;
}

/**
 * A stop's mark from where it stands (`PhaseTip.standing`), the one its path wears:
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
 * One stop on the path: its glyph and its name, which explain nothing more. A stop it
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
  readonly size: PathSize;
}) {
  const i = tip.stop;
  const glyph = size === "sheet" ? "md" : "sm";
  const ahead = tip.standing === "ahead";
  const lit = band === undefined ? undefined : "";
  const mark = stopMark(tip, tone, waits);
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 rounded-full px-1.5 py-0.5 @max-[22rem]:gap-1 @max-[22rem]:px-1 @max-[20rem]:px-0.5",
        MOVE,
        BAND,
      )}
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

/** The card's own size, or its sheet's: names at 13 px, glyphs at 16 px. */
type PathSize = "card" | "sheet";

/**
 * Draft · Pull request · main · Production, where it stands; with `toward`, the arrow draws from it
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
      // The stops keep one line at every width, a phone's included: their connectors give way.
      className="-ms-1.5 flex min-w-0 flex-nowrap items-center @max-[22rem]:-ms-1 @max-[20rem]:-ms-0.5"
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
 * at `at` (`null`: nobody has it, no stop lit), in the failed ink where it failed.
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
  const tips = useMemo(() => phaseTips(process, at ?? -1, facts), [at, facts, process]);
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
  sites = true,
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
  /** Its tiles under its path; none where its app stands beside it (the side panel's App). */
  readonly sites?: boolean | undefined;
  readonly onPress: (press: ChangeCardPress) => void;
  readonly steps: (run: ChangeCardModel["run"], presses: ReactNode | null) => ReactNode;
}) {
  const model = useChangeCard(process, reader, facts);
  // The press hovered or focused: the arrow and the band say where it takes the card.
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
      {!sites ? null : model.links !== undefined && model.links.parts.length > 0 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <TilesLead links={model.links} />
          <ChangeTiles links={model.links} />
        </div>
      ) : model.tilesReading === true ? (
        // While its tiles are read, their row's room: they fill it, nothing moves.
        <div className="h-7" />
      ) : null}
      {note}
      <div className="min-w-0 pt-4">{steps(model.run, presses)}</div>
    </>
  );
}
