/**
 * A crew's run as its task's one card in the conversation (`ConversationCard`): the task's glyph
 * and title, the crew on one line under it — its name, its seats each captioned once before its
 * faces, a ring on whoever works and the one amber dot on whose work waits on the reader — with
 * the one meter at the line's end, pieces done of pieces planned, which opens every piece and what
 * the run used of its limits; one line where words add something; the reader's presses last. A run
 * that ended with nothing left for the reader is one row where it happened. It draws
 * `crewRunCard`'s answer and decides nothing; `useCrewRunCard` reads it for a card in a
 * conversation and wires its presses, and `useCrewRunNow` the same for the crew's current run.
 */
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { crewRunOfCard, crewRunPhase } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_PROCESS_WORDS, CREW_SETUP_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import {
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  EllipsisIcon,
  GaugeIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
import { type ReactNode, use, useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import { formatShortTimestamp } from "~/timestampFormat";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useCrewMeter } from "~/zerops/crew/useCrewMeter";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useNowMs } from "~/zerops/useNowMs";
import { useMateAppId } from "~/zerops/useTaskSession";
import { useEnvironmentProjectRef } from "~/zerops/useZeropsFeeds";
import { useHqProjectPerson, zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { usePanelDraws } from "../chat/conversationWatch";
import { crewModePressLock } from "../zerops/crew/CrewHead.logic";
import { crewPressFailedWords } from "~/zerops/crew/useCrewCommand";
import { useCrewAddPorts } from "~/zerops/crew/useCrewAddPorts";
import { TimelineCrewEndsCtx } from "../chat/timelineContext";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Dot } from "../ui/dot";
import { Failure } from "../ui/failure";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewRunDialog, type CrewRunDialogAsk } from "../zerops/crew/CrewRunDialog";
import { MateDot } from "../zerops/MateDot";
import { MateFace } from "../zerops/primitives";
import { NumberChip } from "../zerops/process/ChangeCard";
import { ConversationCard } from "./AskCard";
import { CrewFold, type CrewReportFace, CrewReportGroups, useCrewReportFaces } from "./CrewReport";
import {
  type CrewRunCard,
  type CrewRunFace,
  type CrewRunMenuItem,
  type CrewRunMeter,
  type CrewRunPiece,
  type CrewRunPress,
  type CrewRunPressAction,
  type CrewRunNowInput,
  type CrewRunReply,
  type CrewRunSeatFace,
  type CrewRunSegment,
  type CrewRunTone,
  type CrewRunViewer,
  crewRunCard,
  crewRunCardSharer,
  crewRunNotice,
  crewRunNow,
} from "./crewRunCard.logic";

/**
 * One crewmate on the card's line-up: its face, a ring around it while it works, the one amber dot
 * where its work waits on the reader, red where it broke. Its name and what it is at on hover.
 */
function SeatFace({ face }: { readonly face: CrewRunSeatFace }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span aria-label={face.words} className="relative flex shrink-0" role="img" />}
      >
        <MateFace
          size={20}
          state={face.corner === "working" ? "working" : face.corner === null ? "idle" : "needs"}
          tint={face.tint}
        />
        {face.corner === "working" ? (
          // A ring a step out from the face: it works. Still: the face's own eyes move.
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1 rounded-full border-2 border-status-busy border-e-status-busy/20 border-b-status-busy/20"
          />
        ) : face.corner === null ? null : (
          <MateDot
            ground="row"
            place="corner"
            tone={face.corner === "failed" ? "failed" : "attention"}
          />
        )}
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{face.words}</TooltipPopup>
    </Tooltip>
  );
}

/** The crew on one line: its name, then each seat captioned once before its faces. */
function LineUp({ card }: { readonly card: CrewRunCard }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      {card.crewName === null ? null : (
        <Text truncate variant="label">
          {card.crewName}
        </Text>
      )}
      {card.seats.map((seat) => (
        <span className="flex shrink-0 items-center gap-2" key={seat.kind}>
          <Text variant="note">{seat.caption}</Text>
          {seat.faces.map((face) => (
            <SeatFace face={face} key={face.handle} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** A segment's ink by what its piece is: done blue, building a lighter blue, yours amber. */
const SEGMENT_INK: Readonly<Record<CrewRunSegment, string>> = {
  done: "bg-status-busy",
  building: "bg-status-busy/40",
  waits: "bg-status-attention",
  failed: "bg-status-failed",
  left: "bg-muted-foreground/15",
};

/** The card's one meter: a segment per piece of work, then pieces done of pieces planned. */
function PiecesMeter({ meter, words }: { readonly meter: CrewRunMeter; readonly words: string }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span aria-hidden="true" className="flex h-1 w-18 gap-0.5">
        {meter.segments.map((segment, index) => (
          <span
            className={cn(
              "h-full min-w-0 flex-1 rounded-full transition-colors duration-200 ease-out",
              SEGMENT_INK[segment],
            )}
            // A segment stands for its piece by place; the order says done, yours, then the rest.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
          />
        ))}
      </span>
      <span className="text-caption whitespace-nowrap text-foreground tabular-nums">{words}</span>
    </span>
  );
}

/** The fold's chevron, turned while open. */
function FoldChevron({ open }: { readonly open: boolean }) {
  return (
    <ChevronDownIcon
      aria-hidden="true"
      className={cn(
        "size-3.5 text-muted-foreground transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
        open && "rotate-180",
      )}
    />
  );
}

/** "0 of 2 done": the meter's figures. */
const doneWords = (meter: CrewRunMeter): string =>
  `${String(meter.done)} of ${String(meter.total)} done`;

/**
 * The line-up's end: the meter, which opens the pieces; before a plan, the run's state in a word.
 */
function LineEnd({
  card,
  open,
  onFold,
}: {
  readonly card: CrewRunCard;
  readonly open: boolean;
  readonly onFold: (() => void) | null;
}) {
  if (card.meter === null) {
    const word = card.phase === "refused" ? CREW_CARD_WORDS.notStarted : card.phaseWords;
    return word === null ? null : (
      <Text className="shrink-0" variant="note">
        {word}
      </Text>
    );
  }
  const meter = <PiecesMeter meter={card.meter} words={doneWords(card.meter)} />;
  return onFold === null ? (
    meter
  ) : (
    <InlineButton aria-expanded={open} onClick={onFold} tone="plain">
      {meter}
      <FoldChevron open={open} />
    </InlineButton>
  );
}

/** A piece's state word, by its tone: waits on the reader amber, broke red. */
const PLACE_INK: Readonly<Record<NonNullable<CrewRunPiece["tone"]>, string>> = {
  attention: "font-medium text-status-attention-text",
  failed: "text-status-failed-text",
  busy: "",
  off: "",
};

/** A piece's mark: building turns, done ticks, dropped crosses, the rest a hollow ring. */
function PieceMark({ piece }: { readonly piece: CrewRunPiece }) {
  if (piece.tone === "busy") return <Spinner size="xs" tone="busy" />;
  if (piece.done) return <CheckIcon aria-hidden="true" className="size-3.5 text-status-ok" />;
  if (piece.dropped) return <XIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
  return (
    <Dot
      hollow={piece.tone !== "attention" && piece.tone !== "failed"}
      size="md"
      tone={piece.tone === "attention" ? "warning" : piece.tone === "failed" ? "danger" : "neutral"}
    />
  );
}

/**
 * One piece as a row: its mark, its title, its builder's face and name, and where it stands in a
 * word. What it waits for on hover; a press where it opens something.
 */
function PieceLine({
  piece,
  builder,
  onPiece,
}: {
  readonly piece: CrewRunPiece;
  readonly builder: CrewRunFace | undefined;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
}) {
  const named = [piece.title, builder?.name, piece.words].filter(Boolean).join(" · ");
  const body = (
    <>
      <span className="flex w-5 justify-center">
        <PieceMark piece={piece} />
      </span>
      <span
        className={cn(
          "min-w-0 truncate text-body text-foreground",
          piece.dropped && "text-muted-foreground line-through",
        )}
      >
        {piece.title}
      </span>
      <Text className="flex min-w-0 items-center gap-1.5" render={<span />} variant="note">
        {builder === undefined ? null : (
          <>
            <MateFace size={16} state={piece.busy ? "working" : "idle"} tint={builder.tint} />
            <span className="truncate">{builder.name}</span>
          </>
        )}
      </Text>
      <span
        className={cn(
          "text-end text-caption whitespace-nowrap text-muted-foreground",
          piece.tone === null ? undefined : PLACE_INK[piece.tone],
        )}
      >
        {piece.place}
      </span>
    </>
  );
  const grid =
    "grid min-h-8 w-full min-w-0 grid-cols-[1.25rem_minmax(0,1fr)_6rem_6.5rem] items-center gap-2.5 text-start";
  return (
    <Tooltip disabled={piece.words === null}>
      <TooltipTrigger
        render={
          piece.opens === null ? (
            <div aria-label={named} className={grid} role="listitem" />
          ) : (
            <Button
              aria-label={named}
              className="group/piece flex w-full"
              onClick={(event) => onPiece(piece, event.currentTarget)}
              role="listitem"
              variant="bare"
            />
          )
        }
      >
        {piece.opens === null ? (
          body
        ) : (
          <span
            className={cn(
              grid,
              "-mx-1.5 rounded-card px-1.5 transition-colors duration-150 ease-out group-hover/piece:bg-item-hover",
            )}
          >
            {body}
          </span>
        )}
      </TooltipTrigger>
      <TooltipPopup className="max-w-sm" side="top">
        {piece.words}
      </TooltipPopup>
    </Tooltip>
  );
}

/** The rows the list shows before "N more", which shows them all. */
const PIECES_SHOWN = 6;

/** Every piece of the run as a row, what waits on the reader first; the first few, then the rest. */
function PieceList({
  card,
  onPiece,
}: {
  readonly card: CrewRunCard;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
}) {
  const [whole, setWhole] = useState(false);
  const all = whole || card.pieces.length <= PIECES_SHOWN + 1;
  const rows = all ? card.pieces : card.pieces.slice(0, PIECES_SHOWN);
  return (
    <div className="grid min-w-0" role="list">
      {rows.map((piece) => (
        <PieceLine
          builder={card.roster.find((face) => face.handle === piece.who)}
          key={piece.id}
          onPiece={onPiece}
          piece={piece}
        />
      ))}
      {all ? null : (
        <Text className="ps-7.5 pt-1" render={<p />} variant="note">
          <InlineButton onClick={() => setWhole(true)} tone="muted">
            {`${String(card.pieces.length - PIECES_SHOWN)} more`}
          </InlineButton>
        </Text>
      )}
    </div>
  );
}

/** Time first, then what it spent, then the plan: how a person reads a run's use. */
const USED_ORDER = { time: 0, money: 1, plan: 2 } as const;

/** What the run used of its limits, each with its name: Time, Spent, the plan and where it stops. */
function Used({ card }: { readonly card: CrewRunCard }) {
  if (card.usage.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-wrap gap-x-7 gap-y-1 border-t border-border-subtle pt-2.5 text-caption text-muted-foreground tabular-nums">
      {card.usage
        .toSorted((a, b) => USED_ORDER[a.kind] - USED_ORDER[b.kind])
        .map((part) => (
          <span className="whitespace-nowrap" key={part.kind}>
            {`${part.label} `}
            <span
              className={cn(
                "ms-1 font-medium",
                part.reached ? "text-status-attention-text" : "text-foreground",
              )}
            >
              {part.figure}
            </span>
            {part.stops === null ? null : `, ${part.stops}`}
          </span>
        ))}
    </div>
  );
}

/** The limits a proposed run keeps, each a figure with what it is of; the whole rule on hover. */
function Terms({ card, line }: { readonly card: CrewRunCard; readonly line?: ReactNode }) {
  if (card.terms === null || card.terms.figures.length === 0) return null;
  return (
    <Text className="flex flex-wrap items-center gap-x-4 gap-y-1" render={<div />} variant="note">
      <Tooltip>
        <TooltipTrigger
          render={<span className="inline-flex items-center gap-3 align-middle tabular-nums" />}
        >
          {card.terms.figures.map((figure) => (
            <span className="inline-flex items-center gap-1 [&_svg]:size-3.5" key={figure.kind}>
              {figure.kind === "time" ? (
                <ClockIcon aria-hidden="true" />
              ) : (
                <GaugeIcon aria-hidden="true" />
              )}
              {figure.words}
            </span>
          ))}
        </TooltipTrigger>
        <TooltipPopup className="max-w-xs">{card.terms.rule}</TooltipPopup>
      </Tooltip>
      {line}
    </Text>
  );
}

/** A proposal's goal, under its line: what it gives the crew to do. */
function Goal({ card }: { readonly card: CrewRunCard }) {
  if (card.goal === null) return null;
  return (
    <section className="grid min-w-0 gap-1">
      <Text render={<h3 />} variant="label">
        {CREW_SETUP_WORDS.goal}
      </Text>
      <p className="line-clamp-3 text-body whitespace-pre-line text-foreground">{card.goal}</p>
    </section>
  );
}

/** A sentence's ink by its tone: what waits on the reader in full ink, a near limit amber. */
const NOTICE_INK: Readonly<Record<CrewRunTone, string>> = {
  quiet: "text-muted-foreground",
  busy: "text-muted-foreground",
  waiting: "text-foreground",
  failed: "text-status-failed-text",
  ok: "text-muted-foreground",
  held: "text-foreground",
  near: "text-status-attention-text",
};

/**
 * The one line under the line-up (`crewRunNotice`); a stopped run's piece that waits on the reader
 * says first when the run stopped.
 */
function Notice({
  card,
  endedAt,
}: {
  readonly card: CrewRunCard;
  readonly endedAt: string | null;
}) {
  const notice = crewRunNotice(card);
  if (notice === null) return null;
  const over = card.phase === "stopped" || card.phase === "ended";
  const when =
    over && card.standing !== null
      ? `${card.standing}${endedAt === null ? "" : ` ${endedAt}`}. `
      : "";
  return (
    <p className={cn("line-clamp-3 min-w-0 text-body", NOTICE_INK[notice.tone])}>
      {when}
      {notice.words}
    </p>
  );
}

/** A run that ended at `at`: today its time, earlier its day. */
function endedWhen(at: string | null, nowMs: number): string | null {
  if (at === null) return null;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  return date.toDateString() === new Date(nowMs).toDateString()
    ? formatShortTimestamp(at, "locale")
    : DAY.format(date);
}

const DAY = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** The press's look: the card's one primary press in ink, every other quiet. */
function Press({
  press,
  onPress,
}: {
  readonly press: CrewRunPress;
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            className="@max-md:flex-1"
            disabled={press.disabled}
            onClick={(event) => onPress(press, event.currentTarget)}
            size="md"
            variant={press.variant === "primary" ? "primary" : "ghost"}
          />
        }
      >
        {press.label}
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{press.does}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A question of the crew's answered on its card, as every Mate's question card answers: a press per
 * choice its asker offers, numbered, then a field for the reader's own words, which Enter sends.
 */
function Reply({
  reply,
  disabled,
  onAnswer,
}: {
  readonly reply: CrewRunReply;
  readonly disabled: boolean;
  readonly onAnswer: (reply: CrewRunReply, text: string) => void;
}) {
  const [text, setText] = useState("");
  const answer = text.trim();
  return (
    <div className="grid w-full min-w-0 gap-1.5">
      {reply.choices.map((choice, index) => (
        <Button
          className="justify-start"
          disabled={disabled}
          key={choice}
          onClick={() => onAnswer(reply, choice)}
          size="md"
          variant="secondary"
        >
          <Kbd>{String(index + 1)}</Kbd>
          {choice}
        </Button>
      ))}
      <form
        className="flex min-w-0 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (answer.length === 0) return;
          onAnswer(reply, answer);
          setText("");
        }}
      >
        <span className="flex min-w-0 flex-1">
          <Input
            aria-label={CREW_PROCESS_WORDS.answerField}
            disabled={disabled}
            onChange={(event) => setText(event.target.value)}
            placeholder={
              reply.choices.length === 0
                ? CREW_PROCESS_WORDS.answerField
                : CREW_CARD_WORDS.somethingElse
            }
            value={text}
          />
        </span>
        {answer.length === 0 ? null : (
          <Button disabled={disabled} size="md" type="submit">
            {NEED_WORDS.answer}
          </Button>
        )}
      </form>
    </div>
  );
}

/** The quiet ways on, behind one mark at the card's end (`ConversationCard`'s `more`). */
function More({
  menu,
  onMenu,
}: {
  readonly menu: ReadonlyArray<CrewRunMenuItem>;
  readonly onMenu: (item: CrewRunMenuItem) => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label="More for this run" size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        {menu.map((item) => (
          <MenuItem key={item.label} onClick={() => onMenu(item)}>
            {item.label}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** The card's words its parts own. */
const CREW_CARD_WORDS = {
  notStarted: "Not started",
  somethingElse: "Something else…",
  open: "Open the run",
  fold: "Fold the run",
} as const;

/** A task's glyph, leading the card as it leads every task's card. */
const TaskGlyph = () => <SquareKanbanIcon />;

export interface CrewRunCardActions {
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
  /** Sends a question's answer: one of its choices, or the reader's words. */
  readonly onAnswer: (reply: CrewRunReply, text: string) => void;
  readonly onMenu: (item: CrewRunMenuItem) => void;
  /** A piece's row: its review where it waits for this reader's, else the Crew tab. */
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** The title's press: the Crew tab; absent where it cannot open here. */
  readonly onOpen: (() => void) | undefined;
  /** Each crewmate's face and chat, for a run only its report tells and Ask … to change it. */
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
}

/**
 * The crew's card for its task: a task's glyph and the task's title; under it the crew on one
 * line — its name, its seats each captioned once before its faces — and at the line's end the one
 * meter, pieces done of pieces planned, which opens the pieces and what the run used; then one
 * line where words add something (what waits on the reader, a limit it nears) and the reader's
 * presses. A run that ended with nothing left for the reader is one row where it happened: how far
 * it got, the Draft it went into, when it ended; opened, the same card.
 */
export function CrewRunCardView({
  title,
  card,
  line,
  unfolded = false,
  refused = null,
  endedAt = null,
  onPress,
  onAnswer,
  onMenu,
  onPiece,
  onOpen,
  faces,
  onOpenChat,
}: CrewRunCardActions & {
  readonly title: string;
  readonly card: CrewRunCard;
  /** On a proposal's quiet row, after its limits: the Board task it is for, where it builds. */
  readonly line?: ReactNode;
  /** The fold open from the first frame: a harness's look at it. */
  readonly unfolded?: boolean | undefined;
  /** Why the reader's last press did not take, until the next one. */
  readonly refused?: string | null | undefined;
  /** When the run ended, as its report came; `null` before the report. */
  readonly endedAt?: string | null | undefined;
}) {
  // A hand's choice stands; until one, the pieces stand open where the plan's Accept is for them.
  const [own, setOwn] = useState<boolean | null>(unfolded ? true : null);
  const open = own ?? card.unfolds;
  const nowMs = useNowMs(false);
  const when = endedWhen(endedAt, nowMs);
  // Ask … to change it opens that crewmate's conversation, where it has one here.
  const chatOf = (handle: string) => faces.find((face) => face.handle === handle)?.chat ?? null;
  const pressed = (press: CrewRunPress, from: HTMLElement) => {
    if (press.kind !== "chat") return onPress(press, from);
    const chat = chatOf(press.handle);
    if (chat !== null) onOpenChat?.(chat);
  };
  const shown = (press: CrewRunPress | null) =>
    press === null ||
    (press.kind === "chat" && (onOpenChat === undefined || chatOf(press.handle) === null))
      ? null
      : press;
  const press = shown(card.press);
  const beside = shown(card.beside);
  if (card.row && !open)
    return (
      <EndedRow
        card={card}
        onOpen={() => setOwn(true)}
        onPress={onPress}
        title={title}
        when={when}
      />
    );
  const holds = card.fold !== null && card.fold !== "crew";
  return (
    <ConversationCard
      end={
        card.reply !== null ? (
          <Reply disabled={card.press?.disabled === true} onAnswer={onAnswer} reply={card.reply} />
        ) : press === null && beside === null ? null : (
          <>
            {press === null ? null : <Press onPress={pressed} press={press} />}
            {beside === null ? null : <Press onPress={pressed} press={beside} />}
          </>
        )
      }
      lines={
        <div className="flex min-h-6 min-w-0 items-center gap-2">
          <LineUp card={card} />
          <span className="min-w-0 flex-1" />
          <LineEnd card={card} onFold={holds ? () => setOwn(!open) : null} open={open} />
        </div>
      }
      mark={<TaskGlyph />}
      marks={{ role: "group", "aria-label": title }}
      onGround={onOpen}
      title={
        onOpen === undefined ? (
          title
        ) : (
          <InlineButton onClick={onOpen} tone="plain">
            {title}
          </InlineButton>
        )
      }
      more={card.menu.length === 0 ? undefined : <More menu={card.menu} onMenu={onMenu} />}
      told={false}
    >
      <Notice card={card} endedAt={when} />
      <Terms card={card} line={line} />
      <Goal card={card} />
      {card.watch === null ? null : (
        <Text render={<p />} variant="note">
          {card.watch}
        </Text>
      )}
      {holds ? (
        <CrewFold open={open}>
          <div className="grid min-w-0 gap-1.5 border-t border-border-subtle pt-1.5">
            {card.fold === "report" && card.end !== null ? (
              <div className="pt-1">
                <CrewReportGroups end={card.end} faces={faces} onOpenChat={onOpenChat} />
              </div>
            ) : (
              <PieceList card={card} onPiece={onPiece} />
            )}
            <Used card={card} />
          </div>
        </CrewFold>
      ) : null}
      {refused === null ? null : <Failure cause={refused} role="alert" size="line" />}
    </ConversationCard>
  );
}

/**
 * A run that ended with nothing left for the reader, folded to one row where it happened: the
 * task's glyph and title, how far it got, the Draft it went into (a press to its change), and
 * when it ended; its chevron opens the card.
 */
function EndedRow({
  card,
  title,
  when,
  onOpen,
  onPress,
}: {
  readonly card: CrewRunCard;
  readonly title: string;
  readonly when: string | null;
  readonly onOpen: () => void;
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
}) {
  const ended = card.standing ?? card.end?.verdict ?? card.phaseWords;
  return (
    <Card data-crew-run="row" variant="default">
      <div className="flex min-h-12 min-w-0 items-center gap-3 px-3 py-2 sm:px-4">
        <span aria-hidden="true" className="flex shrink-0 text-muted-foreground [&_svg]:size-4">
          <TaskGlyph />
        </span>
        <Text className="min-w-0 flex-1" truncate variant="heading">
          {title}
        </Text>
        {card.meter === null ? null : (
          <PiecesMeter
            meter={card.meter}
            words={`${String(card.meter.done)} of ${String(card.meter.total)}`}
          />
        )}
        {card.draft === null ? null : (
          <Button
            aria-label={`Draft #${String(card.draft)}`}
            onClick={(event) =>
              onPress(
                {
                  kind: "changes",
                  draft: { number: card.draft! },
                  label: "",
                  does: "",
                  variant: "secondary",
                  disabled: false,
                },
                event.currentTarget,
              )
            }
            variant="bare"
          >
            <NumberChip number={card.draft} />
          </Button>
        )}
        {ended === null ? null : (
          <Text className="shrink-0 whitespace-nowrap" variant="note">
            <span className="text-foreground">{when === null ? ended : `${ended} ${when}`}</span>
          </Text>
        )}
        <Button aria-label={CREW_CARD_WORDS.open} onClick={onOpen} size="icon-sm" variant="ghost">
          <ChevronDownIcon />
        </Button>
      </div>
    </Card>
  );
}

/**
 * What a card's press starts: the card, its conversation and Draft, what goes first through the
 * dialog's own presses (the proposal's goal saved as the brief), and what Start tells the crew once
 * its run is on.
 */
export type CrewRunCardStart = NonNullable<CrewRunDialogAsk["card"]> & {
  readonly after: CrewRunDialogAsk["after"];
};

/** What a surface's Start and Finish name: the card and its Draft, and what follows Start. */
interface CrewRunSurfaceStart {
  readonly card: NonNullable<CrewRunDialogAsk["card"]>;
  readonly after: CrewRunDialogAsk["after"];
}

/** A crew run's answer, read for one surface, with its presses wired and its dialog to mount. */
interface CrewRunSurface {
  readonly card: CrewRunCard | null;
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
  readonly onAnswer: (reply: CrewRunReply, text: string) => void;
  /** Why the last command did not take, until the next one. */
  readonly refused: string | null;
  readonly onMenu: (item: CrewRunMenuItem) => void;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** The Crew tab; absent where it cannot open here. */
  readonly onOpen: (() => void) | undefined;
  /** This reader may run the crew: a press on it is theirs. */
  readonly acts: boolean;
  readonly dialog: ReactNode;
}

/**
 * A crew run read off the Mate's crew, for its card or for the conversation's header, with its
 * presses wired: its head the Crew tab, a piece's review, the crew's commands, the run dialog. `ask`: the
 * card's, or `null` for the crew's current run. `start`: what Start and Finish name; `null` names
 * the card the current run names, where it names one.
 */
function useCrewRunSurface({
  environmentId,
  crewId = "",
  threadRef,
  ask,
  start,
  opensTab,
  derive,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  readonly threadRef: ScopedThreadRef | null;
  readonly ask: string | null;
  readonly start: CrewRunSurfaceStart | null;
  readonly opensTab: boolean;
  readonly derive: (input: CrewRunNowInput) => CrewRunCard | null;
}): CrewRunSurface {
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const mateName = mate?.name ?? MATE_WORD;
  const { snapshot, view, current } = useCrew(environmentId, crewId);
  // The crew the feed answered for (by default the one at work): every press names it, since the
  // Mate takes a press that names no crew for its first.
  const shownCrewId = snapshot?.crewId ?? crewId;
  const access = useCrewAccess(environmentId, snapshot);
  const commands = useCrewCommand(environmentId, undefined, shownCrewId);
  const cost = useCrewMeter(environmentId, snapshot);
  const openReview = useOpenReview();
  const appId = useMateAppId(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const project = useEnvironmentProjectRef(environmentId);
  const people = useHqProjectPerson(project?.projectId ?? "");
  const owner = zeropsMateOwnerOf(people?.owner, viewerSubject);
  const [dialog, setDialog] = useState<CrewRunDialogAsk | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const addPorts = useCrewAddPorts(environmentId, shownCrewId, mate?.projectId, threadRef);
  const send = (command: CrewCommand) => {
    setRefused(null);
    void commands.send(command).then((result) => {
      if (result === null) setRefused(crewPressFailedWords(commands.lastFailure()));
    });
  };
  const run = snapshot?.run ?? null;
  // The run's clock and how long a wait stood move on, by the minute, while the run works.
  const ownRun = crewRunOfCard(run, ask);
  const nowMs = useNowMs(ownRun !== null && crewRunPhase(ownRun) === "running");
  const workingKey =
    view?.crewmates
      .filter((row) => row.working)
      .map((row) => row.crewmate.handle)
      .join("\n") ?? "";
  const working = useMemo(
    () => new Set(workingKey === "" ? [] : workingKey.split("\n")),
    [workingKey],
  );
  const [share] = useState(crewRunCardSharer);
  const lock = access.reach({ kind: "crew" });
  // Stop is every member's, as the Crew tab's head offers it; a colleague reading along has none.
  const stops = crewModePressLock("stop", run, access) === null && !access.reading;
  const viewer: CrewRunViewer =
    lock === null || access.reading
      ? { kind: "runs" }
      : {
          kind: "reads",
          lock: lock.ownership,
          owner: owner === undefined || owner.isViewer ? null : owner.name,
        };
  const card = share(
    derive({
      crew: snapshot,
      working,
      mateName,
      viewer,
      ready: current && !access.reading,
      stops,
      meter: cost.meter,
      plan: cost.plan,
      nowMs,
      opensChanges: appId !== null,
    }),
  );
  const openTab = () => {
    if (threadRef !== null) openCrewTab(threadRef);
  };
  // Finish on the crew's current run names the card that run named, so that card follows it.
  const named: CrewRunSurfaceStart | null =
    start ??
    (run?.ask === undefined || run.from === undefined
      ? null
      : {
          card: {
            key: run.ask,
            from: run.from,
            ...(run.draft === undefined ? {} : { draft: { number: run.draft.number } }),
            before: async () => true,
          },
          after: null,
        });
  const act = (press: CrewRunPressAction, from: HTMLElement | null) => {
    switch (press.kind) {
      case "start":
        setDialog(
          named === null
            ? { mode: "start", after: null }
            : { mode: "start", after: named.after, card: named.card },
        );
        return;
      case "finish":
        // A new run on what is left, naming the card, so the card follows it.
        setDialog(
          named === null
            ? { mode: "start", after: null }
            : {
                mode: "start",
                after: null,
                card: {
                  key: named.card.key,
                  from: named.card.from,
                  ...(run?.draft === undefined ? {} : { draft: { number: run.draft.number } }),
                  before: async () => true,
                },
              },
        );
        return;
      case "goOn":
        setDialog({ mode: "resume", after: null });
        return;
      case "review":
        openReview(
          { kind: "crew-task", environmentId, crewId: shownCrewId, taskId: press.taskId },
          { from },
        );
        return;
      case "changes":
        if (appId !== null)
          openReview(
            {
              kind: "change",
              groupId: appId,
              number: press.draft.number,
            },
            { from },
          );
        return;
      case "command":
        send(press.command);
        return;
      case "addPorts":
        // One press: the Mate reserves a port, and the ask to declare it is written here.
        setRefused(null);
        void addPorts(press.host).then(setRefused);
        return;
    }
  };
  return {
    card,
    acts: viewer.kind === "runs",
    onOpen: opensTab && threadRef !== null ? openTab : undefined,
    onPress: act,
    onAnswer: (reply, text) =>
      send({ _tag: "answer", handle: reply.handle, taskId: reply.taskId, text }),
    refused,
    onMenu: (item) => act(item.action, null),
    onPiece: (piece, from) => {
      if (piece.opens !== null)
        openReview(
          { kind: "crew-task", environmentId, crewId: shownCrewId, taskId: piece.opens.taskId },
          { from },
        );
    },
    dialog: (
      <CrewRunDialog
        ask={dialog}
        current={current}
        environmentId={environmentId}
        hasLead={view?.lead != null}
        mateName={mateName}
        onClose={() => setDialog(null)}
        onDone={(after) => {
          if (after !== null) void commands.send(after);
        }}
        snapshot={snapshot}
      />
    ),
  };
}

/**
 * The card of a crew run in a conversation, read off the Mate's crew, with its presses wired and
 * the run dialog mounted beside the card as `dialog`. `proposal`: the run the card proposes, or
 * `null` for a card that draws only a run its own press started. `start`: what Start begins, for a
 * card that may start a run.
 */
export function useCrewRunCard({
  threadRef,
  ask,
  proposal,
  draftClosed,
  start,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly ask: string;
  readonly proposal: { readonly why: string | null; readonly goal: string } | null;
  readonly draftClosed: boolean;
  readonly start: CrewRunCardStart;
}): CrewRunCardActions & {
  readonly card: CrewRunCard | null;
  readonly refused: string | null;
  /** When its run ended, as its report came; `null` before one. */
  readonly endedAt: string | null;
  readonly dialog: ReactNode;
} {
  const ended = use(TimelineCrewEndsCtx).get(ask) ?? null;
  const report = ended?.receipt ?? null;
  const { faces, onOpenChat } = useCrewReportFaces(threadRef.environmentId, threadRef);
  const { after, ...card } = start;
  const surface = useCrewRunSurface({
    environmentId: threadRef.environmentId,
    threadRef,
    ask,
    start: { card, after },
    opensTab: usePanelDraws({ kind: "crew" }),
    derive: (input) => crewRunCard({ ...input, key: ask, proposal, report, draftClosed }),
  });
  return { ...surface, faces, onOpenChat, endedAt: ended?.at ?? null };
}

/**
 * The crew's current run, whichever card named it, as the conversation's header reads it
 * (`crewRunNow`), with the same presses as its card; `null` card while the crew has no run.
 */
export function useCrewRunNow({
  environmentId,
  crewId,
  threadRef,
  opensTab,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  /** The conversation on screen, whose Crew tab a press opens; `null` for one being started. */
  readonly threadRef: ScopedThreadRef | null;
  readonly opensTab: boolean;
}): CrewRunSurface {
  return useCrewRunSurface({
    environmentId,
    ...(crewId === undefined ? {} : { crewId }),
    threadRef,
    ask: null,
    start: null,
    opensTab,
    derive: crewRunNow,
  });
}
