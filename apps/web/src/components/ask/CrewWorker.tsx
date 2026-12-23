/**
 * The crew on a task's lifecycle card (`ChangeCard`), as `crewOnCard` says it. Proposed, the crew
 * as a crew is drawn everywhere: its name, with Edit crew at the line's end, and its line-up at 44
 * (a face opens that crewmate's job under it). Once the task is the crew's, its one line: its name,
 * its seats each captioned once before its faces, a ring on whoever works, the reader's mark on
 * their own seat while something waits on them, and at the line's end the meter, pieces done of
 * pieces planned, which opens every piece. While something of it waits on the reader, their part
 * stands right under that line, before the pieces, as one block in the attention wash
 * (`CrewTurn`): their move, or why the crew stands, then their answer's field and its presses.
 * Otherwise, under the pieces, only what the crew leads the card with: one line of words (a limit
 * it nears comes up there, alone), what this task may use while it is proposed, and the crew's
 * presses. Each part draws its answer and decides nothing; what a press does is the caller's.
 */
import {
  crewLineUp,
  type CrewLineUpReader,
  type CrewLineUpSeat,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CREW_TASK_WORDS, CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "~/lib/utils";
import { AnimatedHeight } from "../AnimatedHeight";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { Button, InlineButton } from "../ui/button";
import { OpensSign } from "../ui/opens";
import { Card } from "../ui/card";
import { Dot } from "../ui/dot";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Spinner } from "../ui/spinner";
import { PASSED_STOP, StopGlyph, WaitsOnYou } from "../ui/stops";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewFace } from "../zerops/crew/CrewFace";
import { PieceClock } from "../zerops/crew/PieceClock";
import { RunsOnMark } from "../zerops/crew/RunsOnMark";
import { CrewLineUp, MateFace, PersonAvatar } from "../zerops/primitives";
import type { CrewCardJob } from "./crewCard.logic";
import {
  type CrewCardActions,
  type CrewCardPress,
  type CrewCardReply,
  type CrewOnCard,
  crewHoldsPieces,
} from "./crewOnCard.logic";
import { CrewFold, CrewReportGroups } from "./CrewReport";
import {
  crewPieceShelves,
  type CrewRunPiece,
  type CrewRunSeatFace,
  type CrewRunTone,
} from "./crewRunCard.logic";
import { PiecesMeter } from "./EndedRunRow";

/**
 * One crewmate on the crew's line (`CrewFace`): its name and what it is at on hover and focus;
 * with a press, one that opens it as the app bar's crews do, lit on the item's hover ground.
 */
function SeatFace({
  face,
  press,
}: {
  readonly face: CrewRunSeatFace;
  /** Where it opens it; `null`, it is no press. */
  readonly press: (() => void) | null;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          press === null ? (
            <span aria-label={face.words} className="relative flex shrink-0" role="img" />
          ) : (
            <Button
              aria-label={face.words}
              className="group/face relative flex shrink-0"
              onClick={press}
              shape="round"
              variant="bare"
            />
          )
        }
      >
        {press === null ? null : (
          <span
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full transition-colors duration-150 ease-out pointer-fine:group-hover/face:bg-item-hover"
          />
        )}
        <CrewFace corner={face.corner} tint={face.tint} />
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{face.words}</TooltipPopup>
    </Tooltip>
  );
}

/** The reader in their seat: their avatar, wearing their mark while the task waits on them. */
function ReaderSeat({ you }: { readonly you: CrewLineUpReader }) {
  const avatar = <PersonAvatar name={you.name} picture={you.picture ?? null} size={20} />;
  return you.waits === true ? <WaitsOnYou>{avatar}</WaitsOnYou> : avatar;
}

/** "2 of 5": the meter's figures. */
const meterWords = (done: number, total: number): string => `${String(done)} of ${String(total)}`;

/**
 * The crew's one line: who does the task, who of them works, and how far its pieces are. A face
 * opens that crewmate as the app bar's crews do; the meter opens the pieces where there are any.
 */
export function CrewLine({
  crew,
  open,
  onFold,
  faceOpens,
  named = true,
}: {
  readonly crew: CrewOnCard;
  readonly open: boolean;
  /** Its name leads the line; off where a row beside it already says it (the Draft's sheet). */
  readonly named?: boolean | undefined;
  /** A crewmate's face (`CrewCardActions.faceOpens`); absent, its faces are not presses. */
  readonly faceOpens?: CrewCardActions["faceOpens"];
  /** Opens and closes the pieces; `null` where the line holds none. */
  readonly onFold: (() => void) | null;
}) {
  const { end } = crew;
  const meter =
    end?.kind === "meter" ? (
      <PiecesMeter meter={end.meter} words={meterWords(end.meter.done, end.meter.total)} />
    ) : null;
  const reviews = crew.seats.some((seat) => seat.kind === "reader");
  return (
    <div className="@container flex min-h-6 w-full min-w-0 items-center gap-2" data-crew-line="">
      {/* One line at any width: the crew's name gives way whole, never cut to a letter (it wraps
          past the line's one row, out of sight, beside an empty first item), and on a narrow card
          its room with it, so the row starts at the card's edge; on a phone the seats'
          captions do too and the name follows the faces, so the row starts at the card's edge and
          every face stays: the lead, the builders, who reviews. */}
      <span className="-m-1.5 flex min-w-0 items-center gap-x-4 overflow-hidden p-1.5">
        {named ? (
          <span
            className="flex h-5 min-w-0 flex-wrap items-center overflow-hidden @max-lg:hidden @max-sm:order-last @max-sm:flex"
            data-crew-name=""
          >
            <span aria-hidden="true" className="h-5 w-0" />
            <Text className="whitespace-nowrap" variant="label">
              {crew.name}
            </Text>
          </span>
        ) : null}
        {crew.seats.map((seat) => (
          <span className="flex shrink-0 items-center gap-2" key={seat.kind}>
            <Text className="@max-sm:hidden" variant="note">
              {seat.caption}
            </Text>
            {seat.faces.map((face) => (
              <SeatFace face={face} key={face.handle} press={faceOpens?.(face.handle) ?? null} />
            ))}
          </span>
        ))}
        {crew.you === null ? null : (
          // Beside the crew's own reviewer, the reader's face joins its Reviews, said once.
          <span className={cn("flex shrink-0 items-center gap-2", reviews && "-ms-2")}>
            {reviews ? null : (
              <Text className="@max-sm:hidden" variant="note">
                {CREW_WORDS.seats.reader}
              </Text>
            )}
            <ReaderSeat you={crew.you} />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1" />
      {end?.kind === "word" ? (
        <Text className="shrink-0" variant="note">
          {end.word}
        </Text>
      ) : meter === null ? null : onFold === null ? (
        meter
      ) : (
        <CrewPiecesFold onFold={onFold} open={open}>
          {meter}
        </CrewPiecesFold>
      )}
    </div>
  );
}

/** The press that opens and closes a crew's pieces: what it shows of them, then the chevron. */
export function CrewPiecesFold({
  open,
  onFold,
  children,
}: {
  readonly open: boolean;
  readonly onFold: () => void;
  readonly children: ReactNode;
}) {
  return (
    <InlineButton
      aria-expanded={open}
      aria-label={open ? CREW_TASK_WORDS.hidePieces : CREW_TASK_WORDS.showPieces}
      onClick={onFold}
      tone="plain"
    >
      {children}
      <ChevronDownIcon
        aria-hidden="true"
        className={cn(
          "size-3.5 text-muted-foreground transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
          open && "rotate-180",
        )}
      />
    </InlineButton>
  );
}

/** A crewmate's job, opened under the line-up: its words, then what it runs on. */
function JobOpen({ job }: { readonly job: CrewCardJob }) {
  const Mark = job.driver === undefined ? undefined : PROVIDER_ICON_BY_PROVIDER[job.driver];
  return (
    <div className="pt-3">
      <Card size="sm" variant="well">
        <p className="text-body leading-5.5 whitespace-pre-line text-foreground">{job.text}</p>
        <Text className="flex min-w-0 items-center gap-1.5" render={<p />} variant="remark">
          {Mark === undefined ? null : <Mark aria-hidden="true" className="size-3.5 shrink-0" />}
          {job.runsOn}
        </Text>
      </Card>
    </div>
  );
}

/**
 * The crew as a crew is drawn everywhere: its name, then its line-up at 44. On a card that
 * proposes it, a face opens that crewmate's job under the line-up, one at a time; in the task's
 * side panel it is the crew at work, each face at what it is at (`seats`, `you`), opening that
 * crewmate as the app bar's crews do (`faceOpens`).
 */
export function CrewProposed({
  crew,
  seats,
  you,
  faceOpens,
}: {
  readonly crew: CrewOnCard;
  /** The crew at work, in place of the one proposed: the side panel's. */
  readonly seats?: ReadonlyArray<CrewLineUpSeat>;
  readonly you?: CrewLineUpReader | null;
  /** A face of the crew at work (`CrewCardActions.faceOpens`). */
  readonly faceOpens?: CrewCardActions["faceOpens"];
}) {
  const [opened, setOpened] = useState<string | null>(null);
  const { lineUp } = crew;
  const jobs = seats === undefined ? (lineUp?.jobs ?? null) : null;
  const job = jobs === null || opened === null ? null : (jobs.get(opened) ?? null);
  return (
    <div className="grid min-w-0 gap-2.5" data-crew-proposed="">
      <Text render={<h4 />} truncate variant="heading">
        {crew.name}
      </Text>
      <div className="grid min-w-0">
        <CrewLineUp
          lineUp={crewLineUp({
            seats: seats ?? lineUp?.seats ?? [],
            you: you === undefined ? (lineUp?.you ?? null) : you,
            editing: false,
            size: 44,
            open: job === null ? null : opened,
          })}
          onFace={
            jobs !== null
              ? (handle) => setOpened(opened === handle ? null : handle)
              : faceOpens === undefined
                ? undefined
                : (handle) => faceOpens(handle)?.()
          }
          pressable={
            jobs === null && faceOpens !== undefined
              ? (handle) => faceOpens(handle) !== null
              : undefined
          }
        />
        <AnimatedHeight>{job === null ? null : <JobOpen job={job} />}</AnimatedHeight>
      </div>
    </div>
  );
}

/** A sentence's ink by its tone: a near limit amber, what broke red, the rest quiet. */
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
 * Whether the crew's words have anything to say outside the reader's part (`CrewTurn`), which
 * holds how the run ended and what waits while something waits on them.
 */
export const crewHasWords = (crew: CrewOnCard): boolean =>
  crew.notes.length > 0 || (!crew.waits && (crew.over !== null || crew.notice !== null));

/**
 * How its run ended, behind the struck glyph a task nobody has wears; a run that finished wears
 * the passed one, since its stretch is done, never struck as though it stopped.
 */
function CrewOver({ over, finished }: { readonly over: string; readonly finished: boolean }) {
  return (
    <Text
      className="flex min-w-0 items-center gap-1.5"
      data-crew-over=""
      render={<p />}
      variant="remark"
    >
      {finished ? (
        <StopGlyph label={over} stop={PASSED_STOP} tone="muted" />
      ) : (
        <StopGlyph ended label={over} stop={0} />
      )}
      <span className="min-w-0 truncate">{over}</span>
    </Text>
  );
}

/**
 * The crew's words: how its run ended; its one line where words add something; and under it what
 * the card says quietly. While something waits on the reader, how it ended and what waits stand
 * with their part (`CrewTurn`), never here.
 */
export function CrewWords({ crew }: { readonly crew: CrewOnCard }) {
  if (!crewHasWords(crew)) return null;
  const { over, notice } = crew.waits ? { over: null, notice: null } : crew;
  return (
    <div className="grid min-w-0 gap-1">
      {over === null ? null : <CrewOver finished={crew.finished} over={over} />}
      {notice === null ? null : (
        <p
          className={cn("line-clamp-3 min-w-0 text-body", NOTICE_INK[notice.tone])}
          data-crew-notice={notice.tone}
        >
          {notice.words}
        </p>
      )}
      {crew.notes.map((note) => (
        <Text key={note} render={<p />} variant="note">
          {note}
        </Text>
      ))}
    </div>
  );
}

/** A piece's state word, by its tone: waits on the reader amber, broke red. */
const PLACE_INK: Readonly<Record<NonNullable<CrewRunPiece["tone"]>, string>> = {
  attention: "font-medium text-status-attention-text",
  failed: "text-status-failed-text",
  busy: "",
  off: "",
};

/**
 * A piece's mark: building turns, built stands at Pull request (the reader's mark on it where its next
 * step is theirs), done ticks, dropped crosses, the rest a hollow ring.
 */
function PieceMark({ piece }: { readonly piece: CrewRunPiece }) {
  if (piece.tone === "busy") return <Spinner size="xs" tone="busy" />;
  if (piece.built && piece.tone !== "failed")
    return <StopGlyph label={piece.place} stop={2} waits={piece.tone === "attention"} />;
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

/** A piece whose mark says it all: finished, being built or only planned. */
const markSaysIt = (piece: CrewRunPiece): boolean =>
  piece.done || piece.dropped || piece.tone === "busy" || (piece.tone === null && !piece.built);

/**
 * The list's columns: the mark, the title with all the room, a word where one is due, whose it is
 * (its agent's mark, its face, its name) and its time. The narrower the list, the more of that room
 * goes to the title: the name first, whose face says it, then the time.
 */
const PIECE_GRID =
  "grid w-full min-w-0 grid-cols-[1.25rem_minmax(0,1fr)_auto_6.5rem_3rem_1rem] items-start gap-x-2.5 text-start @max-lg:grid-cols-[1.25rem_minmax(0,1fr)_auto_2.25rem_3rem_1rem] @max-sm:grid-cols-[1.25rem_minmax(0,1fr)_auto_2.25rem_1rem]";
/** All but the title stand on its first line. */
const PIECE_CELL = "flex h-8 min-w-0 items-center";
/** A row's lit ground, 8 px past its words on both sides. */
const PIECE_GROUND =
  "-mx-2 w-[calc(100%+1rem)] rounded-control px-2 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/piece:bg-item-hover";

/**
 * One piece as a row: its mark, its title, where it stands in a word where its mark does not say
 * it, and its builder's face and name; a press where it opens something. What it waits for stands
 * under a row that opens nothing, unless the card's own line says it (`said`). A stopped piece
 * holds its reason and its press here while the list is open (`stop`).
 */
function PieceLine({
  piece,
  builder,
  press,
  said,
  stop,
  onPress,
}: {
  readonly piece: CrewRunPiece;
  readonly builder: CrewOnCard["roster"][number] | undefined;
  readonly press: ((from: HTMLElement) => void) | null;
  readonly said: boolean;
  readonly stop: CrewCardPress | undefined;
  readonly onPress: CrewCardActions["onPress"];
}) {
  const over = piece.done || piece.dropped;
  const why =
    stop !== undefined
      ? (piece.words ?? stop.about ?? null)
      : press === null && !said && !over
        ? piece.words
        : null;
  const named = [piece.title, builder?.name, piece.words].filter(Boolean).join(" · ");
  const body = (
    <>
      <span className={cn(PIECE_CELL, "justify-center")}>
        <PieceMark piece={piece} />
      </span>
      <span className="min-w-0 py-1.5">
        <span
          className={cn(
            "line-clamp-2 text-body leading-5 text-foreground",
            piece.dropped && "text-muted-foreground line-through",
          )}
        >
          {piece.title}
        </span>
      </span>
      <span
        className={cn(
          PIECE_CELL,
          "text-caption whitespace-nowrap text-muted-foreground",
          piece.tone === null ? undefined : PLACE_INK[piece.tone],
        )}
      >
        {markSaysIt(piece) ? null : piece.place}
      </span>
      <Text className={PIECE_CELL} render={<span />} variant="note">
        {builder === undefined ? null : (
          <>
            {/* What its crewmate runs on now: nothing of what built a finished piece. */}
            {piece.done || piece.dropped || builder.runsOn === undefined ? (
              <span className="size-4 shrink-0" />
            ) : (
              <RunsOnMark runsOn={builder.runsOn} />
            )}
            <span className="ms-1 flex shrink-0">
              <MateFace size={16} state={piece.busy ? "working" : "idle"} tint={builder.tint} />
            </span>
            <span className="ms-1.5 truncate @max-lg:hidden">{builder.name}</span>
          </>
        )}
      </Text>
      <Text
        className={cn(PIECE_CELL, "justify-end whitespace-nowrap @max-sm:hidden")}
        render={<span />}
        variant="meta"
      >
        {piece.time === null ? null : <PieceClock time={piece.time} />}
      </Text>
      {press === null ? null : (
        <span className={PIECE_CELL}>
          <OpensSign />
        </span>
      )}
    </>
  );
  const line = (
    <Tooltip disabled={piece.words === null || why !== null}>
      <TooltipTrigger
        render={
          press === null ? (
            <div className={PIECE_GRID} />
          ) : (
            <Button
              aria-label={named}
              className="group/piece flex w-full"
              onClick={(event) => press(event.currentTarget)}
              variant="bare"
            />
          )
        }
      >
        {press === null ? body : <span className={cn(PIECE_GRID, PIECE_GROUND)}>{body}</span>}
      </TooltipTrigger>
      <TooltipPopup className="max-w-sm" side="top">
        {piece.words}
      </TooltipPopup>
    </Tooltip>
  );
  return (
    <div className="grid min-w-0" role="listitem">
      {line}
      {why === null ? null : (
        // Under the title, its own element: the title's two lines never cut it.
        <div
          className="grid min-w-0 items-center gap-x-4 gap-y-2 ps-7.5 pb-2 @md:grid-cols-[minmax(0,1fr)_auto]"
          data-crew-piece-why=""
        >
          <Text className="text-pretty" render={<p />} variant="note">
            {why}
          </Text>
          {stop === undefined ? null : <CrewPressButton onPress={onPress} press={stop} />}
        </div>
      )}
    </div>
  );
}

/** The presses whose reason and seat are a piece's own row while the pieces are open. */
const pressesInRows = (crew: CrewOnCard): ReadonlyMap<string, CrewCardPress> =>
  new Map(
    crew.presses.flatMap((press) =>
      press.about !== undefined && crew.pieces.some((piece) => piece.shows === press.piece)
        ? [[press.piece!, press] as const]
        : [],
    ),
  );

/** Past this many pieces a list folds what is finished, and all but its next few planned ones. */
const LONG_PLAN = 12;
/** How many planned pieces a long list shows before the rest fold; fewer rows never fold. */
const NEXT_SHOWN = 4;

/** A long list's fold: its pieces under one row of the list's own shape, which says how many. */
function PiecesFold({
  mark,
  label,
  children,
}: {
  readonly mark: ReactNode;
  readonly label: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid min-w-0" role="listitem">
      <Button
        aria-expanded={open}
        className="group/piece flex w-full"
        onClick={() => setOpen(!open)}
        variant="bare"
      >
        <span
          className={cn(
            "grid min-h-8 min-w-0 grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-2.5 text-start",
            PIECE_GROUND,
          )}
        >
          <span className="flex w-5 justify-center">{mark}</span>
          <Text render={<span />} truncate variant="description">
            {label}
          </Text>
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 text-muted-foreground transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </span>
      </Button>
      <CrewFold open={open}>
        <div className="grid min-w-0" role="list">
          {children}
        </div>
      </CrewFold>
    </div>
  );
}

/**
 * The plan's pieces as rows: what is under way or waits on someone, then what is planned, then what
 * is finished (`crewPieceShelves`), so what is happening now is read first with no press. A long
 * plan folds its finished pieces and its later planned ones to a row each. A row opens its review
 * where it waits for the reader's, else the conversation of whom it is about, by the door its face
 * on the crew's line opens (`faceOpens`).
 */
export function CrewPieceList({
  crew,
  actions: { onPiece, onPress, faceOpens },
}: {
  readonly crew: CrewOnCard;
  readonly actions: Pick<CrewCardActions, "onPiece" | "onPress" | "faceOpens">;
}) {
  const stops = pressesInRows(crew);
  const piecePress = (piece: CrewRunPiece): ((from: HTMLElement) => void) | null => {
    if (piece.opens !== null) return (from) => onPiece(piece, from);
    const opens = faceOpens?.(piece.who) ?? null;
    return opens === null ? null : () => opens();
  };
  const rows = (pieces: ReadonlyArray<CrewRunPiece>) =>
    pieces.map((piece) => (
      <PieceLine
        builder={crew.roster.find((face) => face.handle === piece.who)}
        key={piece.id}
        onPress={onPress}
        piece={piece}
        press={piecePress(piece)}
        said={crew.waits && crew.noticeOf === piece.shows}
        stop={stops.get(piece.shows)}
      />
    ));
  const { now, next, over } = crewPieceShelves(crew.pieces);
  // A plan nothing of which has begun is read whole: its reader is about to accept it.
  const long = crew.pieces.length > LONG_PLAN && now.length + over.length > 0;
  const shown = long && next.length > NEXT_SHOWN + 1 ? NEXT_SHOWN : next.length;
  const later = next.slice(shown);
  // Its done ones are the meter's: a dropped piece, and one that closed with nothing to add, put no
  // code in.
  const left = over.filter((piece) => piece.tone === "off").length;
  return (
    // Its rows measure the list itself: the card in the chat and the side panel give it other room.
    <div className="@container grid min-w-0" role="list">
      {rows(now)}
      {rows(next.slice(0, shown))}
      {later.length === 0 ? null : (
        <PiecesFold
          label={CREW_TASK_WORDS.piecesNext(later.length)}
          mark={<Dot hollow size="md" tone="neutral" />}
        >
          {rows(later)}
        </PiecesFold>
      )}
      {!long || over.length <= NEXT_SHOWN ? (
        rows(over)
      ) : (
        <PiecesFold
          label={CREW_TASK_WORDS.piecesOver(over.length - left, left)}
          mark={<CheckIcon aria-hidden="true" className="size-3.5 text-status-ok" />}
        >
          {rows(over)}
        </PiecesFold>
      )}
    </div>
  );
}

/** The pieces behind the meter, opened in place under the crew's line. */
export function CrewPieces({
  crew,
  open,
  actions,
}: {
  readonly crew: CrewOnCard;
  readonly open: boolean;
  readonly actions: CrewCardActions;
}) {
  if (!crewHoldsPieces(crew)) return null;
  return (
    <CrewFold open={open}>
      {/* Folded it takes no room: its own air stands inside it. */}
      <div className="mt-2.5 grid min-w-0 gap-1.5 border-t border-border-subtle pt-1.5">
        {crew.pieces.length === 0 && crew.report !== null ? (
          <div className="pt-1">
            <CrewReportGroups
              end={crew.report}
              faces={actions.faces}
              onOpenChat={actions.onOpenChat}
            />
          </div>
        ) : (
          <CrewPieceList actions={actions} crew={crew} />
        )}
      </div>
    </CrewFold>
  );
}

/** A press of the crew's, its tooltip saying what it does. */
function CrewPressButton({
  press,
  onPress,
}: {
  readonly press: CrewCardPress;
  readonly onPress: CrewCardActions["onPress"];
}) {
  const button = (
    <Button
      className={press.look === "quiet" ? "@max-md:basis-full" : "@max-md:flex-1"}
      disabled={press.disabled}
      onClick={(event) => onPress(press, event.currentTarget)}
      size="md"
      variant={press.look === "quiet" ? "ghost" : press.look}
    />
  );
  return (
    <Tooltip disabled={press.does === null}>
      <TooltipTrigger render={button}>
        {press.working === undefined ? (
          press.label
        ) : (
          <>
            {press.working.cue ? <Spinner size="xs" /> : null}
            {press.working.word}
          </>
        )}
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs" side="bottom">
        {press.does}
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * What the reader writes on the card, as every Mate's question card takes it: a press per choice
 * its asker offers, numbered, then a field for their own words, which Enter sends.
 */
export function CrewReplyField({
  reply,
  onReply,
}: {
  readonly reply: CrewCardReply;
  readonly onReply: CrewCardActions["onReply"];
}) {
  const [text, setText] = useState("");
  const answer = text.trim();
  const { working } = reply;
  const held = reply.held === true;
  // An answer under way says its working word where it was given: on its choice, else on Answer.
  const onChoice = working !== undefined && reply.choices.includes(working.text);
  const busy = (shown: { readonly word: string; readonly cue: boolean }) => (
    <>
      {shown.cue ? <Spinner size="xs" /> : null}
      {shown.word}
    </>
  );
  return (
    <div className="grid w-full min-w-0 gap-1.5">
      {reply.choices.map((choice, index) => (
        <Button
          className="justify-start"
          disabled={held}
          key={choice}
          onClick={() => onReply(reply, choice)}
          size="md"
          variant="secondary"
        >
          {working !== undefined && working.text === choice ? (
            busy(working)
          ) : (
            <>
              <Kbd>{String(index + 1)}</Kbd>
              {choice}
            </>
          )}
        </Button>
      ))}
      <form
        className="flex min-w-0 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (answer.length === 0 || held) return;
          onReply(reply, answer);
          setText("");
        }}
      >
        <span className="flex min-w-0 flex-1">
          <Input
            aria-label={reply.placeholder}
            disabled={held}
            onChange={(event) => setText(event.target.value)}
            placeholder={reply.placeholder}
            value={text}
          />
        </span>
        {working !== undefined && !onChoice ? (
          <Button disabled size="md" type="submit">
            {busy(working)}
          </Button>
        ) : answer.length === 0 ? null : (
          <Button disabled={held} size="md" type="submit">
            {reply.kind === "tell" ? CREW_TASK_WORDS.tell : NEED_WORDS.answer}
          </Button>
        )}
      </form>
    </div>
  );
}

/** The ink of the reader's part: amber where it waits, red where the crew broke. */
const turnInk = (crew: CrewOnCard): string =>
  crew.failed ? "text-status-failed-text" : "text-status-attention-text";

/** The reader's part: their answer's field where the crew asks, then the crew's presses. */
export function CrewPresses({
  crew,
  actions,
  listed = false,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  /** The pieces are open: a stopped piece's reason and press stand in its row, not here. */
  readonly listed?: boolean | undefined;
}) {
  const inRows = listed ? pressesInRows(crew) : null;
  const presses = crew.presses.filter((press) => inRows?.get(press.piece ?? "") !== press);
  if (crew.reply === null && presses.length === 0) return null;
  const told = presses.filter((press) => press.about !== undefined);
  const rest = presses.filter((press) => press.about === undefined);
  return (
    <div className="grid min-w-0 gap-2.5" data-crew-presses="">
      {crew.reply === null ? null : <CrewReplyField onReply={actions.onReply} reply={crew.reply} />}
      {/* Several stopped pieces: each says why on its own row, its press beside it, under it on a phone. */}
      {told.length === 0 ? null : (
        <div className="grid min-w-0 gap-5">
          {told.map((press) => (
            <div
              className="grid min-w-0 items-center gap-x-4 gap-y-2 @md:grid-cols-[minmax(0,1fr)_auto]"
              data-crew-stop=""
              key={press.piece ?? press.label}
            >
              <p className={cn("min-w-0 text-body font-medium text-pretty", turnInk(crew))}>
                {press.about}
              </p>
              <CrewPressButton onPress={actions.onPress} press={press} />
            </div>
          ))}
        </div>
      )}
      {rest.length === 0 ? null : (
        <div className="flex flex-wrap gap-2">
          {rest.map((press) => (
            <CrewPressButton key={press.label} onPress={actions.onPress} press={press} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The reader's part of the card while something of the crew waits on them: how its run ended,
 * where it did, then one block in the attention wash (the failed wash where the crew broke), set
 * apart from everything the card only tells. The block's head is their move as the wait names it,
 * or why the crew stands; under it what the move cannot say (a crewmate's question, a lead's last
 * words), then their answer's field and the presses. `children` is what their last press said,
 * where it did not take. Where the open pieces (`listed`) say all of it, no block stands.
 */
export function CrewTurn({
  crew,
  actions,
  listed = false,
  children,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly listed?: boolean | undefined;
  readonly children?: ReactNode;
}) {
  // A line one of the presses stands beside is said there, once.
  const notice = crew.presses.some((press) => press.about === crew.notice?.words)
    ? null
    : crew.notice;
  const inRows = listed ? pressesInRows(crew).size : 0;
  const over = crew.over === null ? null : <CrewOver finished={crew.finished} over={crew.over} />;
  if (notice === null && crew.reply === null && inRows === crew.presses.length)
    return over === null && children == null ? null : (
      <div className="grid min-w-0 gap-2.5" data-crew-turn="">
        {over}
        {children}
      </div>
    );
  return (
    <div className="grid min-w-0 gap-2.5" data-crew-turn="">
      {over}
      <Card size="sm" tone={crew.failed ? "failed" : "attention"} variant="wash">
        <div className="grid min-w-0 gap-2.5">
          {notice === null ? null : (
            <div className="grid min-w-0 gap-0.5" data-crew-notice={notice.tone}>
              <p
                className={cn(
                  "line-clamp-3 min-w-0 text-body font-medium text-pretty",
                  turnInk(crew),
                )}
              >
                {notice.words}
              </p>
              {notice.about === undefined ? null : (
                <p className="line-clamp-4 min-w-0 text-body text-pretty text-foreground">
                  {notice.about}
                </p>
              )}
            </div>
          )}
          <CrewPresses actions={actions} crew={crew} listed={listed} />
          {children}
        </div>
      </Card>
    </div>
  );
}
