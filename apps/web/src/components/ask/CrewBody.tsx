/**
 * A crew at its task, one body in every place that draws it: the card in its conversation, the crews'
 * card in the app bar, the work's sheets and the Crew tab. Its people by name with how far its
 * pieces are; what of it waits on the reader or what its run says of itself, where the place stands it
 * there (`children`); then its pieces as one table (`CREW_COLUMNS`): who, what, how long. A row for
 * whoever works or asks; the next pieces on the same columns, quiet; and one line for the rest of the
 * plan, which unfolds it in place (`crewBodyRows`). At rest the rows are gone and the figure beside
 * its people opens the plan instead.
 */
import { CREW_TASK_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { useKeptOpen, useKeptPlace } from "../chat/keptOpens";
import { Swap } from "../Swap";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { OpensSign } from "../ui/opens";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { PieceClock } from "../zerops/crew/PieceClock";
import { FACE_GREY } from "../zerops/menuFace";
import { MateFace } from "../zerops/primitives";
import {
  crewBodyRows,
  crewFoldWords,
  crewOverGroups,
  crewRowWaits,
  type CrewRow,
} from "./crewBody.logic";
import { CrewFold, CrewReportGroups } from "./CrewReport";
import {
  type CrewCardActions,
  type CrewCardPress,
  crewHoldsPieces,
  type CrewOnCard,
} from "./crewOnCard.logic";
import type { CrewRunMeter } from "./crewRunCard.logic";
import { CrewSeated, CrewPiecesFold, CrewPressButton, pressesInRows } from "./CrewWorker";
import { PiecesMeter } from "./EndedRunRow";

/**
 * The columns every row of a crew's pieces stands on, so that who, what and how long each run down
 * the card on one edge: a face, its name, the piece, how long it takes, and that it opens.
 */
export const CREW_COLUMNS =
  "grid min-w-0 grid-cols-[1.5rem_3.5rem_minmax(0,1fr)_auto_1rem] gap-x-3 @max-md:grid-cols-[1.5rem_0_minmax(0,1fr)_0_1rem] @max-md:gap-x-1.5";
/** What stands across the columns and places its own parts on them. */
const ACROSS = "col-span-full grid grid-cols-subgrid";
/**
 * A piece on the columns: on one line, a second only where it is longer than all the room there is.
 * Its ink says whether anyone is at it. Where it is narrow the piece has the room of the name, which
 * stands under its face over the rows, and of the time.
 */
const ROW = cn(
  ACROSS,
  "relative isolate min-h-8 items-start py-1.5 text-start text-body leading-5",
);
/** What lights with the row it is in. */
const LIT =
  "pointer-events-none transition-colors duration-150 ease-out-strong pointer-fine:group-hover/piece:bg-item-hover";
/** A row's lit ground, 8 px past its words on both sides. */
const GROUND = cn(LIT, "absolute -inset-x-2 inset-y-0 -z-10 rounded-control");

const SEP = " \u00b7 ";

/** Whom a row is about. */
interface RowPerson extends Pick<CrewOnCard["roster"][number], "name" | "tint"> {
  readonly runsOn?: CrewOnCard["roster"][number]["runsOn"] | undefined;
}

/** Who a row is about: a ring while they work, their mark while they ask, grey while nobody is at it. */
function RowFace({
  row,
  person,
  size,
}: {
  readonly row: CrewRow;
  readonly person: RowPerson | undefined;
  readonly size: 16 | 20;
}) {
  if (person === undefined)
    return row.works ? <Spinner aria-hidden="true" size="sm" tone="busy" /> : null;
  const { asks, works } = row;
  return (
    <span className="relative flex shrink-0">
      <span className={cn("flex", row.rests && FACE_GREY)}>
        <MateFace
          ring={works}
          size={size}
          state={works ? "working" : asks ? "needs" : "idle"}
          tint={person.tint}
        />
      </span>
      {/* Whatever waits on the reader wears it: an ask, or a piece ready for their review. */}
      {crewRowWaits(row) ? <Dot corner="top-end" tone="warning" /> : null}
      {row.piece?.tone === "failed" ? <Dot corner="top-end" tone="danger" /> : null}
    </span>
  );
}

/** What runs whoever a row is of, and what they do this moment or why it stands: what a row only hints at. */
function RowTip({
  row: { piece, says, title, works },
  person,
  children,
}: {
  readonly row: CrewRow;
  readonly person: RowPerson | undefined;
  readonly children: ReactElement;
}) {
  const over = piece !== null && (piece.done || piece.dropped);
  const who = [
    person?.name,
    over ? undefined : person?.runsOn?.words,
    works ? says : over ? undefined : piece?.words,
  ]
    .filter(Boolean)
    .join(SEP);
  return (
    <Tooltip disabled={who === ""}>
      {children}
      <TooltipPopup className="max-w-sm" side="top">
        <span className="block">{title}</span>
        <span className="block text-muted-foreground">{who}</span>
      </TooltipPopup>
    </Tooltip>
  );
}

/** What a row is drawn in: a press where it opens something, its lit ground past its words. */
function RowBox({
  row,
  person,
  press,
  className,
  children,
}: {
  readonly row: CrewRow;
  readonly person: RowPerson | undefined;
  readonly press: ((from: HTMLElement) => void) | null;
  readonly className: string;
  readonly children: ReactNode;
}) {
  return (
    <RowTip person={person} row={row}>
      <TooltipTrigger
        render={
          press === null ? (
            <div className={ACROSS} />
          ) : (
            <Button
              aria-label={[person?.name, row.title, row.says].filter(Boolean).join(SEP)}
              className={cn("group/piece", ACROSS)}
              onClick={(event) => press(event.currentTarget)}
              variant="bare"
            />
          )
        }
      >
        <span className={className}>
          {press === null ? null : <span aria-hidden="true" className={GROUND} />}
          {children}
        </span>
      </TooltipTrigger>
    </RowTip>
  );
}

/**
 * One row (`CrewRow`) on the columns: who is at it, the piece, which changes in place when the row's
 * next one takes it, a word where its state needs one, and how long it takes. A stopped piece holds its reason and its press under it (`stop`).
 */
export function CrewRowLine({
  row,
  person,
  press,
  stop,
  arrives = false,
  asked = false,
  small = false,
  word,
}: {
  readonly row: CrewRow;
  readonly person: RowPerson | undefined;
  /** It takes a place among rows that stand: it fades in there. */
  readonly arrives?: boolean;
  /** What waits on the reader stands over the rows, with its answer. */
  readonly asked?: boolean;
  /** What stands at its end for what it says itself: whose crew it is, where that is not known. */
  readonly word?: string | undefined;
  /** Nobody is at it yet, or any more: its face is small. */
  readonly small?: boolean;
  readonly press: ((from: HTMLElement) => void) | null;
  /** Its piece stopped: its way on, and what that press does. */
  readonly stop?:
    | { readonly press: CrewCardPress; readonly onPress: CrewCardActions["onPress"] }
    | undefined;
}) {
  const { piece, rests, time, title, works } = row;
  const why = stop === undefined ? null : (piece?.words ?? stop.press.about ?? null);
  const ended = piece !== null && (piece.done || piece.dropped) && !works;
  // What waits on the reader is said once, where they answer it: the dot on the face points there.
  // At work its ring says so; whoever reviews says that, for the piece is another's.
  const says =
    word !== undefined
      ? word
      : works
        ? row.reviews
          ? CREW_TASK_WORDS.atReview
          : null
        : asked && crewRowWaits(row)
          ? null
          : !ended
            ? row.says
            : small
              ? // Its group's name says it.
                null
              : piece.dropped
                ? CREW_TASK_WORDS.pieceNotAdded
                : CREW_TASK_WORDS.piecesIn;
  // One thing ends a row: the word for where it stands, else how long it takes.
  const timed = says === null && time !== null;
  return (
    <div
      className={cn(ACROSS, arrives && "animate-arrive motion-reduce:animate-none")}
      data-crew-row={row.id}
      role="listitem"
    >
      <RowBox className={ROW} person={person} press={press} row={row}>
        <span className="col-start-1 row-start-1 flex h-5 items-center justify-center">
          <RowFace person={person} row={row} size={small ? 16 : 20} />
        </span>
        <Swap
          className="col-start-2 row-start-1 block truncate text-muted-foreground @max-md:hidden"
          value={person?.name ?? ""}
        >
          {person?.name}
        </Swap>
        {/* The word is its own row's: another's piece never gives it room. */}
        <span
          className={cn(
            "row-start-1 flex min-w-0 items-start gap-4 @max-md:col-end-5",
            person === undefined ? "col-start-2" : "col-start-3",
            timed ? "col-end-4" : "col-end-5",
          )}
        >
          <Swap
            className={cn(
              "block min-w-0 flex-1 transition-colors duration-200 ease-out-strong *:line-clamp-2 *:text-pretty motion-reduce:transition-none",
              rests ? "text-muted-foreground" : "text-foreground",
              piece?.dropped === true && "line-through",
            )}
            value={title}
          >
            {title}
          </Swap>
          {says === null ? null : (
            <span
              className={cn(
                "flex h-5 shrink-0 items-center gap-1 text-caption whitespace-nowrap",
                piece?.tone === "failed"
                  ? "text-status-failed-text"
                  : "text-muted-foreground @max-md:hidden",
              )}
            >
              {ended && !piece.dropped ? (
                <CheckIcon aria-hidden="true" className="size-3 shrink-0" />
              ) : null}
              {says}
            </span>
          )}
        </span>
        {!timed ? null : (
          <Text
            className="col-start-4 row-start-1 flex h-5 items-center justify-self-end whitespace-nowrap @max-md:hidden"
            render={<span />}
            variant="meta"
          >
            <PieceClock time={time} />
          </Text>
        )}
        <span className="col-start-5 row-start-1 flex h-5 items-center justify-end">
          {press === null ? null : <OpensSign />}
        </span>
      </RowBox>
      {stop === undefined ? null : (
        <div
          className="col-start-3 col-end-6 grid min-w-0 items-center gap-x-4 gap-y-2 pb-2 @md:grid-cols-[minmax(0,1fr)_auto]"
          data-crew-piece-why=""
        >
          <Text className="text-pretty" render={<p />} variant="note">
            {why}
          </Text>
          <CrewPressButton onPress={stop.onPress} press={stop.press} />
        </div>
      )}
    </div>
  );
}

/** A group's name at the edge of its rows, which it hugs. */
function GroupName({ children }: { readonly children: ReactNode }) {
  return (
    <Text className="col-span-full block pt-5 pb-1 font-medium" render={<span />} variant="note">
      {children}
    </Text>
  );
}

/** The rest of the plan as one quiet line, which unfolds it under itself. */
function FoldLine({
  words,
  open,
  onFold,
}: {
  readonly words: string;
  readonly open: boolean;
  readonly onFold: () => void;
}) {
  return (
    <Button
      aria-expanded={open}
      aria-label={open ? CREW_TASK_WORDS.hidePieces : CREW_TASK_WORDS.showPieces}
      className="group/piece mt-2 flex w-full"
      onClick={onFold}
      variant="bare"
    >
      <Text
        className="relative isolate flex min-h-8 w-full min-w-0 items-center justify-between gap-2 text-start @max-md:min-h-11"
        render={<span />}
        variant="note"
      >
        <span aria-hidden="true" className={GROUND} />
        <span className="truncate">{words}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </Text>
    </Button>
  );
}

const pressOf =
  ({ faceOpens, onPiece }: CrewCardActions) =>
  ({ piece, who }: CrewRow): ((from: HTMLElement) => void) | null => {
    if (piece !== null && piece.opens !== null) return (from) => onPiece(piece, from);
    const opens = who === null ? null : (faceOpens?.(who) ?? null);
    return opens === null ? null : () => opens();
  };

/** Whom a row of the crew is about. */
const personOf = (crew: CrewOnCard, { who }: CrewRow) =>
  crew.roster.find((each) => each.handle === who);

/** Pieces nobody is at, small, on the columns they stand in. */
function SmallRows({
  crew,
  actions,
  rows,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly rows: ReadonlyArray<CrewRow>;
}) {
  const press = pressOf(actions);
  return rows.length === 0 ? null : (
    <div className="contents" role="list">
      {rows.map((row) => (
        <CrewRowLine key={row.id} person={personOf(crew, row)} press={press(row)} row={row} small />
      ))}
    </div>
  );
}

/**
 * The rows given on the columns they stand in, each with what it opens and, where its piece
 * stopped, its way on. A row is its place: what takes a place changes in it, and only a place
 * that was not there comes.
 */
function CrewRows({
  crew,
  actions,
  rows,
  stood,
  asked,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly rows: ReadonlyArray<CrewRow>;
  readonly asked: boolean;
  /** How many places stood before; none, the rows are simply there. */
  readonly stood: number;
}) {
  const stops = pressesInRows(crew);
  const press = pressOf(actions);
  return (
    <div className="contents" data-crew-rows="" role="list">
      {rows.map((row, place) => {
        const stop = row.piece === null ? undefined : stops.get(row.piece.shows);
        return (
          <CrewRowLine
            arrives={stood > 0 && place >= stood}
            asked={asked}
            // A place, whatever stands in it.
            // oxlint-disable-next-line react/no-array-index-key
            key={place}
            person={personOf(crew, row)}
            press={press(row)}
            row={row}
            stop={stop === undefined ? undefined : { press: stop, onPress: actions.onPress }}
          />
        );
      })}
    </div>
  );
}

/** The rest of the plan unfolded in place, or what its report tells of a run with no piece left. */
function CrewPlan({
  crew,
  actions,
  later,
  over,
  open,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly later: ReadonlyArray<CrewRow>;
  readonly over: ReadonlyArray<CrewRow>;
  readonly open: boolean;
}) {
  return (
    <CrewFold open={open}>
      {crew.pieces.length === 0 && crew.report !== null ? (
        <div className="pt-2.5">
          <CrewReportGroups
            end={crew.report}
            faces={actions.faces}
            onOpenChat={actions.onOpenChat}
          />
        </div>
      ) : (
        <div className={CREW_COLUMNS}>
          <SmallRows actions={actions} crew={crew} rows={later} />
          {crewOverGroups(over).map(({ label, rows }) => (
            <div className="contents" key={label}>
              <GroupName>{label}</GroupName>
              <SmallRows actions={actions} crew={crew} rows={rows} />
            </div>
          ))}
        </div>
      )}
    </CrewFold>
  );
}

const NO_ROWS: ReadonlyArray<string> = [];

export function CrewBody({
  crew,
  actions,
  open: opens = false,
  children,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  /** The rest of the plan stands unfolded from the first frame: a place opened to read all of it. */
  readonly open?: boolean | undefined;
  /** What stands between its people and its rows. */
  readonly children?: ReactNode;
}) {
  const [pressed, setPressed] = useKeptOpen<boolean | null>("pieces", null);
  const open = pressed ?? opens;
  const onFold = () => setPressed(!open);
  // The places its rows have, kept as its conversation is: scrolled away and back it is as tall.
  const kept = useKeptPlace("rows", () => new Map<"places", ReadonlyArray<string>>());
  const stood = kept.get("places") ?? NO_ROWS;
  const { rows, next, later, over, places } = crewBodyRows(crew, stood);
  useEffect(() => {
    kept.set("places", places);
  }, [kept, places]);
  const stands = rows.length > 0;
  const folded = crewFoldWords({ rows, later, over });
  // A plan that waits for its Accept is the whole list: nothing of it is next.
  const comes = next.some(({ piece }) => piece?.proposed !== true);
  // With rows under it the line only says how far the pieces are: their own line unfolds the rest.
  const lists = stands || next.length > 0;
  return (
    <div className="grid min-w-0 pt-2" data-crew-body="">
      <CrewSeated
        crew={crew}
        faceOpens={actions.faceOpens}
        onFold={lists || !crewHoldsPieces(crew) ? null : onFold}
        open={open}
        rows={rows}
      />
      {children == null ? null : (
        <div className="@container min-w-0 pt-4 pb-1 empty:hidden">{children}</div>
      )}
      {!stands && !crewHoldsPieces(crew) ? null : (
        // Its rows measure the body itself: each place gives it other room.
        <div className="@container min-w-0 pt-4">
          {lists ? (
            <div className={CREW_COLUMNS}>
              {stands ? (
                <CrewRows
                  actions={actions}
                  asked={children != null}
                  crew={crew}
                  rows={rows}
                  stood={stood.length}
                />
              ) : null}
              {comes ? <GroupName>{CREW_TASK_WORDS.piecesNext}</GroupName> : null}
              <SmallRows actions={actions} crew={crew} rows={next} />
            </div>
          ) : null}
          {(stands || comes) && folded !== null ? (
            <FoldLine onFold={onFold} open={open} words={folded} />
          ) : null}
          <CrewPlan actions={actions} crew={crew} later={later} open={open} over={over} />
        </div>
      )}
    </div>
  );
}

/** What a crew built, where its people stand elsewhere: how far its pieces are, which opens them. */
export function CrewBuilt({
  crew,
  actions,
  meter,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly meter: CrewRunMeter;
}) {
  const [open, setOpen] = useState(false);
  const { rows, next, later, over } = crewBodyRows(crew, NO_ROWS);
  const ended = ({ piece }: CrewRow) => piece !== null && (piece.done || piece.dropped);
  return (
    <div className="@container min-w-0">
      <span className="flex">
        <CrewPiecesFold onFold={() => setOpen(!open)} open={open}>
          <PiecesMeter meter={meter} />
        </CrewPiecesFold>
      </span>
      <CrewPlan
        actions={actions}
        crew={crew}
        later={[...rows, ...next, ...later].filter((row) => !ended(row))}
        open={open}
        over={[...rows.filter(ended), ...over]}
      />
    </div>
  );
}
