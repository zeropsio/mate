import { STOP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { PathStop, PhaseTip } from "@t3tools/client-runtime/zerops/work/changeCard";
import { type CSSProperties, useState } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { StopGlyph, type StopIndex } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { StopAtWork, type StopWorker } from "./StopAtWork";

export const STOPS: ReadonlyArray<PathStop> = [0, 1, 2, 3];

/** The card's own size, or its sheet's: glyphs at 16 or 20 px, names at 13. */
export type TrackSize = "card" | "sheet";

/**
 * How much of the track each stop but the last takes, its mark, its name in the heaviest it gets and
 * its line together: the names are the four words of the path, so the lines between them come out
 * alike and the spot knows its way. `marks`: on a narrow sheet, where the marks stand alone; a
 * narrow card draws the one stop the work stands at.
 */
const SEAT_REM: Readonly<
  Record<TrackSize, { readonly named: ReadonlyArray<number>; readonly marks: number }>
> = {
  card: { named: [7, 9.8125, 7.1875], marks: 0 },
  sheet: { named: [6.9375, 9.4375, 6.9375], marks: 2 },
};

/**
 * From which width the stops are named. `beside`: on the card, whose words need the room after its
 * presses too, so below it the marks give the line to them; elsewhere, wherever the names fit.
 */
const NAMES = {
  beside: {
    spot: "@2xl:[translate:var(--named)_0]",
    seat: "@2xl:w-(--named)",
    line: "@2xl:mx-3",
    only: "hidden @2xl:flex",
    name: "@2xl:grid",
    goes: "@2xl:hidden",
  },
  card: {
    spot: "@min-[34rem]:[translate:var(--named)_0]",
    seat: "@min-[34rem]:w-(--named)",
    line: "@min-[34rem]:mx-3",
    only: "hidden @min-[34rem]:flex",
    name: "@min-[34rem]:grid",
    goes: "@min-[34rem]:hidden",
  },
  sheet: {
    spot: "@min-[30rem]:[translate:var(--named)_0]",
    seat: "@min-[30rem]:w-(--named)",
    line: "@min-[30rem]:mx-2",
    only: "flex",
    name: "@min-[30rem]:grid",
    goes: "@min-[30rem]:hidden",
  },
} as const;
export type TrackNames = keyof typeof NAMES;

/** Beside a track that names no stop, the one the work stands at: gone where the track names them. */
export const namesGo = (names: TrackNames): string => NAMES[names].goes;

/**
 * The room before a card's first name past the others': its mark stands in the middle of the card's
 * lead column (`--path-lead`), its name on the title's edge.
 */
const lead = (size: TrackSize, stop: number): string =>
  size === "card" && stop > 0 ? " + var(--path-lead, 0.25rem)" : "";

const startOf = (size: TrackSize, stop: number) => ({
  "--named": `calc(${String(SEAT_REM[size].named.slice(0, stop).reduce((sum, seat) => sum + seat, 0))}rem${lead(size, stop)})`,
  "--marks": `${String(SEAT_REM[size].marks * stop)}rem`,
});

const FADES = "transition-opacity duration-150 motion-reduce:transition-none";

/**
 * Draft · Pull request · main · Production, and where the work stands on it: a spot under the stop
 * it is at, which glides to the next as the work moves, the stop lighting as the spot reaches it. A
 * wide card names all four; a narrow one draws the stop it is at, what stands beside it names it,
 * and four dots say how far along that is (`PathDots`). A narrow sheet draws the four marks. `toward`, the stop a press takes it to, or would: the line fills up to it. Nothing on
 * the track moves its neighbours.
 */
export function WorkTrack({
  at,
  last = 3,
  tips,
  failed,
  worker,
  toward,
  releases = false,
  waits,
  waitsAfterRun = false,
  size = "card",
  names = size,
}: {
  /** Where the work stands; `null` before anyone has it: no stop is lit. */
  readonly at: PathStop | null;
  /** The stop its way ends at. */
  readonly last?: PathStop | undefined;
  /** What each stop says, hovered or tapped; none, they say nothing. */
  readonly tips: ReadonlyArray<PhaseTip> | undefined;
  /** The stop it stands at wears the failed ink. */
  readonly failed: boolean;
  readonly worker: StopWorker | undefined;
  readonly toward?: PathStop | undefined;
  /** What moves it is its release, never main building it. */
  readonly releases?: boolean | undefined;
  /** The work waits on the reader: the stop it stands at wears their mark, the one sign of it. */
  readonly waits: boolean;
  /** Their turn follows a line that runs out on the press first (a check): the mark waits for it. */
  readonly waitsAfterRun?: boolean;
  readonly size?: TrackSize;
  readonly names?: TrackNames;
}) {
  // One stop's tip open at a time: a tap opens it, another stop's closes it.
  const [openTip, setOpenTip] = useState<PathStop | undefined>(undefined);
  const here = at ?? -1;
  const spot = Math.max(0, here);
  const sheet = size === "sheet";
  return (
    <span
      className={cn("relative isolate flex shrink-0 items-center", sheet ? "h-7" : "h-6")}
      data-slot="path"
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-0 -left-1 -z-10 rounded-full bg-foreground/10 transition-[translate,opacity] duration-260 ease-in-out-strong [translate:var(--marks)_0] motion-reduce:transition-none",
          NAMES[names].spot,
          sheet ? "size-7" : "size-6",
          here < 0 && "opacity-0",
        )}
        style={startOf(size, spot) as CSSProperties}
      />
      {STOPS.slice(0, last + 1).map((stop) => {
        const { named, marks } = SEAT_REM[size];
        const seat = (
          <Stop
            at={here}
            failed={failed}
            named={NAMES[names].name}
            size={size}
            stop={stop}
            // A release is Production's own work: its ring turns there, while main keeps its branch.
            worker={
              stop === (here === 2 && releases && worker === "faceless" ? 3 : here)
                ? worker
                : undefined
            }
            waits={stop === here && waits}
            waitsAfterRun={waitsAfterRun}
          />
        );
        const tip = tips?.[stop];
        return (
          <span
            className={cn(
              "items-center",
              // A narrow card draws the stop the work stands at alone, its words beside it.
              sheet || stop === spot ? "flex" : NAMES[names].only,
              stop < last && cn(sheet && "w-(--marks)", NAMES[names].seat),
            )}
            key={stop}
            style={
              stop < last
                ? ({
                    "--named": `calc(${String(named[stop])}rem${lead(size, stop + 1 === 1 ? 1 : 0)})`,
                    "--marks": `${String(marks)}rem`,
                  } as CSSProperties)
                : undefined
            }
          >
            {tip === undefined ? (
              seat
            ) : (
              <Tooltip
                onOpenChange={(open) => setOpenTip(open ? stop : undefined)}
                open={openTip === stop}
              >
                <TooltipTrigger
                  render={
                    <Button
                      className="cursor-default"
                      onClick={() => setOpenTip(openTip === stop ? undefined : stop)}
                      variant="bare"
                    />
                  }
                >
                  {seat}
                </TooltipTrigger>
                <TooltipPopup align="center" side="bottom" variant="rich">
                  <PhaseTipBody stop={stop} tip={tip} />
                </TooltipPopup>
              </Tooltip>
            )}
            {stop === last ? null : (
              <span
                aria-hidden="true"
                className={cn(
                  "relative mx-0.5 h-[1.5px] min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/25",
                  !sheet && NAMES[names].only,
                  NAMES[names].line,
                )}
              >
                {/* A hover only paints: what it changes is this attribute, never a class. */}
                <span
                  className="absolute inset-0 origin-left scale-x-0 bg-foreground/70 transition-transform duration-260 ease-out-strong data-walked:scale-x-100 motion-reduce:transition-none"
                  data-walked={
                    stop < here || (toward !== undefined && stop < toward) ? "" : undefined
                  }
                />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** How far along its path the work is, after the one stop a narrow card names: a dot a stop. */
export function PathDots({
  at,
  last = 3,
  names,
}: {
  readonly at: PathStop | null;
  readonly last?: PathStop | undefined;
  readonly names: TrackNames;
}) {
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center gap-2", namesGo(names))}>
      {STOPS.slice(0, last + 1).map((stop) => (
        <Dot hollow={at === null || stop > at} key={stop} size="sm" tone="neutral" />
      ))}
    </span>
  );
}

/**
 * One stop: its mark and, on a wide card, its name. Both are drawn at rest and as the one the work
 * stands at, laid over each other, so a move cross-fades them and takes no room.
 */
function Stop({
  stop,
  at,
  failed,
  worker,
  waits,
  waitsAfterRun,
  size,
  named,
}: {
  readonly stop: PathStop;
  readonly at: number;
  readonly failed: boolean;
  readonly worker: StopWorker | undefined;
  readonly waits: boolean;
  readonly waitsAfterRun: boolean;
  readonly size: TrackSize;
  /** From which width its name stands. */
  readonly named: string;
}) {
  const here = stop === at;
  const lit = here || worker !== undefined;
  const mark = (stop + 1) as StopIndex;
  const glyph = size === "sheet" ? "md" : "sm";
  // It lights as the spot reaches it.
  const comes = lit ? "delay-200" : "opacity-0";
  const goes = lit && "opacity-0 delay-200";
  return (
    <span className="tap-room flex items-center">
      <span className="relative grid shrink-0 *:col-start-1 *:row-start-1">
        <span className={cn("flex", FADES, goes)}>
          <StopAtWork
            label={STOP_WORDS[stop]}
            size={glyph}
            standing={stop < at ? "passed" : "ahead"}
            stop={mark}
            tone="muted"
          />
        </span>
        <span aria-hidden="true" className={cn("flex", FADES, comes)}>
          <StopAtWork
            label={STOP_WORDS[stop]}
            size={glyph}
            standing="here"
            stop={mark}
            tone={here ? (failed ? "failed" : "own") : "muted"}
            worker={worker}
          />
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "absolute -end-0.75 -top-0.75 size-[round(0.375rem,1px)] rounded-full bg-status-attention ring-2 ring-(--mark-ground) transition-opacity duration-150 motion-reduce:transition-none",
            waits ? (waitsAfterRun ? "delay-420" : "delay-260") : "opacity-0",
          )}
        />
      </span>
      <span
        className={cn(
          "hidden text-line whitespace-nowrap *:col-start-1 *:row-start-1",
          named,
          size === "sheet"
            ? "ms-2"
            : stop === 0
              ? "ms-[calc(var(--path-lead,0.25rem)+0.5rem)]"
              : "ms-3",
        )}
      >
        <span className={cn("text-muted-foreground", FADES, here && "opacity-0 delay-200")}>
          {STOP_WORDS[stop]}
        </span>
        <span
          aria-hidden="true"
          className={cn("font-medium text-foreground", FADES, here ? "delay-200" : "opacity-0")}
        >
          {STOP_WORDS[stop]}
        </span>
      </span>
    </span>
  );
}

/**
 * A stop's phase: its name and what it is for the work now, one line of what happens there, and for
 * a stop ahead the press that brings the work there. Its mark is the stop's own on the path: a stop
 * not reached never wears a done one.
 */
function PhaseTipBody({ tip, stop }: { readonly tip: PhaseTip; readonly stop: PathStop }) {
  return (
    <div className="grid w-[300px] max-w-full gap-2.5 px-1.5 py-2">
      <div className="flex items-center gap-2.5">
        <StopGlyph
          label={tip.name}
          size="lg"
          standing={tip.standing}
          stop={(stop + 1) as StopIndex}
          tone={tip.standing === "here" ? "own" : "muted"}
        />
        <div className="grid">
          <Text variant="heading">{tip.name}</Text>
          <Text variant="note">{tip.head}</Text>
        </div>
      </div>
      <Text variant="description">{tip.line}</Text>
      {tip.foot === undefined ? null : (
        <div className="border-t pt-2">
          <Text variant="note">{tip.foot}</Text>
        </div>
      )}
    </div>
  );
}
