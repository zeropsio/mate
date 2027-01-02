/**
 * The change card's one seat: a single press, the same element from the first request until the work
 * is live, which says what happens on itself. It waits dimmed, turns once pressed, runs a check
 * with its steps, its clock and its line, becomes Merge, then the release, and nothing beside it
 * moves. While its Mate works on it, a wide card's seat says so in the same box, flat, in place of
 * a press nobody can make. After it the quiet ask to change it keeps its own place (its icon on a
 * phone's card), then what opens the work itself (`opens`), so what can be done with it stands
 * together; what else there is to know stands beside them (`CardWords`), or on a narrow card beside
 * its stop.
 */
import { PROCESS_PRESS_WORDS, STOP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  CHANGE_CARD_WORDS,
  cardRun,
  type CardPress,
  pastLabel,
  type ChangeCardModel,
  type ChangeCardRun,
  type PathStop,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ProcessAct } from "@t3tools/client-runtime/zerops/work/processSteps";
import { releaseLine } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { ChevronDownIcon, ChevronRightIcon, MessageCircleIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { Dot } from "~/components/ui/dot";
import { Menu, MenuTrigger } from "~/components/ui/menu";
import { Meter } from "~/components/ui/meter";
import { formatElapsed, progressFraction } from "~/components/ui/progress.logic";
import { Spinner } from "~/components/ui/spinner";
import { Swap } from "~/components/Swap";
import { Text } from "~/components/ui/text";
import { TooltipWhole } from "~/components/ui/tooltip";
import { useForwardOnly } from "~/components/ui/useForwardOnly";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { MateFace, PersonAvatar } from "../primitives";
import {
  Destinations,
  type DrawnPress,
  type PressStanding,
  PressTip,
  usePathPress,
} from "./PathPresses";

/** What a surface says of the reader's press: why it cannot be sent, or what came of it. */
export type PressSaid = {
  readonly line: string;
  readonly failed: boolean;
  /** Asks HQ again what came of it, where every act waits on that answer. */
  readonly onAskAgain?: (() => void) | undefined;
};

/**
 * What ends the row when it has room: the ▾, the ask, Open. Its room opens and closes beside the
 * press; `rests`, its room while it is closed, where the press beside it must keep its own width.
 */
function SeatEnd({
  open,
  width,
  rests = "w-0",
  children,
}: {
  readonly open: boolean;
  readonly width: string;
  readonly rests?: string;
  readonly children: ReactNode;
}) {
  return (
    <span
      className={cn(
        // Cut past its own edges only: a dot on a press's corner stands over them.
        "flex shrink-0 justify-end overflow-clip [overflow-clip-margin:0.25rem] transition-[width,opacity] duration-260 ease-out-strong motion-reduce:transition-none",
        open ? width : cn("opacity-0", rests),
      )}
      inert={!open}
    >
      {children}
    </span>
  );
}

/**
 * The thin line along the foot of the seat while it runs: how far it has got where its steps or its
 * usual time say so (`label`), else its bare track, never a guessed share. It is what tells what
 * runs from the quiet press beside it. Run out, it leaves.
 */
function RunLine({
  at,
  parts,
  runs,
  label,
}: {
  readonly at: number;
  /** The steps it counts: the line is cut into as many. */
  readonly parts: number | undefined;
  readonly runs: boolean;
  /** What it measures; none where nothing says how far. */
  readonly label: string | undefined;
}) {
  return (
    <span
      className={cn(
        "absolute inset-x-0 bottom-0 transition-opacity duration-200 motion-reduce:transition-none",
        !runs && "opacity-0 delay-260",
      )}
    >
      <Meter label={label} parts={parts} size="xs" tone="primary" value={at} />
    </span>
  );
}

/** How far the run has got, where its steps or its usual time say, never a step back. */
function useRunAt(
  run: ChangeCardRun | undefined,
  /** Where its steps are counted (a release's), how far they are. */
  counted: number | undefined,
  nowMs: number,
  passed: boolean,
): number {
  const elapsedMs = run?.startedAt === undefined ? null : nowMs - Date.parse(run.startedAt);
  const at = useForwardOnly(
    run === undefined
      ? 0
      : counted !== undefined
        ? counted
        : progressFraction({
            at: run.at,
            count: run.steps.length,
            state: "running",
            estimateMs: null,
            paceMs: run.usualMs ?? null,
            elapsedMs,
          }),
    run === undefined ? "none" : `${run.label}:${run.startedAt ?? ""}`,
  );
  // A run that ends leaves its line where it stood; one that passed runs it out first.
  const [last, setLast] = useState(at);
  if (run !== undefined && at !== last) setLast(at);
  return run !== undefined ? at : passed ? 1 : last;
}

/**
 * What runs, or what is waited for, where the reader's own step stood (`CrewTurn`): the same box
 * and height on the quiet ground, so nothing under it moves as a press is taken and what it started
 * steps on. While it runs, its line runs along its foot and its clock stands at its end; what only
 * waits has neither.
 */
export function RunSeat({
  run,
  rests,
  nowMs,
  children,
}: {
  /** A way out of it, at its end. */
  readonly children?: ReactNode;
  readonly run: ChangeCardRun | null;
  /** What it waits for, while nothing runs. */
  readonly rests: string | null;
  readonly nowMs: number | undefined;
}) {
  const clock = useSecondsNowMs(run?.startedAt !== undefined && nowMs === undefined);
  const now = nowMs ?? clock;
  const at = useRunAt(run ?? undefined, undefined, now, false);
  const words = (run === null ? rests : run.steps[run.at]) ?? run?.label ?? "";
  return (
    <Card data-run-seat="" size="sm" tone="quiet" variant="wash">
      <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-card">
        <RunLine
          at={run?.meter === true ? at : 0}
          label={run?.meter === true ? run.label : undefined}
          parts={undefined}
          runs={run !== null}
        />
      </span>
      {/* As tall as the presses it stands in for, under a finger too. */}
      <div className="flex min-h-8 min-w-0 items-center gap-3 text-body pointer-coarse:min-h-11 pointer-coarse:text-prose">
        <Swap className="flex min-w-0 flex-1" value={words}>
          <span className="block min-w-0 text-pretty pointer-coarse:leading-5.5">{words}</span>
        </Swap>
        {run?.startedAt === undefined ? null : (
          <Text className="shrink-0 tabular-nums" render={<span />} variant="meta">
            {formatElapsed(now - Date.parse(run.startedAt))}
          </Text>
        )}
        {children}
      </div>
    </Card>
  );
}

/** A label on a phone's card: whole on two lines where one is too short for it. */
const TWO_LINES = "@max-md:pointer-coarse:text-balance @max-md:pointer-coarse:whitespace-normal";

/** The first ask for its merge stands in Merge's place, and as loud; asked once, another is quieter. */
const lookOf = (press: DrawnPress, { mergeAsking }: ChangeCardModel): "primary" | "secondary" =>
  press.look === "primary" || (press.act === "ask-merge" && mergeAsking?.asked.length === 0)
    ? "primary"
    : "secondary";

/**
 * What its Mate does now, in HQ's short words, where the seat holds a press nobody can make.
 */
export const seatSaysWork = (
  { status, press }: ChangeCardModel,
  presses: ReadonlyArray<CardPress>,
): string | undefined => {
  const says =
    status?.who?.at === "work" && presses.length === 0 && press !== undefined && "held" in press
      ? (status.short?.says ?? status.says)
      : undefined;
  return says && `${says.charAt(0).toUpperCase()}${says.slice(1)}`;
};

/** A sentence alone beside the presses stands like a label; two keep their full stops. */
const loneSentence = (says: string | undefined): string | undefined =>
  says?.endsWith(".") && !/[.!?] /u.test(says) ? says.slice(0, -1) : says;

/** What the line beside the seat has left to say, where the seat says what its Mate does. */
export const seatLeaves = (
  model: ChangeCardModel,
  presses: ReadonlyArray<CardPress>,
): string | undefined => {
  const seat = seatSaysWork(model, presses);
  return seat === undefined ? undefined : pastLabel(seat, model.status?.says ?? "");
};

export function ChangeSeat({
  model,
  open,
  opens,
  opened = false,
  mate,
  presses,
  ask,
  pressing,
  standingOf,
  nowMs,
  onPress,
  onHover,
  docked = false,
  children,
}: {
  readonly model: ChangeCardModel;
  /** The card holds a press: gone with the last step, the seat keeps its words as its room folds. */
  readonly open: boolean;
  /** What opens the work where it runs (`OpenApp`), the last of its presses. */
  readonly opens?: ReactNode;
  /** It runs somewhere now; gone, its press stands while its room folds. */
  readonly opened?: boolean;
  /** Who is asked to change it. */
  readonly mate: string;
  /** The reader's presses at this stop, the one the seat takes first. */
  readonly presses: ReadonlyArray<DrawnPress>;
  /** The ask to change it; its place stands while `model.reply` holds it. */
  readonly ask: DrawnPress | undefined;
  readonly pressing: boolean;
  readonly standingOf: ((act: ProcessAct) => PressStanding) | undefined;
  readonly nowMs: number | undefined;
  readonly onPress: (press: CardPress) => void;
  readonly onHover: (press: CardPress | undefined) => void;
  /** At its sheet's foot: nothing stands beside it, so it takes its own width sooner. */
  readonly docked?: boolean | undefined;
  /** What stands beside the presses on a wide card (`CardWords`). */
  readonly children?: ReactNode;
}) {
  const { press } = model;
  const turning = press !== undefined && "running" in press ? press.running : undefined;
  const run = press !== undefined && "runs" in press ? cardRun(model) : undefined;
  const clock = useSecondsNowMs(run?.startedAt !== undefined && nowMs === undefined);
  const now = nowMs ?? clock;
  const [lead, ...others] = presses;
  const waitsPress = (one: CardPress) => pressing || standingOf?.(one.act) === "waits";
  const heldPress = (one: CardPress) => typeof standingOf?.(one.act) === "object";
  const passed = model.stop === 1 && lead?.act === "merge";
  const { done = 0, total } = (run === undefined ? undefined : model.status?.meter) ?? {};
  const line = total === undefined ? undefined : releaseLine({ done, total });
  const at = useRunAt(run, line?.at, now, passed);

  const says =
    turning ??
    (press !== undefined && "runs" in press ? press.runs : undefined) ??
    lead?.label ??
    (press !== undefined && "held" in press ? press.held : undefined);
  const works = docked ? undefined : seatSaysWork(model, presses);
  // A sheet's foot with nothing to open has the room for the ask's word at every width.
  const worded = docked && !opened;
  const [said, setSaid] = useState(says ?? "");
  if (says !== undefined && says !== said) setSaid(says);
  // Counted steps are the line's own parts: figures beside them would say them twice.
  const [parts, setParts] = useState(line?.parts);
  if (run !== undefined && line?.parts !== parts) setParts(line?.parts);
  // A project's first check has nothing to say how far it is.
  const [metered, setMetered] = useState(run?.meter === true);
  if (run !== undefined && (run.meter === true) !== metered) setMetered(run.meter === true);
  const beside =
    run?.startedAt === undefined ? undefined : formatElapsed(now - Date.parse(run.startedAt));

  const caret = turning === undefined && run === undefined && others.length > 0;
  const pointer = usePathPress(turning === undefined ? lead : undefined, onHover, onPress);
  const asks = ask !== undefined && model.reply === "free" && turning === undefined && !pressing;
  return (
    <div className="flex min-w-0 items-center" data-change-seat="">
      <span
        className={cn(
          "flex min-w-0 items-center",
          !open
            ? "w-0 overflow-hidden opacity-0"
            : docked
              ? "flex-1 @md:w-52 @md:flex-none"
              : "flex-1 @2xl:w-52 @2xl:flex-none",
        )}
        inert={!open}
      >
        <PressTip does={turning === undefined && run === undefined ? lead?.does : undefined}>
          <Button
            aria-disabled={(lead !== undefined && heldPress(lead)) || undefined}
            className="min-w-0 flex-1"
            data-change-lead=""
            disabled={lead === undefined || turning !== undefined || waitsPress(lead)}
            shape={caret ? "joined-start" : "rectangle"}
            size="seat"
            variant={
              turning !== undefined
                ? "primary"
                : run !== undefined || works !== undefined
                  ? "run"
                  : lead === undefined
                    ? "secondary"
                    : lookOf(lead, model)
            }
            {...pointer}
          >
            <RunLine
              at={metered || (run === undefined && passed) ? at : 0}
              label={run?.meter === true ? said : undefined}
              parts={parts}
              runs={run !== undefined}
            />
            {turning === undefined ? null : <Spinner />}
            <span
              className={cn(
                "flex min-w-0 items-center gap-2",
                // Its words come whole before its clock: with no room for both, the clock wraps out
                // of the one line that shows.
                run !== undefined &&
                  "h-lh flex-1 flex-wrap content-start overflow-hidden text-start text-line text-foreground tabular-nums",
                // Three presses share a phone's line, each 44 px high: a long label takes two short
                // lines there, and a check's clock the line under its words.
                !docked && "@max-md:pointer-coarse:max-h-8 @max-md:pointer-coarse:leading-4",
                !docked && run !== undefined && "@max-md:pointer-coarse:h-auto gap-y-0",
                // What a Mate does starts where a check's words do.
                works !== undefined && "@2xl:flex-1 @2xl:text-line",
              )}
            >
              {/* A count that moves on is the same words still: only its figure changes. */}
              <Swap className="flex min-w-0" value={works ?? said.replace(/\d+ of/u, "of")}>
                {works === undefined ? (
                  <span className={cn("block truncate", !docked && TWO_LINES)} data-whole="">
                    {said}
                  </span>
                ) : (
                  <>
                    <span className="hidden truncate text-foreground @2xl:block" data-whole="">
                      {works}
                    </span>
                    {/* A narrow card says it beside its stop: here the press it waits for, held. */}
                    <span
                      className={cn("block truncate text-muted-foreground @2xl:hidden", TWO_LINES)}
                    >
                      {said}
                    </span>
                  </>
                )}
              </Swap>
              {total === undefined ? null : (
                <span className="sr-only">{`${String(done)} of ${String(total)}`}</span>
              )}
              {run === undefined || (beside === undefined && lead === undefined) ? null : (
                <span
                  className="ms-auto flex shrink-0 items-center gap-1 font-normal text-muted-foreground transition-colors"
                  data-run-sign=""
                >
                  {beside}
                  {lead === undefined ? null : (
                    <ChevronRightIcon aria-hidden="true" className="-me-1 size-3.5" />
                  )}
                </span>
              )}
            </span>
          </Button>
        </PressTip>
        <SeatEnd open={caret} width="w-8 pointer-coarse:w-11">
          <Menu
            modal={false}
            onOpenChange={(opened) => {
              if (!opened) onHover(undefined);
            }}
          >
            <MenuTrigger
              render={
                <Button
                  aria-disabled={(lead !== undefined && heldPress(lead)) || undefined}
                  aria-label={CHANGE_CARD_WORDS.howFar(said)}
                  disabled={!caret || presses.every(waitsPress)}
                  shape="joined-end"
                  size="icon-md"
                  variant={lead === undefined ? "secondary" : lookOf(lead, model)}
                />
              }
            >
              <ChevronDownIcon />
            </MenuTrigger>
            <Destinations
              at={model.stop}
              heldPress={heldPress}
              onHover={onHover}
              onPress={onPress}
              presses={presses}
              waitsPress={waitsPress}
            />
          </Menu>
        </SeatEnd>
      </span>
      <SeatEnd
        open={open && model.reply !== undefined}
        width={
          worded
            ? "w-28 pointer-coarse:w-32 phone:w-34"
            : "w-28 pointer-coarse:w-32 @max-md:w-10 @max-md:pointer-coarse:w-12"
        }
      >
        <PressTip does={ask?.does}>
          <Button
            aria-disabled={(ask !== undefined && heldPress(ask)) || undefined}
            aria-label={PROCESS_PRESS_WORDS.askToChangeDraft(mate).label}
            className={
              worded
                ? "w-26 shrink-0 pointer-coarse:w-30 phone:w-32"
                : "w-26 shrink-0 pointer-coarse:w-30 @max-md:w-8 @max-md:pointer-coarse:w-10"
            }
            disabled={!asks || (ask !== undefined && waitsPress(ask))}
            onClick={() => {
              if (ask !== undefined) onPress(ask);
            }}
            size="seat"
            variant="secondary"
          >
            {worded ? (
              CHANGE_CARD_WORDS.askToChange
            ) : (
              <>
                <span className="@max-md:hidden">{CHANGE_CARD_WORDS.askToChange}</span>
                {/* On a phone's card the three stand on one line: the ask by its icon. */}
                <MessageCircleIcon aria-hidden="true" className="hidden @max-md:block" />
              </>
            )}
          </Button>
        </PressTip>
      </SeatEnd>
      <span className={cn("flex", !open && "-ms-2")}>
        {/* On a narrow card the lead press takes what room is left: with Open's kept from the first
            request on, it is one width whether anything runs yet or not. */}
        <SeatEnd
          open={opened}
          rests={docked || !open ? "w-0" : "w-30 pointer-coarse:w-33 @2xl:w-0"}
          width="w-30 pointer-coarse:w-33"
        >
          {opens}
        </SeatEnd>
      </span>
      <span className="hidden min-w-0 flex-1 ps-4 @2xl:flex">{open ? children : null}</span>
    </div>
  );
}

/** The name of where it stands, or on a move the way it goes, beside the stop of a narrow card. */
function restWords({ stop, toward }: ChangeCardModel): string {
  return toward === undefined ? STOP_WORDS[stop] : `${STOP_WORDS[stop]} → ${STOP_WORDS[toward]}`;
}

/**
 * What the card says beside its press and its path, in two lines at most: why its presses are
 * held, what came of the last one, what is wrong, who is on it or whom it waits for. Its
 * sentences are made to fit (`data-whole`, which the kit's render measures); only a longer answer
 * from elsewhere ends in its tooltip. `beside` its presses on a wide card, whose path names
 * the stops, it says nothing where the path and the press said it all.
 */
export function CardWords({
  model,
  held,
  said,
  aimed,
  beside,
  seated,
  onRelated,
}: {
  readonly model: ChangeCardModel;
  /** What is left to say beside a seat that says what its Mate does (`seatLeaves`). */
  readonly seated?: string | undefined;
  /** Why its presses cannot be sent. */
  readonly held: string | undefined;
  /** What came of the reader's last press. */
  readonly said: PressSaid | undefined;
  /** The reader's next message is about it: their ask to change it is in the composer. */
  readonly aimed: boolean;
  readonly beside: boolean;
  readonly onRelated: ((number: number) => void) | undefined;
}) {
  const { status, stop } = model;
  if (held !== undefined)
    return (
      <Line id={held} live>
        {held}
      </Line>
    );
  if (said !== undefined)
    return (
      <Line id={said.line} lead={said.failed ? <Dot tone="danger" /> : undefined} live>
        {said.line}
      </Line>
    );
  if (aimed && model.reply === "free") {
    const does = stop === 0 ? CHANGE_CARD_WORDS.sayWhat : CHANGE_CARD_WORDS.takesBack;
    return <Line id={does}>{does}</Line>;
  }
  // Nobody asked for its merge yet, and one person can: the press asks them, the line names them.
  const alone =
    model.mergeAsking?.asked.length === 0 && model.mergeAsking.choices.length === 1
      ? model.mergeAsking.choices[0]
      : undefined;
  if (alone !== undefined && status?.wrong === undefined) {
    const can = CHANGE_CARD_WORDS.canMerge(alone.name);
    return (
      <Line id={can} lead={<PersonAvatar name={alone.name} picture={alone.picture} size={16} />}>
        {can}
      </Line>
    );
  }
  const { who, drafts } = status ?? {};
  // Why it failed stands whole under the path, and is said there alone.
  const wrong = status?.reason === undefined ? status?.wrong : undefined;
  const says = loneSentence(seated ?? status?.says);
  if (seated === "" && wrong === undefined) return null;
  if (wrong === undefined && says === undefined) {
    if (beside) return null;
    const words = restWords(model);
    return (
      <Line id={words} strong>
        {words}
      </Line>
    );
  }
  // Who works stands at the stop, in person: beside what is wrong it is said to a reader only.
  const works = who?.at === "work";
  const words = [wrong, wrong !== undefined && works ? undefined : says]
    .filter((part) => part !== undefined)
    .join(" · ");
  return (
    <Line
      id={`${words}${drafts?.map(({ number }) => `#${String(number)}`).join("") ?? ""}`}
      lead={
        wrong !== undefined ? (
          <XIcon aria-hidden="true" className="size-3.5 text-status-failed" />
        ) : who === undefined || works ? undefined : "tint" in who.face ? (
          <MateFace
            shape={who.face.shape}
            size={16}
            state={who.at === "asleep" ? "sleep" : "idle"}
            tint={who.face.tint}
          />
        ) : (
          <PersonAvatar name={who.face.name} picture={who.face.picture} size={16} />
        )
      }
      tail={drafts?.map(({ number, title }) => (
        // Each opens its own Draft.
        <Button className="min-w-0" key={number} onClick={() => onRelated?.(number)} variant="bare">
          <span className="flex min-w-0 items-center gap-1.5">
            <Chip form="change">{`#${String(number)}`}</Chip>
            {title === undefined ? null : (
              <span className="min-w-0 truncate text-foreground">{title}</span>
            )}
          </span>
        </Button>
      ))}
    >
      {words}
      {wrong !== undefined && works && says !== undefined ? (
        <span className="sr-only">{`. ${says}`}</span>
      ) : null}
    </Line>
  );
}

/** The stop the work stands at, beside the marks of a narrow path that names none. */
export function StopName({ stop }: { readonly stop: PathStop }) {
  return (
    <Line id={STOP_WORDS[stop]} strong>
      {STOP_WORDS[stop]}
    </Line>
  );
}

/** The line itself: its words take the place of the last ones once the mark has moved. */
function Line({
  id,
  lead,
  tail,
  strong = false,
  live = false,
  children,
}: {
  readonly id: string;
  readonly lead?: ReactNode;
  readonly tail?: ReactNode;
  readonly strong?: boolean;
  /** Read out as it comes. */
  readonly live?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <Text
      className="flex min-w-0 flex-1"
      render={<div role={live ? "status" : undefined} />}
      variant="remark"
    >
      <Swap className="flex min-w-0" value={id}>
        <span className="flex min-w-0 items-center gap-1.5">
          {lead === undefined ? null : <span className="flex shrink-0">{lead}</span>}
          <TooltipWhole
            render={
              <span
                className={cn(
                  // Before a Draft it names, whose title gives way instead. Two lines keep to the
                  // presses' own row.
                  tail === undefined ? "-my-1 line-clamp-2 min-w-0" : "shrink-0 truncate",
                  strong && "font-medium text-foreground",
                )}
                data-whole={tail === undefined ? "" : undefined}
              />
            }
          >
            {children}
          </TooltipWhole>
          {tail}
        </span>
      </Swap>
    </Text>
  );
}
