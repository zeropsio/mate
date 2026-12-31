/**
 * The crew on a task's lifecycle card (`ChangeCard`), as `crewOnCard` says it. Proposed, the crew
 * as a crew is drawn everywhere: its name, with Edit crew at the line's end, and its line-up at 44
 * (a face opens that crewmate's job under it), which stays while the crew sets up and its lead
 * plans. Once it has a plan, its one line: its name,
 * its seats each captioned once before its faces, a ring on whoever works, the reader's mark on
 * their own seat while something waits on them, and at the line's end the meter, how far its
 * pieces are (`crewFarWords`), which opens every piece. While something of it waits on the reader, their part
 * stands right under that line, before the pieces, as one block in the attention wash
 * (`CrewTurn`): their move, or why the crew stands, then their answer's field and its presses.
 * Otherwise, under the pieces, only what the crew leads the card with: one line of words (a limit
 * it nears comes up there, alone), what this task may use while it is proposed, and the crew's
 * presses. Each part draws its answer and decides nothing; what a press does is the caller's.
 */
import { crewLineUp, type CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CREW_TASK_WORDS, CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { AnimatedHeight } from "../AnimatedHeight";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { useKeptOpen } from "../chat/keptOpens";
import { Button, InlineButton } from "../ui/button";
import { InlineFold, OpensSign } from "../ui/opens";
import { Card } from "../ui/card";
import { Dot } from "../ui/dot";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Spinner } from "../ui/spinner";
import { StopGlyph, WaitsOnYou } from "../ui/stops";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewFace } from "../zerops/crew/CrewFace";
import { PieceClock } from "../zerops/crew/PieceClock";
import { RunsOnGlyph, RunsOnHover } from "../zerops/crew/RunsOnMark";
import { FACE_GREY } from "../zerops/menuFace";
import { CrewLineUp, CrewmateTip, MateFace, PersonAvatar } from "../zerops/primitives";
import type { CrewCardJob } from "./crewCard.logic";
import {
  type CrewCardActions,
  type CrewCardPress,
  type CrewCardReply,
  type CrewPressUnderWay,
  sameReply,
  replyUnderPress,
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
  runsOn,
  press,
}: {
  readonly face: CrewRunSeatFace;
  readonly runsOn: string | undefined;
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
      <TooltipPopup className="max-w-xs">
        <CrewmateTip runsOn={runsOn} words={face.words} />
      </TooltipPopup>
    </Tooltip>
  );
}

/** The reader in their seat: their avatar, wearing their mark while the task waits on them. */
function ReaderSeat({ you }: { readonly you: CrewLineUpReader }) {
  const avatar = <PersonAvatar name={you.name} picture={you.picture ?? null} size={20} />;
  return you.waits === true ? <WaitsOnYou>{avatar}</WaitsOnYou> : avatar;
}

/** How far a crew is on its task, wherever its line or its head ends: its meter, or a word before a plan. */
export function CrewEnd({
  end,
  crowded = false,
  reviewGoes,
}: {
  readonly end: CrewOnCard["end"];
  readonly reviewGoes?: "@max-[40rem]:hidden" | undefined;
  /** Its row holds more faces than a phone has room for beside the meter (`PiecesMeter`). */
  readonly crowded?: boolean;
}) {
  return end === null ? null : end.kind === "word" ? (
    <Text className="shrink-0" variant="note">
      {end.word}
    </Text>
  ) : (
    <Tooltip disabled={end.last === undefined}>
      <TooltipTrigger render={<span className="flex shrink-0" />}>
        <PiecesMeter
          barGoes={crowded ? "@max-sm:hidden" : undefined}
          last={end.last?.word}
          meter={end.meter}
          {...(reviewGoes === undefined ? {} : { reviewGoes })}
        />
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{end.last?.why}</TooltipPopup>
    </Tooltip>
  );
}

/** How many faces a phone's row holds beside the whole meter, its words as long as "3 of 17 done". */
const PHONE_FACES = 4;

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
  const reviews = crew.seats.some((seat) => seat.kind === "reader");
  const faces = crew.seats.flatMap((seat) => seat.faces).length + (crew.you === null ? 0 : 1);
  const crowded = faces > PHONE_FACES;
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
              <SeatFace
                face={face}
                key={face.handle}
                press={faceOpens?.(face.handle) ?? null}
                runsOn={crew.roster.find((each) => each.handle === face.handle)?.runsOn?.words}
              />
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
      {end?.kind !== "meter" || onFold === null ? (
        <CrewEnd crowded={crowded} end={end} reviewGoes="@max-[40rem]:hidden" />
      ) : (
        <CrewPiecesFold onFold={onFold} open={open}>
          <CrewEnd crowded={crowded} end={end} reviewGoes="@max-[40rem]:hidden" />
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

/** A crew's people in their seats, names under faces: the crew proposed, or one from its own side. */
export function CrewPeople({
  seats,
  you,
  size,
  open = null,
  marked = null,
  onFace,
  pressable,
  under,
  badge,
  runsOn,
}: {
  readonly seats: NonNullable<CrewOnCard["lineUp"]>["seats"];
  readonly you: CrewOnCard["you"];
  readonly size: 44 | 36 | 32;
  /** The crewmate whose job is open under them. */
  readonly open?: string | null;
  /** The crewmate whose conversation is open. */
  readonly marked?: string | null;
  readonly onFace?: ((handle: string) => void) | undefined;
  readonly pressable?: ((handle: string) => boolean) | undefined;
  /** What stands under a crewmate's name. */
  readonly under?: ((handle: string) => ReactNode) | undefined;
  /** On a face's lower corner (`CrewLineUpProps.badge`). */
  readonly badge?: ((handle: string) => ReactNode) | undefined;
  /** What a crewmate runs on, in words, on its hover. */
  readonly runsOn?: ((handle: string) => string | undefined) | undefined;
}) {
  return (
    <CrewLineUp
      lineUp={crewLineUp({ seats, you, size, open, marked, editing: false })}
      onFace={onFace}
      pressable={pressable}
      runsOn={runsOn}
      even={size === 36}
      badge={badge}
      under={under}
    />
  );
}

/**
 * The crew a card proposes, as a crew is drawn everywhere: its name, then its line-up at 44. A face
 * opens that crewmate's job under the line-up, one at a time.
 */
export function CrewProposed({ crew }: { readonly crew: CrewOnCard }) {
  const [opened, setOpened] = useState<string | null>(null);
  const { lineUp } = crew;
  const jobs = lineUp?.jobs ?? null;
  const job = jobs === null || opened === null ? null : (jobs.get(opened) ?? null);
  return (
    <div className="grid min-w-0 gap-2.5" data-crew-proposed="">
      <Text render={<h4 />} truncate variant="heading">
        {crew.name}
      </Text>
      <div className="grid min-w-0">
        <CrewPeople
          onFace={
            jobs === null ? undefined : (handle) => setOpened(opened === handle ? null : handle)
          }
          open={job === null ? null : opened}
          seats={lineUp?.seats ?? []}
          size={44}
          you={lineUp?.you ?? null}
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
        <StopGlyph label={over} standing="passed" stop={1} />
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

/**
 * Where the crew's words stand by its pieces, wherever both are drawn: a line about the run itself
 * says what happens now and is read before them; how it ended and its quiet notes come after.
 */
export const crewSaysFirst = (crew: CrewOnCard): boolean => !crew.waits && crew.notice !== null;

/** The crew's words over the presses it offers, while nothing of it waits on the reader. */
export function CrewSays({
  crew,
  actions,
  listed,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly listed?: boolean | undefined;
}) {
  if (!crewHasWords(crew) && (crew.waits || crew.presses.length === 0)) return null;
  return (
    <div className="grid min-w-0 gap-3">
      <CrewWords crew={crew} />
      {crew.waits ? null : <CrewPresses actions={actions} crew={crew} listed={listed} />}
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

/** From whose side a list of pieces is told: the crew's leads with who, the work's with what. */
type PiecesBy = "crew" | "work";

/**
 * What leads a piece's row once it is over: a check where it is in, a cross where it was dropped.
 * Never a stop's mark (`StopGlyph`): a piece stands on no path of its own.
 */
function OverMark({ dropped }: { readonly dropped: boolean }) {
  const Icon = dropped ? XIcon : CheckIcon;
  return <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
}

/**
 * Whose a piece is, at what they are at: in the turning ring while they work on it, grey while it
 * only waits its turn in a plan that has begun (`rests`). Leading the row (`leads`) it asks where its
 * piece waits for an answer, and wears the red dot where it broke; a finished piece that waits for
 * a review asks nothing of its builder's.
 */
function PieceFace({
  piece,
  builder,
  judges,
  rests,
  leads,
}: {
  readonly piece: CrewRunPiece;
  readonly builder: CrewOnCard["roster"][number];
  readonly judges: boolean;
  readonly rests: boolean;
  readonly leads: boolean;
}) {
  const asks = leads && piece.tone === "attention" && !piece.built;
  const works = (piece.busy || judges) && piece.unseen !== true;
  return (
    <span className="relative flex shrink-0">
      <span className={cn("flex", rests && FACE_GREY)}>
        <MateFace
          ring={works}
          size={16}
          state={works ? "working" : asks ? "needs" : "idle"}
          tint={builder.tint}
        />
      </span>
      {asks ? <Dot corner="top-end" tone="warning" /> : null}
      {leads && piece.tone === "failed" ? <Dot corner="top-end" tone="danger" /> : null}
    </span>
  );
}

/** Nobody has begun it: it stands under Next or Later. */
const isPlanned = (piece: CrewRunPiece): boolean =>
  !piece.done &&
  !piece.dropped &&
  !piece.busy &&
  piece.tone === null &&
  !piece.built &&
  !piece.begun;

/**
 * What a piece's row says after its title: where it stands, in the word its marks do not already
 * say, and for a planned one whose piece it waits for; `null` where there is nothing to add.
 */
const pieceSays = (piece: CrewRunPiece): string | null =>
  isPlanned(piece)
    ? piece.words
    : piece.tone === "off"
      ? CREW_TASK_WORDS.pieceNotAdded
      : piece.done || piece.dropped || piece.busy
        ? null
        : piece.place;

/**
 * The list's columns. From the crew's side: whose it is, the title with all the room, a word where
 * one is due and its time. From the work's: the piece's mark and title first, whose it is after its
 * word. The narrower the list, the more of that room goes to the title: the name first, whose face
 * says it, then the time.
 */
const PIECE_GRID: Readonly<Record<PiecesBy, string>> = {
  crew: "grid w-full min-w-0 grid-cols-[1.25rem_4.5rem_var(--title-and-word)_3rem_1rem] items-start gap-x-3 text-start @max-lg:grid-cols-[1.25rem_var(--title-and-word)_3rem_1rem] @max-sm:grid-cols-[1.25rem_var(--title-and-word)_1rem] @max-sm:gap-x-2",
  work: "grid w-full min-w-0 grid-cols-[1.25rem_var(--title-and-word)_6.5rem_3rem_1rem] items-start gap-x-3 text-start @max-lg:grid-cols-[1.25rem_var(--title-and-word)_1rem_3rem_1rem] @max-sm:grid-cols-[1.25rem_var(--title-and-word)_1rem_1rem] @max-sm:gap-x-2",
};
/**
 * How the title and the word after it share the row: a word stands whole. On the card and the sheet
 * its room stands before it comes, so no title wraps anew as a piece goes from built to reviewed.
 */
const TITLE_AND_WORD: Readonly<Record<PiecesBy, string>> = {
  crew: "[--title-and-word:minmax(0,1fr)_auto]",
  work: "[--title-and-word:minmax(0,1fr)_minmax(6.5rem,auto)] @max-lg:[--title-and-word:minmax(0,1fr)_auto]",
};
/** All but the title stand on its first line. */
const PIECE_CELL = "flex h-8 min-w-0 items-center";
/** A row's lit ground, 8 px past its words on both sides. */
const PIECE_GROUND =
  "-mx-2 w-[calc(100%+1rem)] rounded-control px-2 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/piece:bg-item-hover";

/**
 * One piece as a row: whose it is at what it is at, its title, and where it stands in a word where
 * that does not say it; a press where it opens something. What it waits for stands under a row that
 * opens nothing, unless the card's own line says it (`said`). A stopped piece holds its reason and
 * its press here while the list is open (`stop`).
 */
function PieceLine({
  by,
  piece,
  builder,
  judge,
  rests,
  press,
  said,
  stop,
  onPress,
}: {
  readonly by: PiecesBy;
  readonly piece: CrewRunPiece;
  readonly builder: CrewOnCard["roster"][number] | undefined;
  /** Who judges it, at it now or not yet (`piece.judge`). */
  readonly judge: CrewOnCard["roster"][number] | undefined;
  readonly rests: boolean;
  readonly press: ((from: HTMLElement) => void) | null;
  readonly said: boolean;
  readonly stop: CrewCardPress | undefined;
  readonly onPress: CrewCardActions["onPress"];
}) {
  const over = piece.done || piece.dropped;
  const says = pieceSays(piece);
  const quiet = piece.tone !== "attention" && piece.tone !== "failed";
  const grid = cn(PIECE_GRID[by], TITLE_AND_WORD[by]);
  // Being checked, its word says by whom already.
  const judged = piece.built && piece.tone === null;
  const why =
    stop !== undefined
      ? (piece.words ?? stop.about ?? null)
      : press === null && !said && !over && !judged && !isPlanned(piece)
        ? piece.words
        : null;
  const named = [piece.title, builder?.name, piece.words].filter(Boolean).join(" · ");
  // What its crewmate runs on now: nothing of what built a finished piece.
  const runsOn = over ? undefined : builder?.runsOn;
  const mark = runsOn === undefined ? null : <RunsOnGlyph quiet={rests} runsOn={runsOn} />;
  const face = (leads: boolean) =>
    builder === undefined ? null : (
      <PieceFace
        builder={(leads ? judge : undefined) ?? builder}
        judges={leads && judge !== undefined && piece.judge?.now === true}
        leads={leads}
        piece={piece}
        rests={rests}
      />
    );
  const body = (
    <>
      <span className={cn(PIECE_CELL, "justify-center")}>
        {/* Open, its crewmate leads it in every list: grey while it waits its turn, at work in the ring. */}
        {over ? <OverMark dropped={piece.dropped} /> : face(true)}
      </span>
      {by === "work" ? null : (
        <Text className={cn(PIECE_CELL, "@max-lg:hidden")} render={<span />} variant="note">
          <RunsOnHover className="gap-1" runsOn={runsOn}>
            {/* No agent is claimed for a finished piece: whose it was stands in its place. */}
            <span className="flex w-4 shrink-0">{over ? face(false) : mark}</span>
            <span className="truncate">{builder?.name}</span>
          </RunsOnHover>
        </Text>
      )}
      <span className="min-w-0 py-1.5">
        <span
          className={cn(
            "line-clamp-2 text-body leading-5 text-pretty phone:line-clamp-3",
            rests || over ? "text-muted-foreground" : "text-foreground",
            piece.dropped && "line-through",
          )}
        >
          {piece.title}
        </span>
      </span>
      <span
        className={cn(
          PIECE_CELL,
          "justify-end text-caption whitespace-nowrap text-muted-foreground",
          piece.tone === null ? undefined : PLACE_INK[piece.tone],
        )}
      >
        {/* Narrow, only a word that asks the reader or says it broke has the title's room: who works
            on the piece leads its row, and no title wraps anew as its quiet word changes. */}
        <span className={quiet ? "@max-lg:hidden" : undefined}>{says}</span>
      </span>
      {by === "crew" ? null : (
        <Text className={PIECE_CELL} render={<span />} variant="note">
          <RunsOnHover className="gap-2" runsOn={runsOn}>
            <span className="flex w-4 shrink-0 @max-lg:hidden">{mark}</span>
            {/* Narrow, no name stands here: whose a finished piece was shows as a face. */}
            {over ? <span className="flex @lg:hidden">{face(false)}</span> : null}
            <span className="truncate @max-lg:hidden">{builder?.name}</span>
          </RunsOnHover>
        </Text>
      )}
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
    <Tooltip disabled={piece.words === null || why !== null || judged || isPlanned(piece)}>
      <TooltipTrigger
        render={
          press === null ? (
            <div className={grid} />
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
        {press === null ? body : <span className={cn(grid, PIECE_GROUND)}>{body}</span>}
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
          className={cn(
            "grid min-w-0 items-center gap-x-4 gap-y-2 ps-8 pb-2 @max-sm:ps-7 @md:grid-cols-[minmax(0,1fr)_auto]",
            by === "crew" && "@lg:ps-29",
          )}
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

/** Up to this many pieces a plan is read whole; past it the list folds what is not now. */
const LONG_PLAN = 12;
/**
 * How many rows of a long plan stand open while it runs: what is now first, then what comes next,
 * then what was finished last, so the list keeps its height as its pieces move on.
 */
const LONG_ROWS = 8;

/**
 * A named group of the list, under the pieces at work: its name at the list's own edge, where the
 * people's captions stand, never in a piece's row. One that folds is its name and count, then ⌄,
 * the same words open and closed; its pieces unfold right under it.
 */
function PieceGroup({
  words,
  folds = false,
  opens = false,
  name,
  children,
}: {
  readonly words: string;
  readonly folds?: boolean;
  /** It stands open until the reader folds it. */
  readonly opens?: boolean;
  /** Which group it is: a fold the reader set stays so while the conversation is kept. */
  readonly name?: string;
  readonly children: ReactNode;
}) {
  const [pressed, setPressed] = useKeptOpen<boolean | null>(`pieces:${name ?? ""}`, null);
  const open = !folds || (pressed ?? opens);
  const rows = (
    <div className="grid min-w-0 pt-1" role="list">
      {children}
    </div>
  );
  return (
    <section className="min-w-0 not-first:mt-4" data-crew-pieces={words}>
      <Text className="flex h-6 items-center" render={<h4 />} variant="label">
        {folds ? (
          <InlineFold onClick={() => setPressed(!open)} open={open}>
            {words}
          </InlineFold>
        ) : (
          words
        )}
      </Text>
      {folds ? <CrewFold open={open}>{rows}</CrewFold> : rows}
    </section>
  );
}

/**
 * The plan's pieces. A short plan is read whole, in the plan's order, under no headings: a row
 * keeps its place from planned to done and its marks say where its piece is, so nothing moves under
 * the reader. A long one is shelved: what is under way or waits on someone first, with no heading
 * and no press; then by name what comes next, what comes later, what is done and what was not
 * added, a set number of rows open (`LONG_ROWS`) and the rest folded; one that waits to be accepted
 * is read whole. The work's own sheet, opened to read all of it, never cuts what comes next
 * (`whole`). A row opens its review where it waits for the reader's, else the conversation of
 * whom it is about, by the door its face on the crew's line opens (`faceOpens`).
 */
export function CrewPieceList({
  by,
  whole = false,
  crew,
  actions: { onPiece, onPress, faceOpens },
}: {
  readonly by: PiecesBy;
  readonly whole?: boolean | undefined;
  readonly crew: CrewOnCard;
  readonly actions: Pick<CrewCardActions, "onPiece" | "onPress" | "faceOpens">;
}) {
  const stops = pressesInRows(crew);
  const piecePress = (piece: CrewRunPiece): ((from: HTMLElement) => void) | null => {
    if (piece.opens !== null) return (from) => onPiece(piece, from);
    const opens = faceOpens?.(piece.who) ?? null;
    return opens === null ? null : () => opens();
  };
  const { now, next, over } = crewPieceShelves(crew.pieces);
  // A plan nothing of which has begun is read whole, in its colours: its reader is about to accept it.
  const begun = now.length + over.length > 0;
  const rows = (pieces: ReadonlyArray<CrewRunPiece>) =>
    pieces.map((piece) => (
      <PieceLine
        by={by}
        builder={crew.roster.find((face) => face.handle === piece.who)}
        judge={crew.roster.find((face) => face.handle === piece.judge?.handle)}
        key={piece.id}
        onPress={onPress}
        piece={piece}
        press={piecePress(piece)}
        rests={begun && next.includes(piece)}
        said={crew.waits && crew.noticeOf === piece.shows}
        stop={stops.get(piece.shows)}
      />
    ));
  if (crew.pieces.length <= LONG_PLAN)
    return (
      <div className="@container grid min-w-0" data-crew-pieces="" role="list">
        {rows(crew.pieces)}
      </div>
    );
  // One row past the open ones never folds alone.
  const room = Math.max(1, LONG_ROWS - now.length);
  const cuts = !whole && begun && next.length > room + 1;
  const shown = cuts ? room : next.length;
  const later = next.slice(shown);
  // The meter counts what is done: a dropped piece, and one that closed with nothing to add, put no
  // code in.
  const done = over.filter((piece) => piece.tone !== "off");
  const notAdded = over.filter((piece) => piece.tone === "off");
  // What was finished last fills the open rows once too little is left to come.
  const left = Math.max(0, LONG_ROWS - now.length - next.length);
  const recent = whole || !begun || left === 0 ? [] : done.slice(-left);
  const earlier = recent.length === 0 ? done : done.slice(0, -recent.length);
  return (
    // Its rows measure the list itself: the card in the chat and the side panel give it other room.
    <div className="@container min-w-0">
      {now.length === 0 ? null : (
        <div className="grid min-w-0" role="list">
          {rows(now)}
        </div>
      )}
      {next.length === 0 ? null : (
        <PieceGroup words={CREW_TASK_WORDS.piecesNext}>{rows(next.slice(0, shown))}</PieceGroup>
      )}
      {later.length === 0 ? null : (
        <PieceGroup folds name="later" words={CREW_TASK_WORDS.piecesLater(later.length)}>
          {rows(later)}
        </PieceGroup>
      )}
      {done.length === 0 ? null : (
        <PieceGroup
          folds={recent.length === 0}
          name="done"
          words={CREW_TASK_WORDS.piecesDone(done.length)}
        >
          {rows(recent.length === 0 ? done : recent)}
        </PieceGroup>
      )}
      {recent.length === 0 || earlier.length === 0 ? null : (
        <PieceGroup folds name="earlier" words={CREW_TASK_WORDS.piecesEarlier(earlier.length)}>
          {rows(earlier)}
        </PieceGroup>
      )}
      {notAdded.length === 0 ? null : (
        <PieceGroup
          folds
          name="not-added"
          // Nobody waits for these: they stand open only where nothing else is left to read.
          opens={now.length + next.length + done.length === 0}
          words={CREW_TASK_WORDS.piecesNotAdded(notAdded.length)}
        >
          {rows(notAdded)}
        </PieceGroup>
      )}
    </div>
  );
}

/** The pieces behind the meter, opened in place under the crew's line. */
export function CrewPieces({
  crew,
  open,
  ruled,
  whole,
  actions,
}: {
  readonly crew: CrewOnCard;
  readonly open: boolean;
  /** A line stands over them; the reader's part, a block of its own, sets them apart without one. */
  readonly ruled: boolean;
  /** In the work's own sheet (`CrewPieceList`). */
  readonly whole?: boolean | undefined;
  readonly actions: CrewCardActions;
}) {
  if (!crewHoldsPieces(crew)) return null;
  return (
    <CrewFold open={open}>
      {/* Folded it takes no room: its own air stands inside it. */}
      <div
        className={cn(
          "mt-2.5 grid min-w-0 gap-1.5",
          ruled && "border-t border-border-subtle pt-1.5",
        )}
      >
        {crew.pieces.length === 0 && crew.report !== null ? (
          <div className="pt-1">
            <CrewReportGroups
              end={crew.report}
              faces={actions.faces}
              onOpenChat={actions.onOpenChat}
            />
          </div>
        ) : (
          <CrewPieceList actions={actions} by="work" crew={crew} whole={whole} />
        )}
      </div>
    </CrewFold>
  );
}

/** A press of the crew's, its tooltip saying what it does. */
function CrewPressButton({
  press,
  onPress,
  tucks = false,
}: {
  readonly press: CrewCardPress;
  readonly onPress: CrewCardActions["onPress"];
  /** On a narrow card it stands behind ··· (`CrewCardPress.second`). */
  readonly tucks?: boolean | undefined;
}) {
  const button = (
    <Button
      className={cn(
        press.look === "quiet" ? "@max-md:basis-full" : "@max-md:flex-1",
        tucks && "pointer-coarse:@max-2xl:hidden",
      )}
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
 * The words being written and what they were begun on. The surface around the field holds them, so
 * they stay when the question goes and another comes.
 */
export const useReplyDraft = () =>
  useState<{ readonly reply: CrewCardReply; readonly text: string } | null>(null);

/**
 * What the reader writes on the card, as every Mate's question card takes it: a press per choice
 * its asker offers, numbered, then a field for their own words, which Enter sends.
 */
export function CrewReplyField({
  reply,
  onReply,
  draftState,
}: {
  readonly draftState?: ReturnType<typeof useReplyDraft> | undefined;
  readonly reply: CrewCardReply;
  readonly onReply: CrewCardActions["onReply"];
}) {
  const local = useReplyDraft();
  const [draft, setDraft] = draftState ?? local;
  const text = draft?.text ?? "";
  const answer = text.trim();
  // The whole field is selected: what comes over it is a new answer, to the question shown now.
  const whole = useRef(false);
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
          onClick={() =>
            onReply(reply, choice, () =>
              // Words begun on another question are not this answer's: they stay.
              setDraft((current) =>
                current !== null && sameReply(current.reply, reply) ? null : current,
              ),
            )
          }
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
          if (draft === null || answer.length === 0 || held) return;
          onReply(draft.reply, answer, () => {
            setDraft((current) => (current === draft ? null : current));
          });
        }}
      >
        <span className="flex min-w-0 flex-1">
          <Input
            aria-label={reply.placeholder}
            disabled={held}
            onChange={(event) => {
              const value = event.target.value;
              const begunOn = whole.current ? reply : (draft?.reply ?? reply);
              whole.current = false;
              setDraft(value === "" ? null : { reply: begunOn, text: value });
            }}
            onSelect={({ currentTarget: { selectionStart, selectionEnd, value } }) => {
              whole.current = selectionStart === 0 && selectionEnd === value.length;
            }}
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

/** Words for the crew's lead in a field of their own, which is `onDone` once the Mate took them. */
export function CrewTell({
  lead,
  name,
  pressing,
  onReply,
  onDone,
  draftState,
}: {
  /** The lead's handle; `name` is what the field calls it, the crew's own name without a lead. */
  readonly lead: string;
  readonly name: string;
  readonly pressing: CrewPressUnderWay | null;
  readonly onReply: CrewCardActions["onReply"];
  readonly onDone: () => void;
  readonly draftState: ReturnType<typeof useReplyDraft>;
}) {
  const reply: CrewCardReply = {
    kind: "tell",
    handle: lead,
    taskId: null,
    choices: [],
    placeholder: CREW_TASK_WORDS.tellField(name),
  };
  return (
    <CrewReplyField
      draftState={draftState}
      onReply={(sent, text, taken) =>
        onReply(sent, text, () => {
          taken?.();
          onDone();
        })
      }
      reply={replyUnderPress(reply, pressing)}
    />
  );
}

/** The ink of the reader's part: amber where it waits, red where the crew broke. */
const turnInk = (crew: CrewOnCard): string =>
  crew.failed ? "text-status-failed-text" : "text-status-attention-text";

/** The reader's part: their answer's field where the crew asks, then the crew's presses. */
export function CrewPresses({
  draftState,
  crew,
  actions,
  listed = false,
  tucks = false,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  /** A narrow one keeps its second way behind ··· (`CrewCardPress.second`). */
  readonly tucks?: boolean | undefined;
  readonly draftState?: ReturnType<typeof useReplyDraft>;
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
      {crew.reply === null ? null : (
        <CrewReplyField draftState={draftState} onReply={actions.onReply} reply={crew.reply} />
      )}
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
            <CrewPressButton
              key={press.label}
              onPress={actions.onPress}
              press={press}
              tucks={tucks && press.second}
            />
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
  draftState,
  crew,
  actions,
  listed = false,
  tucks = false,
  children,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly listed?: boolean | undefined;
  /** A narrow one keeps its second way behind ··· (`CrewCardPress.second`). */
  readonly tucks?: boolean | undefined;
  readonly children?: ReactNode;
  readonly draftState: ReturnType<typeof useReplyDraft>;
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
          <CrewPresses
            actions={actions}
            crew={crew}
            draftState={draftState}
            listed={listed}
            tucks={tucks}
          />
          {children}
        </div>
      </Card>
    </div>
  );
}
