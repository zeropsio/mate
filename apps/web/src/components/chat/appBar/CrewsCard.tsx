/**
 * The Mate's crews under the top bar's faces: what the crew at work is making, read from the top
 * down in the order a person asks. The task and how far it is; what of it waits on the reader; the
 * pieces being made now; then, each on one quiet line, what comes next and who is free. The Mate's
 * other crews follow on a line each; they take turns, so one is at its task at most.
 *
 * A row's words are the work and its mark is who does it: whoever works stands large inside the
 * turning ring, whoever is free is a small pale face. One grid holds the whole card: a column of
 * marks, one edge every word starts on, and what ends a line.
 */
import { crewLights } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CrewPieceTime } from "@t3tools/client-runtime/zerops/crew/crewPieceTime";
import { CREW_WAITING_ON_YOU, CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  MATE_BAR_WORDS,
  type MateBarCrew,
  type MateBarRow,
  type MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import { ChevronDownIcon, PauseIcon, UsersIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { AnimatedHeight } from "~/components/AnimatedHeight";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Meter } from "~/components/ui/meter";
import { OpensSign } from "~/components/ui/opens";
import { PopoverClose } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { PieceClock } from "~/components/zerops/crew/PieceClock";
import { RunsOnMark } from "~/components/zerops/crew/RunsOnMark";
import { TurnClock } from "~/components/zerops/crew/TurnClock";
import { FACE_GREY } from "~/components/zerops/menuFace";
import { FaceCluster, MateFace } from "~/components/zerops/primitives";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type {
  CrewRunsOnMark,
  CrewRunsOnMarks,
} from "@t3tools/client-runtime/zerops/crew/crewRunsOn";

import { WorkLead, type MatePopoverRow } from "./AppBarPopovers";

/** A piece in hand: what is made, who makes it, and why it stands while nobody moves it. */
export interface CrewCardPiece {
  readonly taskId: string;
  /** What is made; a review of another's piece says so ("Review: Heart button"). */
  readonly title: string;
  readonly handle: string;
  /** Its crewmate's turn runs now. */
  readonly moves: boolean;
  /** Why it does not move; `null` while it does, or where nothing names it. */
  readonly why: string | null;
  /** How long it has taken so far (`crewPieceTime`). */
  readonly time: CrewPieceTime | null;
}

/** What a crew has on, as its Mate says it (`useCrewCardRuns`). */
export interface CrewCardRun {
  readonly pieces: ReadonlyArray<CrewCardPiece>;
  /** Everyone whose turn runs now, by handle: what they do this moment and since when. */
  readonly now: Readonly<
    Record<string, { readonly words: string | null; readonly since: string | null }>
  >;
  /** Its pieces that wait their turn, in the plan's order, each with the crewmate it is for. */
  readonly next: ReadonlyArray<{
    readonly taskId: string;
    readonly title: string;
    readonly handle: string;
  }>;
  /**
   * While no crewmate works: what the crew does by itself (`moves`: it gets the copies ready, checks
   * or adds the finished work), or what it stands for; `null` else.
   */
  readonly still: { readonly words: string; readonly moves: boolean } | null;
  /** It waits for another crew's turn to end: whose; `null` else. */
  readonly upNext: string | null;
  /** What each of its crewmates runs on, by handle. */
  readonly runsOn: CrewRunsOnMarks;
}

export interface CrewsCardPress {
  readonly label: string;
  readonly disabled: boolean;
  readonly onPress: (from: HTMLElement) => void;
}

/** One thing of a crew that waits on the reader (`useCrewWaits`), with the press that moves it on. */
export interface CrewCardWait {
  readonly crewId: string;
  readonly words: string;
  /** Whom it is about, by handle: who asks, everyone a limit holds, nobody for the run itself. */
  readonly who: ReadonlyArray<string>;
  /** The piece it is about, by name. */
  readonly about: string | null;
  /** Nothing is asked: the run is paused, and stands until the press. */
  readonly paused: boolean;
  readonly press: CrewsCardPress | null;
}

/** The card's grid: the marks' column (a face's ring, or a wider number), the words, the end. */
const GRID =
  "grid grid-cols-[minmax(2rem,max-content)_minmax(0,1fr)_minmax(3rem,max-content)] gap-x-3";
/** A line's ground, 8 px inside the card, its words 16. */
const GROUND = "col-span-full grid grid-cols-subgrid rounded-control px-2";

/** A line that opens something, or the same line where it opens nothing. */
function Line({
  className,
  picked = false,
  onOpen = null,
  children,
}: {
  readonly className?: string;
  readonly picked?: boolean;
  readonly onOpen?: (() => void) | null;
  readonly children: ReactNode;
}) {
  const ground = cn(GROUND, className, picked && "bg-item-selected");
  return onOpen === null ? (
    <div className={cn("mx-2", ground)}>{children}</div>
  ) : (
    <PopoverClose
      aria-current={picked ? "page" : undefined}
      onClick={onOpen}
      render={
        <Button
          className="group/line col-span-full mx-2 grid grid-cols-subgrid text-start"
          variant="bare"
        />
      }
    >
      <span
        className={cn(
          ground,
          "relative pe-8 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/line:bg-item-hover",
        )}
      >
        {children}
        <OpensSign className="absolute inset-y-0 end-2 my-auto" />
      </span>
    </PopoverClose>
  );
}

/** Who is on a line: the face in its ring, which fills the marks' column edge to edge. */
function Mark({
  face,
  state,
}: {
  readonly face: Pick<MateBarSeat, "tint" | "shape">;
  readonly state: "working" | "asks" | "rest" | "free";
}) {
  return (
    <span className="relative m-1 flex size-6 shrink-0 self-center">
      <span className={cn("flex", state === "rest" && FACE_GREY)}>
        <MateFace
          className="size-6"
          greets
          ring={state === "working"}
          shape={face.shape}
          size={24}
          state={state === "working" ? "working" : state === "asks" ? "needs" : "idle"}
          tint={face.tint}
        />
      </span>
      {state === "asks" ? <Dot corner="top-end" tone="warning" /> : null}
    </span>
  );
}

const SEP = " \u00b7 ";

/**
 * What a row says: the work whole, two lines at most, then who is on it, their agent's mark before
 * their name, and what they do now.
 */
function WorkWords({
  title,
  quiet = false,
  runsOn,
  who,
  doing,
}: {
  readonly title: string;
  readonly runsOn?: CrewRunsOnMark | undefined;
  /** Nobody moves it now. */
  readonly quiet?: boolean;
  /** Left out where the title is already their name. */
  readonly who: string | null;
  readonly doing: string | null;
}) {
  return (
    <span className="grid min-w-0">
      <span
        className={cn(
          "line-clamp-2 text-body leading-5",
          quiet ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {title}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-caption leading-4.5 text-muted-foreground">
        {runsOn === undefined ? null : <RunsOnMark quiet={quiet} runsOn={runsOn} />}
        <span className="truncate">{[who, doing].filter((part) => part !== null).join(SEP)}</span>
      </span>
    </span>
  );
}

/** Someone with work in hand, or who asks the reader something: the row opens their conversation. */
function CrewmateAtWork({
  seat,
  piece,
  now,
  runsOn,
  picked,
  onOpen,
  of = null,
}: {
  readonly seat: MateBarSeat;
  /** Its crew by name, where the row stands outside its crew's own block. */
  readonly of?: string | null;
  readonly piece: CrewCardPiece | undefined;
  readonly now: { readonly words: string | null; readonly since: string | null } | undefined;
  readonly runsOn: CrewRunsOnMark | undefined;
  readonly picked: boolean;
  readonly onOpen: (() => void) | null;
}) {
  // Its step changes with every tool it uses, so it is never the row's title: that would move the
  // rows under it each time.
  const doing = seat.working ? (now?.words ?? null) : seat.asks ? CREW_WAITING_ON_YOU : null;
  const who = of === null ? seat.name : `${seat.name} \u00b7 ${of}`;
  return (
    <Line className="items-start py-1.5" onOpen={onOpen} picked={picked}>
      <Mark face={seat} state={seat.asks ? "asks" : seat.working ? "working" : "rest"} />
      {piece === undefined ? (
        <WorkWords
          doing={[CREW_WORDS.seats[seat.kind], doing].filter((part) => part !== null).join(SEP)}
          runsOn={runsOn}
          title={seat.name}
          who={of}
        />
      ) : (
        <WorkWords
          doing={doing ?? piece.why}
          quiet={!seat.working && !seat.asks}
          runsOn={runsOn}
          title={piece.title}
          who={who}
        />
      )}
      {/* The piece's own time; one with no piece in hand, a lead above all, has its turn's. */}
      <Text className="justify-self-end leading-5" render={<span />} variant="meta">
        {piece !== undefined ? (
          piece.time === null ? null : (
            <PieceClock time={piece.time} />
          )
        ) : seat.working && now?.since != null ? (
          <TurnClock since={now.since} />
        ) : null}
      </Text>
    </Line>
  );
}

/** The one press that moves the crew on. */
function Press({
  press,
  variant,
}: {
  readonly press: CrewsCardPress | null;
  readonly variant: "primary" | "secondary";
}) {
  return press === null ? null : (
    <PopoverClose
      disabled={press.disabled}
      onClick={(event) => press.onPress(event.currentTarget)}
      render={<Button size="sm" variant={variant} />}
    >
      {press.label}
    </PopoverClose>
  );
}

/**
 * What waits on the reader, as a row of the same grid on the attention's ground: its words open the
 * conversation of the one who asks, its press answers.
 */
function WaitsForReader({
  crew,
  wait,
  first,
  of = null,
  onFace,
}: {
  readonly crew: MateBarCrew;
  readonly wait: CrewCardWait;
  /** The first of its crew: its press leads, the others' stand beside it quieter. */
  readonly first: boolean;
  readonly of?: string | null;
  readonly onFace: CrewPartProps["onFace"];
}) {
  const about = crew.seats.filter((seat) => wait.who.includes(seat.handle));
  const asker = about.length === 1 ? about[0] : undefined;
  // Whoever the words name already is not named again under them.
  const names = about.map((seat) => seat.name).filter((name) => !wait.words.includes(name));
  const said = [names.join(", "), wait.about, of].filter((part) => part !== null && part !== "");
  const onOpen = asker === undefined ? null : onFace(crew, asker.handle);
  const words = (
    <>
      {asker === undefined ? (
        <span className="flex size-8 shrink-0 items-center justify-center">
          <Dot tone="warning" />
        </span>
      ) : (
        <Mark face={asker} state="asks" />
      )}
      <span className="grid min-w-0 flex-1">
        <Text className="line-clamp-3" render={<span />} variant="heading">
          {wait.words}
        </Text>
        {said.length === 0 ? null : (
          <Text render={<span />} truncate variant="meta">
            {said.join(SEP)}
          </Text>
        )}
      </span>
    </>
  );
  return (
    <div className={cn("col-span-full px-2", first ? "pt-3" : "pt-1.5")}>
      <Card
        className="[--mark-ground:var(--color-status-attention-surface)]"
        tone="attention"
        variant="wash"
      >
        <div className="flex min-w-0 items-center gap-3 p-1.75">
          {onOpen === null ? (
            <span className="flex min-w-0 flex-1 items-center gap-3">{words}</span>
          ) : (
            <PopoverClose
              onClick={onOpen}
              render={<Button className="min-w-0 flex-1 text-start" variant="bare" />}
            >
              <span className="flex min-w-0 items-center gap-3">{words}</span>
            </PopoverClose>
          )}
          <Press press={wait.press} variant={first ? "primary" : "secondary"} />
        </div>
      </Card>
    </div>
  );
}

/**
 * A crewmate with nothing in hand: a small face and its name, still a way to it. Its colour goes
 * only beside a crew at its task, as in the bar.
 */
function FreeCrewmate({
  seat,
  quiet,
  picked,
  onOpen,
}: {
  readonly seat: MateBarSeat;
  readonly quiet: boolean;
  readonly picked: boolean;
  readonly onOpen: (() => void) | null;
}) {
  const body = (
    <>
      <span className={cn("flex", quiet && !picked && FACE_GREY)}>
        <MateFace className="size-4.5" shape={seat.shape} size={20} state="idle" tint={seat.tint} />
      </span>
      {seat.name}
    </>
  );
  return onOpen === null ? (
    <Text className="flex h-7 items-center gap-1 px-2" render={<span />} variant="remark">
      {body}
    </Text>
  ) : (
    <PopoverClose
      aria-current={picked ? "page" : undefined}
      onClick={onOpen}
      render={
        <Button className="group/row" size="xs" variant={picked ? "secondary" : "ghost-aside"} />
      }
    >
      {body}
    </PopoverClose>
  );
}

/** How far a crew's run is, on the words' column and the ends': its pieces in the Mate's code, of its plan's. */
function RunMeter({ crew }: { readonly crew: MateBarCrew }) {
  return crew.progress === undefined ? null : (
    <>
      <Meter
        className="col-start-2 mt-2 self-center"
        size="md"
        tone={crew.paused === true ? "neutral" : "primary"}
        value={crew.progress.done / Math.max(1, crew.progress.total)}
      />
      <Text className="mt-2 justify-self-end" render={<span />} variant="meta">
        <span className="text-foreground">{crew.progress.done}</span>
        {` of ${String(crew.progress.total)}`}
      </Text>
    </>
  );
}

/** Whose piece it is, before its title: its face in the plan's own colour, its name on hover. */
function BuilderFace({ seat }: { readonly seat: MateBarSeat | undefined }) {
  return seat === undefined ? (
    <span aria-hidden="true" className="size-4.5 shrink-0" />
  ) : (
    <Tooltip>
      <TooltipTrigger
        aria-label={seat.name}
        render={<span className="flex size-4.5 shrink-0" role="img" />}
      >
        <MateFace className="size-4.5" shape={seat.shape} size={20} state="idle" tint={seat.tint} />
      </TooltipTrigger>
      <TooltipPopup>{seat.name}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * What the plan holds after the pieces in hand, each led by the crewmate it is for: the first, and
 * on a press the rest under it.
 */
function NextPieces({
  crew,
  next,
}: {
  readonly crew: MateBarCrew;
  readonly next: CrewCardRun["next"];
}) {
  const [open, setOpen] = useState(false);
  const [first, ...later] = next;
  if (first === undefined) return null;
  const titled = (piece: CrewCardRun["next"][number]) => (
    <span className="flex min-w-0 items-center gap-1">
      <BuilderFace seat={crew.seats.find((seat) => seat.handle === piece.handle)} />
      <Text render={<span />} truncate variant="remark">
        {piece.title}
      </Text>
    </span>
  );
  const line = (
    <>
      <Text render={<span />} variant="meta">
        Next
      </Text>
      {titled(first)}
      {later.length === 0 ? null : (
        <Text className="flex items-center gap-1 justify-self-end" render={<span />} variant="meta">
          {open ? null : `+${String(later.length)}`}
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 transition-transform duration-200 ease-out-strong motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </Text>
      )}
    </>
  );
  return (
    <>
      {later.length === 0 ? (
        <div className={cn("mx-2 items-center py-1", GROUND)}>{line}</div>
      ) : (
        <Button
          aria-expanded={open}
          className="group/line col-span-full mx-2 grid grid-cols-subgrid text-start"
          onClick={() => setOpen(!open)}
          variant="bare"
        >
          <span
            className={cn(
              GROUND,
              "items-center py-1 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/line:bg-item-hover",
            )}
          >
            {line}
          </span>
        </Button>
      )}
      {open
        ? later.map((piece, index) => (
            <div
              className={cn(
                "mx-2 items-center py-1 motion-safe:animate-arrive",
                // The open list is a group of its own: who is free stands apart from it.
                index === later.length - 1 && "mb-2",
                GROUND,
              )}
              key={piece.taskId}
            >
              <span className="col-span-2 col-start-2 flex min-w-0">{titled(piece)}</span>
            </div>
          ))
        : null}
    </>
  );
}

/**
 * Who of a crew stands on a row: whoever works, has a piece in hand or asks the reader something. Whom
 * the wait on the reader is about already stands with it, and nobody of either is free. While the
 * crew only gets its copies ready, that is its one line, not a row for each builder.
 */
function handsOf(
  crew: MateBarCrew,
  run: CrewCardRun | undefined,
  waits: ReadonlyArray<CrewCardWait>,
) {
  const pieceOf = (seat: MateBarSeat) =>
    run?.pieces.find((piece) => piece.handle === seat.handle && piece.moves === seat.working);
  const said = (seat: MateBarSeat) => waits.some((wait) => wait.who.includes(seat.handle));
  const atWork = crew.seats.filter((seat) =>
    seat.working
      ? run?.still?.moves !== true
      : !said(seat) && (seat.asks || pieceOf(seat) !== undefined),
  );
  return {
    atWork,
    free: crew.seats.filter((seat) => !atWork.includes(seat) && !said(seat)),
    pieceOf,
  };
}

interface CrewPartProps {
  readonly crew: MateBarCrew;
  readonly run: CrewCardRun | undefined;
  readonly row: MatePopoverRow | null;
  readonly waits: ReadonlyArray<CrewCardWait>;
  readonly picked: string | null;
  readonly onFace: (crew: MateBarCrew, handle: string) => (() => void) | null;
  /** Opens this crew in the Crew tab; `null` where this conversation's panel shows none. */
  readonly onOpen: (() => void) | null;
}

/** What the crew does by itself, or stands for, with the press that moves it on. */
function CrewStill({
  crew,
  still,
  press,
}: {
  readonly crew: MateBarCrew;
  readonly still: NonNullable<CrewCardRun["still"]>;
  readonly press: CrewsCardPress | null;
}) {
  return (
    <Line className="items-center py-1.5">
      <span className="flex size-8 items-center justify-center text-muted-foreground">
        {still.moves ? (
          <Spinner aria-hidden="true" size="sm" tone="busy" />
        ) : crew.paused === true ? (
          <PauseIcon aria-hidden="true" className="size-3.5 fill-current" />
        ) : (
          <Dot hollow size="md" tone="neutral" />
        )}
      </span>
      <span className={cn("text-body leading-5", press === null && "col-span-2")}>
        {still.words}
      </span>
      <Press press={press} variant="secondary" />
    </Line>
  );
}

/** What waits on the reader in a crew, then what is being made now, a row each. */
function CrewHands({
  of = null,
  crew,
  run,
  waits,
  picked,
  onFace,
}: Omit<CrewPartProps, "row" | "onOpen"> & { readonly of?: string | null }) {
  const { atWork, pieceOf } = handsOf(crew, run, waits);
  // A pause is what the crew stands for, whoever in it asks: it stands first, with its Resume.
  // Anything else that waits on the reader is said with them, and a piece that says why it stands
  // says it for its crew.
  const pause = waits.find((wait) => wait.paused) ?? null;
  const asked = waits.filter((wait) => !wait.paused);
  const still = pause === null ? (run?.still ?? null) : { words: pause.words, moves: false };
  const said =
    pause === null &&
    (asked.length > 0 ||
      atWork.some(
        (seat) =>
          seat.working || seat.asks || (still !== null && pieceOf(seat)?.why === still.words),
      ));
  const lines = cn("col-span-full grid grid-cols-subgrid", of === null && "pt-2");
  return (
    <>
      {still === null || said ? null : (
        <div className={lines}>
          <CrewStill crew={crew} press={pause?.press ?? null} still={still} />
        </div>
      )}
      {asked.map((wait, index) => (
        <WaitsForReader
          crew={crew}
          first={index === 0}
          key={wait.who.join(" ")}
          of={of}
          onFace={onFace}
          wait={wait}
        />
      ))}
      {atWork.length === 0 ? null : (
        <div
          className={cn(
            "gap-y-0.5",
            still === null || said ? lines : "col-span-full grid grid-cols-subgrid",
          )}
        >
          {atWork.map((seat) => (
            <CrewmateAtWork
              key={seat.handle}
              now={run?.now[seat.handle]}
              runsOn={run?.runsOn[seat.handle]}
              of={of}
              onOpen={onFace(crew, seat.handle)}
              picked={picked === seat.handle}
              piece={pieceOf(seat)}
              seat={seat}
            />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Crewmates with nothing in hand, side by side on the words' edge; called free only beside others
 * at work, where a paused or a waiting crew's are not.
 */
function FreeCrewmates({
  crew,
  seats,
  under,
  named = false,
  picked,
  onFace,
}: {
  readonly crew: MateBarCrew;
  readonly seats: ReadonlyArray<MateBarSeat>;
  /** What they stand under: a task's words, or their crew's name at the card's edge. */
  readonly under: "task" | "name";
  readonly named?: boolean;
  readonly picked: string | null;
  readonly onFace: CrewPartProps["onFace"];
}) {
  return seats.length === 0 ? null : (
    <Line className="items-start">
      {named ? (
        <Text className="leading-7 sm:leading-6" render={<span />} variant="meta">
          Free
        </Text>
      ) : null}
      <span
        className={cn(
          "-mx-2 flex min-w-0 flex-wrap",
          under === "task" ? "col-span-2 col-start-2" : "col-span-full",
        )}
      >
        {seats.map((seat) => (
          <FreeCrewmate
            key={seat.handle}
            onOpen={onFace(crew, seat.handle)}
            picked={picked === seat.handle}
            // One whose copy is on its way is not at rest: it keeps its colour, as in the bar.
            quiet={
              !seat.working &&
              (crew.doing.kind === "at-work" || crew.seats.some((each) => each.working))
            }
            seat={seat}
          />
        ))}
      </span>
    </Line>
  );
}

/** A crew at its task: the task whole and how far it is, who is on what, what is next, who is free. */
function CrewAtTask({
  named,
  ...part
}: CrewPartProps & {
  readonly row: MatePopoverRow;
  /** The Mate has several crews: the task says whose it is. */
  readonly named: boolean;
}) {
  const { crew, run, row, waits, picked, onFace } = part;
  const { atWork, free } = handsOf(crew, run, waits);
  return (
    <section aria-label={crew.name} className={cn(GRID, "min-w-0 pt-2 pb-3")}>
      <Line className="items-start py-2" onOpen={row.onOpen}>
        <span className="flex h-6 items-center">
          {row.waits ? (
            <WaitsOnYou>
              <WorkLead row={row} />
            </WaitsOnYou>
          ) : (
            <WorkLead row={row} />
          )}
        </span>
        <span className="col-span-2 grid min-w-0">
          <Text className="line-clamp-3" render={<h4 />} variant="headline">
            {row.title}
          </Text>
          {named ? (
            <Text render={<span />} truncate variant="meta">
              {crew.name}
            </Text>
          ) : null}
        </span>
        <RunMeter crew={crew} />
      </Line>
      <CrewHands {...part} />
      {run?.next[0] === undefined && free.length === 0 ? null : (
        <div className="col-span-full grid grid-cols-subgrid gap-y-0.5 pt-2.5">
          <NextPieces crew={crew} next={run?.next ?? []} />
          <FreeCrewmates
            crew={crew}
            named={atWork.some((seat) => seat.working)}
            onFace={onFace}
            picked={picked}
            seats={free}
            under="task"
          />
        </div>
      )}
    </section>
  );
}

/**
 * Someone of a crew with no task: the row they will work on, with nothing on it yet. What they do in
 * the crew stands after their name, what they run on at the line's end.
 */
function CrewmateAtRest({
  seat,
  runsOn,
  picked,
  onOpen,
}: {
  readonly seat: MateBarSeat;
  readonly runsOn: CrewRunsOnMark | undefined;
  readonly picked: boolean;
  readonly onOpen: (() => void) | null;
}) {
  return (
    <Line className="items-center" onOpen={onOpen} picked={picked}>
      <Mark face={seat} state="free" />
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="truncate text-body leading-5">{seat.name}</span>
        <Text className="shrink-0" render={<span />} variant="meta">
          {CREW_WORDS.seats[seat.kind]}
        </Text>
      </span>
      <span className="flex justify-self-end">
        {runsOn === undefined ? null : <RunsOnMark runsOn={runsOn} />}
      </span>
    </Line>
  );
}

/**
 * A Mate's one crew with no task: the place its task goes (`slot`), where its task stands once it
 * works, then what of it waits on the reader, then its people, a row each in the order the work
 * flows. Where nothing can be given, the crew's name stands there.
 */
function CrewAlone({ slot, ...part }: CrewPartProps & { readonly slot: ReactNode }) {
  const { crew, run, waits, picked, onFace } = part;
  const { free } = handsOf(crew, run, waits);
  return (
    <section aria-label={crew.name} className={cn(GRID, "min-w-0 pt-2 pb-2")}>
      {slot === null ? (
        <Line className="items-center py-2">
          <Text className="col-span-3" render={<h4 />} truncate variant="headline">
            {crew.name}
          </Text>
        </Line>
      ) : (
        <div className="col-span-full grid min-w-0">{slot}</div>
      )}
      <CrewHands {...part} />
      <span aria-hidden="true" className="col-span-full h-1" />
      {free.map((seat) => (
        <CrewmateAtRest
          key={seat.handle}
          onOpen={onFace(crew, seat.handle)}
          picked={picked === seat.handle}
          runsOn={run?.runsOn[seat.handle]}
          seat={seat}
        />
      ))}
    </section>
  );
}

/**
 * One of several crews that is not at a task: whoever of it is busy for the reader or asks them, a
 * row each by the crew's name; the task it has up next and after whom; else its name, and that it
 * is free.
 */
function CrewWaiting({ quiet, ...part }: CrewPartProps & { readonly quiet: boolean }) {
  const { crew, run, row, waits, onOpen } = part;
  const busy = waits.length > 0 || handsOf(crew, run, waits).atWork.length > 0;
  const lead = (
    <span className="flex size-8 items-center justify-center">
      <CrewFaces crew={crew} quiet={quiet} />
    </span>
  );
  return (
    <>
      {busy ? <CrewHands {...part} of={crew.name} /> : null}
      {row !== null ? (
        <Line className="items-start py-1.5" onOpen={row.onOpen}>
          {lead}
          <span className="col-span-2 grid min-w-0">
            <WorkWords
              doing={run?.upNext ?? row.word ?? null}
              quiet
              title={row.title}
              who={crew.name}
            />
          </span>
        </Line>
      ) : busy ? null : (
        <Line className="items-center py-1" onOpen={onOpen}>
          {lead}
          <span className="truncate text-body leading-5">{crew.name}</span>
          <Text className="justify-self-end" render={<span />} variant="meta">
            {crew.doing.kind === "setting-up" ? CREW_WORDS.settingUp : "Free"}
          </Text>
        </Line>
      )}
    </>
  );
}

/** Up to three of a crew's faces as its mark: grey beside another crew that works, as in the bar. */
function CrewFaces({ crew, quiet }: { readonly crew: MateBarCrew; readonly quiet: boolean }) {
  const { faces } = crewLights(
    crew.seats.map((seat) => ({ ...seat, state: "idle" as const })),
    { on: quiet, room: 3 },
  );
  return <FaceCluster faces={faces} ground="popover" size={32} />;
}

const NOTHING_WAITS: ReadonlyArray<CrewCardWait> = [];

export function CrewsCard({
  mateName,
  crews,
  crewmate = null,
  waits = NOTHING_WAITS,
  runs,
  onFace,
  onCrew,
  onCrewTab,
  rowOf,
  resting,
}: {
  readonly mateName: string;
  /** The Mate's crews in the order they were made (`mateBar`). */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** What each crew has on, by crew (`useCrewCardRuns`); a crew with nothing on has none. */
  readonly runs?: Readonly<Record<string, CrewCardRun>> | undefined;
  /** Everything of the crews that waits on the reader, what moves a crew on first (`useCrewWaits`). */
  readonly waits?: ReadonlyArray<CrewCardWait>;
  /** The crewmate whose conversation is open: its row stands marked. */
  readonly crewmate?: { readonly crewId: string; readonly handle: string } | null;
  /**
   * A crewmate's press (`useOpenCrewSeat`): where `crewSeatOpens` says, `null` where it opens
   * nothing here, and its row is no press.
   */
  readonly onFace: (crew: MateBarCrew, handle: string) => (() => void) | null;
  /** Opens one of the crews in the Crew tab; `null` where the panel shows no Crew tab. */
  readonly onCrew: ((crewId: string) => void) | null;
  /** Opens the Crew tab, where crews are made, changed and given tasks; `null` where none shows. */
  readonly onCrewTab: (() => void) | null;
  /** A crew's task as the Mate's work list draws it, and where its press goes. */
  readonly rowOf: (row: MateBarRow) => MatePopoverRow;
  /**
   * What stands where the task of the Mate's one crew will, while it has none (`CrewRestingTask`):
   * *Give it a task*, its set-up, or its name.
   */
  readonly resting?: ((crew: MateBarCrew) => ReactNode) | undefined;
}) {
  const several = crews.length > 1;
  const partOf = (crew: MateBarCrew): CrewPartProps => ({
    crew,
    onFace,
    onOpen: onCrew === null ? null : () => onCrew(crew.id),
    picked: crewmate?.crewId === crew.id ? crewmate.handle : null,
    row: crew.work === null ? null : rowOf(crew.work),
    run: runs?.[crew.id],
    waits: waits.filter((wait) => wait.crewId === crew.id),
  });
  // A Mate's crews take turns, so one is at its task at most. It heads the card; only a crew that
  // asks the reader something outside a task comes before it. The rest keep the order they were
  // made in, whatever they do, so nothing changes places while the card stands open.
  const main = crews.find((crew) => crew.doing.kind === "at-work" && crew.work !== null);
  const asksOf = (crew: MateBarCrew) =>
    waits.some((wait) => wait.crewId === crew.id) || crew.seats.some((seat) => seat.asks);
  const others = crews.filter((crew) => crew !== main);
  const asking = several ? others.filter(asksOf) : [];
  const rest = others.filter((crew) => !asking.includes(crew));
  const quiet = main !== undefined || crews.some((crew) => crew.seats.some((seat) => seat.working));
  const task = main === undefined ? null : partOf(main);
  return (
    <div
      aria-label={MATE_BAR_WORDS.crews(mateName)}
      className="flex max-h-[inherit] w-104 max-w-full flex-col [--mark-ground:var(--color-popover)] [--menu-ground:var(--color-popover)]"
      role="group"
    >
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <AnimatedHeight>
          {asking.length === 0 ? null : (
            <>
              <div className={cn(GRID, "pt-1 pb-2")}>
                {asking.map((crew) => (
                  <CrewWaiting key={crew.id} quiet={quiet} {...partOf(crew)} />
                ))}
              </div>
              {main === undefined && rest.length === 0 ? null : <Separator />}
            </>
          )}
          {task === null || task.row === null ? null : (
            <CrewAtTask {...task} named={several} row={task.row} />
          )}
          {rest.length === 0 ? null : several ? (
            <>
              {main === undefined ? null : <Separator />}
              <div className={cn(GRID, "py-2")}>
                {rest.map((crew) => (
                  <CrewWaiting key={crew.id} quiet={quiet} {...partOf(crew)} />
                ))}
              </div>
            </>
          ) : (
            rest.map((crew) => (
              <CrewAlone key={crew.id} slot={resting?.(crew) ?? null} {...partOf(crew)} />
            ))
          )}
        </AnimatedHeight>
      </div>
      {onCrewTab === null ? null : (
        <>
          <Separator />
          <div className="flex shrink-0 p-1.5">
            <PopoverClose onClick={onCrewTab} render={<Button size="sm" variant="ghost" />}>
              <UsersIcon aria-hidden="true" />
              {MATE_BAR_WORDS.crewTab}
            </PopoverClose>
          </div>
        </>
      )}
    </div>
  );
}
