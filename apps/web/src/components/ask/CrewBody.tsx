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
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { useKeptOpen } from "../chat/keptOpens";
import { Swap } from "../Swap";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { OpensSign } from "../ui/opens";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { useRowsGlide } from "../useRowsGlide";
import { PieceClock } from "../zerops/crew/PieceClock";
import { FACE_GREY } from "../zerops/menuFace";
import { MateFace } from "../zerops/primitives";
import { RunSeat } from "../zerops/process/ChangeSeat";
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
import {
  CrewPiecesFold,
  CrewPressButton,
  CrewProposed,
  CrewSeated,
  pressesInRows,
} from "./CrewWorker";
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
  const drawn = (
    <span className={className}>
      {press === null ? null : <span aria-hidden="true" className={GROUND} />}
      {children}
    </span>
  );
  return press === null ? (
    <div className={ACROSS}>{drawn}</div>
  ) : (
    <Button
      aria-label={[person?.name, row.title, row.says].filter(Boolean).join(SEP)}
      className={cn("group/piece", ACROSS)}
      onClick={(event) => press(event.currentTarget)}
      variant="bare"
    >
      {drawn}
    </Button>
  );
}

/**
 * One row (`CrewRow`) on the columns: who is at it, the piece, a word where its state needs one, and
 * how long it takes. A stopped piece holds its reason and its press under it (`stop`).
 */
export function CrewRowLine({
  row,
  person,
  press,
  stop,
  asked = false,
  small = false,
  word,
}: {
  readonly row: CrewRow;
  readonly person: RowPerson | undefined;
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
  // What is over says nothing of itself: its group's name does.
  const ended = piece !== null && (piece.done || piece.dropped) && !works;
  // What waits on the reader is said once, where they answer it: the dot on the face points there.
  // At work its ring says so; whoever reviews says that, for the piece is another's, and so does a
  // piece whose checks run, for its builder is done with it.
  const says =
    word !== undefined
      ? word
      : works
        ? row.reviews
          ? CREW_TASK_WORDS.atReview
          : row.checks
            ? CREW_TASK_WORDS.atChecks
            : null
        : asked && crewRowWaits(row)
          ? null
          : ended
            ? null
            : row.says;
  // One thing ends a row: the word for where it stands, else how long it takes.
  const timed = says === null && time !== null;
  return (
    <div className={ACROSS} data-crew-row={row.id} data-glide-row={row.id} role="listitem">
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

/** A group's name at the edge of its rows, which it hugs, and with which it `glides`. */
function GroupName({
  glides,
  children,
}: {
  readonly glides: string;
  readonly children: ReactNode;
}) {
  return (
    <Text
      className="col-span-full block pt-5 pb-1 font-medium"
      data-glide-row={glides}
      render={<span />}
      variant="note"
    >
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
      data-glide-row="fold"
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

/** Pieces nobody is at, small, on the columns they stand in, as the list of `name`. */
function SmallRows({
  crew,
  actions,
  rows,
  name,
}: {
  readonly name: string;
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly rows: ReadonlyArray<CrewRow>;
}) {
  const press = pressOf(actions);
  return rows.length === 0 ? null : (
    <div aria-label={name} className="contents" role="list">
      {rows.map((row) => (
        <CrewRowLine key={row.id} person={personOf(crew, row)} press={press(row)} row={row} small />
      ))}
    </div>
  );
}

/**
 * The rows given on the columns they stand in, each with what it opens and, where its piece
 * stopped, its way on. What the crew is at before its pieces changes in place, step for step.
 */
function CrewRows({
  crew,
  actions,
  rows,
  asked,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly rows: ReadonlyArray<CrewRow>;
  readonly asked: boolean;
}) {
  const stops = pressesInRows(crew);
  const press = pressOf(actions);
  return (
    <div aria-label={CREW_TASK_WORDS.piecesNow} className="contents" data-crew-rows="" role="list">
      {rows.map((row) => {
        const stop = row.piece === null ? undefined : stops.get(row.piece.shows);
        return (
          <CrewRowLine
            asked={asked}
            key={row.id}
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
          <SmallRows
            actions={actions}
            crew={crew}
            name={CREW_TASK_WORDS.foldedLater(later.length)}
            rows={later}
          />
          {crewOverGroups(over).map(({ label, rows }) => (
            <div className="contents" key={label}>
              <GroupName glides={label}>{label}</GroupName>
              <SmallRows actions={actions} crew={crew} name={label} rows={rows} />
            </div>
          ))}
        </div>
      )}
    </CrewFold>
  );
}

interface CrewBodyProps {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  /** The rest of the plan stands unfolded from the first frame: a place opened to read all of it. */
  readonly open?: boolean | undefined;
  /** What stands between its people and its rows. */
  readonly children?: ReactNode;
}

export function CrewBody(props: CrewBodyProps) {
  return props.crew.lineUp === null ? <CrewListed {...props} /> : <CrewUnplanned {...props} />;
}

/** Until its lead has a plan: the crew as it was offered, and in its press's seat what it is at. */
function CrewUnplanned({ crew, actions, children }: CrewBodyProps) {
  const seat =
    crew.progress === null && crew.rests === null ? null : (
      <RunSeat nowMs={undefined} rests={crew.rests} run={crew.progress} />
    );
  return (
    <div className="@container grid min-w-0 gap-5 pt-2" data-crew-body="">
      <CrewProposed crew={crew} faceOpens={actions.faceOpens} named={false} />
      {seat === null && children == null ? null : (
        <div className="grid min-w-0 gap-2.5 empty:hidden">
          {seat}
          {children}
        </div>
      )}
    </div>
  );
}

function CrewListed({ crew, actions, open: opens = false, children }: CrewBodyProps) {
  const [pressed, setPressed] = useKeptOpen<boolean | null>("pieces", null);
  const open = pressed ?? opens;
  const onFold = () => setPressed(!open);
  const { rows, next, later, over } = crewBodyRows(crew);
  const stands = rows.length > 0;
  const folded = crewFoldWords({ later, over });
  // A piece that ends leaves its row for what is over: the others close up, and the next one comes.
  const body = useRef<HTMLDivElement>(null);
  const ids = (each: ReadonlyArray<CrewRow>) => each.map(({ id }) => id).join(" / ");
  useRowsGlide(body, `${ids(rows)} / next / ${ids(next)}`, { fresh: "fades" });
  // A plan that waits for its Accept is the whole list: nothing of it is next.
  const comes = next.some(({ piece }) => piece?.proposed !== true);
  // With rows under it the line only says how far the pieces are: their own line unfolds the rest.
  const lists = stands || next.length > 0;
  return (
    <div className="relative grid min-w-0 pt-2" data-crew-body="" ref={body}>
      <CrewSeated
        atTask={stands || comes}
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
                <CrewRows actions={actions} asked={children != null} crew={crew} rows={rows} />
              ) : null}
              {comes ? <GroupName glides="next">{CREW_TASK_WORDS.piecesNext}</GroupName> : null}
              <SmallRows
                actions={actions}
                crew={crew}
                name={CREW_TASK_WORDS.piecesNext}
                rows={next}
              />
            </div>
          ) : null}
          {lists && folded !== null ? (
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
  const { rows, next, later, over } = crewBodyRows(crew);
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
        later={[...rows, ...next, ...later]}
        open={open}
        over={over}
      />
    </div>
  );
}
