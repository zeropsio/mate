/**
 * A crew at its task, one body in every place that draws it: the card in its conversation, the crews'
 * card in the app bar, the work's sheets and the Crew tab. Its people on one line with how far its
 * pieces are; what of it waits on the reader or what its run says of itself, where the place stands it
 * there (`children`); a row for whoever works or asks, saying what they do at this moment; and one
 * quiet line for the rest of the plan, which unfolds it in place (`crewBodyRows`). At rest the rows
 * are gone and the figure at the end of the people's line opens the plan instead.
 */
import { CREW_TASK_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { useKeptOpen, useKeptPlace } from "../chat/keptOpens";
import { useCalmLine } from "../chat/useCalmLine";
import { Swap } from "../Swap";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { OpensSign } from "../ui/opens";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { PieceClock } from "../zerops/crew/PieceClock";
import { RunsOnGlyph } from "../zerops/crew/RunsOnMark";
import { FACE_GREY } from "../zerops/menuFace";
import { MateFace } from "../zerops/primitives";
import { crewBodyRows, crewRestWords, type CrewRow } from "./crewBody.logic";
import { CrewFold, CrewReportGroups } from "./CrewReport";
import {
  type CrewCardActions,
  type CrewCardPress,
  crewHoldsPieces,
  type CrewOnCard,
} from "./crewOnCard.logic";
import type { CrewRunMeter } from "./crewRunCard.logic";
import { CrewLine, CrewPiecesFold, CrewPressButton, pressesInRows } from "./CrewWorker";
import { PiecesMeter } from "./EndedRunRow";

/**
 * The row's columns: who, what is made, what they do now, how long, and that it opens. Too narrow for
 * all of it beside each other, what they do stands under the title.
 */
const ROW =
  "grid min-h-8 w-full min-w-0 grid-cols-[1.25rem_minmax(0,3fr)_minmax(0,2fr)_3rem_1rem] items-center gap-x-3 text-start @max-md:min-h-11 @max-md:grid-cols-[1.25rem_minmax(0,1fr)_auto_1rem] @max-md:content-center @max-md:gap-x-2.5";
/** A row's lit ground, 8 px past its words on both sides. */
const GROUND =
  "-mx-2 w-[calc(100%+1rem)] rounded-control px-2 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/piece:bg-item-hover";

/** Whom a row is about. */
interface RowPerson extends Pick<CrewOnCard["roster"][number], "name" | "tint"> {
  readonly runsOn?: CrewOnCard["roster"][number]["runsOn"] | undefined;
}

/** Who a row is about, at what they are at; a check once its piece is in, a cross where it was dropped. */
function RowMark({
  row,
  person,
}: {
  readonly row: CrewRow;
  readonly person: RowPerson | undefined;
}) {
  const { piece } = row;
  if (piece !== null && (piece.done || piece.dropped)) {
    const Icon = piece.dropped ? XIcon : CheckIcon;
    return <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
  }
  if (person === undefined)
    return row.works ? <Spinner aria-hidden="true" size="sm" tone="busy" /> : null;
  const { asks } = row;
  const failed = piece?.tone === "failed";
  return (
    <span className="relative flex shrink-0">
      <span className={cn("flex", row.rests && FACE_GREY)}>
        <MateFace
          ring={row.works}
          size={16}
          state={row.works ? "working" : asks ? "needs" : "idle"}
          tint={person.tint}
        />
      </span>
      {asks ? <Dot corner="top-end" tone="warning" /> : null}
      {failed ? <Dot corner="top-end" tone="danger" /> : null}
    </span>
  );
}

/** What a row says after its title, by its tone: asks the reader amber, broke red, else quiet. */
const saysInk = ({ piece, asks }: CrewRow): string =>
  asks || piece?.tone === "attention"
    ? "font-medium text-status-attention-text"
    : piece?.tone === "failed"
      ? "text-status-failed-text"
      : "text-muted-foreground";

/**
 * One row (`CrewRow`), a press where it opens something. Its step changes in place, on one line that
 * never moves the row. A stopped piece holds its reason and its press under it (`stop`).
 */
export function CrewRowLine({
  row,
  person,
  press,
  stop,
  arrives = false,
}: {
  readonly row: CrewRow;
  readonly person: RowPerson | undefined;
  /** It takes a place among rows that stand: it fades in there. */
  readonly arrives?: boolean;
  readonly press: ((from: HTMLElement) => void) | null;
  /** Its piece stopped: its way on, and what that press does. */
  readonly stop?:
    | { readonly press: CrewCardPress; readonly onPress: CrewCardActions["onPress"] }
    | undefined;
}) {
  const { piece, rests, time, title, works } = row;
  // Its steps come several in a second at times: one stands long enough to be read.
  const says = useCalmLine(row.says, row.says ?? "", !works);
  const over = piece !== null && (piece.done || piece.dropped);
  const why = stop === undefined ? null : (piece?.words ?? stop.press.about ?? null);
  const body = (
    <>
      <span className="flex items-center justify-center">
        <RowMark person={person} row={row} />
      </span>
      <span
        className={cn(
          "truncate text-body leading-5",
          rests ? "text-muted-foreground" : "text-foreground",
          piece?.dropped === true && "line-through",
          // With nothing said beside it the title has that room too.
          says === null && "@md:col-span-2",
        )}
      >
        {title}
      </span>
      <span
        className={cn(
          "flex min-w-0 items-center gap-1.5 text-caption leading-4.5 @max-md:col-start-2 @max-md:row-start-2",
          saysInk(row),
          says === null && "hidden",
        )}
        data-crew-doing=""
      >
        {works && person?.runsOn !== undefined ? <RunsOnGlyph runsOn={person.runsOn} /> : null}
        <Swap className="block min-w-0 flex-1 truncate" value={says ?? ""}>
          {says}
        </Swap>
      </span>
      <Text
        className="justify-self-end whitespace-nowrap @max-md:row-start-1 @max-md:col-start-3"
        render={<span />}
        variant="meta"
      >
        {time === null ? null : <PieceClock time={time} />}
      </Text>
      <span className="flex items-center justify-end @max-md:row-start-1 @max-md:col-start-4">
        {press === null ? null : <OpensSign />}
      </span>
    </>
  );
  // Whose it is and what runs them, which the face and the mark only hint at, and why it stands.
  const who = [
    person?.name,
    over ? undefined : person?.runsOn?.words,
    works || over ? undefined : piece?.words,
  ]
    .filter(Boolean)
    .join(" \u00b7 ");
  return (
    <div
      className={cn("grid min-w-0", arrives && "animate-arrive motion-reduce:animate-none")}
      data-crew-row={row.id}
      role="listitem"
    >
      <Tooltip disabled={who === ""}>
        <TooltipTrigger
          render={
            press === null ? (
              <div className={ROW} />
            ) : (
              <Button
                aria-label={[...new Set([title, person?.name, says])]
                  .filter(Boolean)
                  .join(" \u00b7 ")}
                className="group/piece flex w-full"
                onClick={(event) => press(event.currentTarget)}
                variant="bare"
              />
            )
          }
        >
          {press === null ? body : <span className={cn(ROW, GROUND)}>{body}</span>}
        </TooltipTrigger>
        <TooltipPopup className="max-w-sm" side="top">
          {/* The row cuts a long title, never this. */}
          {title === person?.name ? null : <span className="block">{title}</span>}
          <span className="block text-muted-foreground">{who}</span>
        </TooltipPopup>
      </Tooltip>
      {stop === undefined ? null : (
        <div
          className="grid min-w-0 items-center gap-x-4 gap-y-2 ps-8 pb-2 @md:grid-cols-[minmax(0,1fr)_auto]"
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

/** The rest of the plan as one quiet line, which unfolds it under itself. */
function RestLine({
  rest,
  open,
  onFold,
}: {
  readonly rest: ReadonlyArray<CrewRow>;
  readonly open: boolean;
  readonly onFold: () => void;
}) {
  const said = crewRestWords(rest);
  if (said === null) return null;
  return (
    <Button
      aria-expanded={open}
      aria-label={open ? CREW_TASK_WORDS.hidePieces : CREW_TASK_WORDS.showPieces}
      className="group/piece flex w-full"
      onClick={onFold}
      variant="bare"
    >
      <span
        className={cn(
          "flex min-h-8 min-w-0 items-center gap-2 text-start text-caption text-muted-foreground @max-md:min-h-11",
          GROUND,
        )}
      >
        <span className="shrink-0">{said.label}</span>
        {said.title === null ? null : <span className="min-w-0 truncate">{said.title}</span>}
        {said.more === 0 ? null : <span className="shrink-0">{`+${String(said.more)}`}</span>}
        <span className="flex-1" />
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </span>
    </Button>
  );
}

/** The rows given, each with what it opens and, where its piece stopped, its way on. */
function CrewRows({
  crew,
  actions: { onPiece, onPress, faceOpens },
  rows,
  arrived,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly rows: ReadonlyArray<CrewRow>;
  /** The rows that stood before; absent where none takes another's place. */
  readonly arrived?: ReadonlyArray<string>;
}) {
  const stops = pressesInRows(crew);
  const pressOf = ({ piece, who }: CrewRow): ((from: HTMLElement) => void) | null => {
    if (piece !== null && piece.opens !== null) return (from) => onPiece(piece, from);
    const opens = who === null ? null : (faceOpens?.(who) ?? null);
    return opens === null ? null : () => opens();
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]" data-crew-rows="" role="list">
      {rows.map((row) => {
        const stop = row.piece === null ? undefined : stops.get(row.piece.shows);
        return (
          <CrewRowLine
            arrives={arrived !== undefined && arrived.length > 0 && !arrived.includes(row.id)}
            key={row.id}
            person={crew.roster.find((each) => each.handle === row.who)}
            press={pressOf(row)}
            row={row}
            stop={stop === undefined ? undefined : { press: stop, onPress }}
          />
        );
      })}
    </div>
  );
}

/** The plan unfolded in place: the pieces given, or what its report tells of a run with none left. */
function CrewPlan({
  crew,
  actions,
  rest,
  open,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly rest: ReadonlyArray<CrewRow>;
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
        <CrewRows actions={actions} crew={crew} rows={rest} />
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
  const { rows, rest, places } = crewBodyRows(crew, stood);
  useEffect(() => {
    kept.set("places", places);
  }, [kept, places]);
  const stands = rows.length > 0;
  return (
    <div className="grid min-w-0" data-crew-body="">
      <CrewLine
        crew={crew}
        faceOpens={actions.faceOpens}
        // With rows under it the rest of the plan has a line of its own to open it.
        onFold={!stands && crewHoldsPieces(crew) ? onFold : null}
        open={open}
      />
      {children == null ? null : <div className="pt-4 pb-1 empty:hidden">{children}</div>}
      {!stands && !crewHoldsPieces(crew) ? null : (
        // Its rows measure the body itself: each place gives it other room.
        <div className="@container min-w-0 pt-2">
          {stands ? (
            <>
              <CrewRows actions={actions} arrived={stood} crew={crew} rows={rows} />
              <RestLine onFold={onFold} open={open} rest={rest} />
            </>
          ) : null}
          <CrewPlan actions={actions} crew={crew} open={open} rest={rest} />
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
  const { rows, rest } = crewBodyRows(crew, NO_ROWS);
  return (
    <div className="@container min-w-0">
      <span className="flex">
        <CrewPiecesFold onFold={() => setOpen(!open)} open={open}>
          <PiecesMeter meter={meter} />
        </CrewPiecesFold>
      </span>
      <CrewPlan actions={actions} crew={crew} open={open} rest={[...rows, ...rest]} />
    </div>
  );
}
