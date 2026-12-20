import {
  Fragment,
  useId,
  useState,
  type CSSProperties,
  type ReactNode,
  type SVGProps,
} from "react";

import { FAILED_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { Badge } from "./badge";
import { Dot } from "./dot";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./tooltip";

/**
 * What a line says over its phase: `danger` where it failed; otherwise the lit stop wears its phase
 * ink (`litInk`). That it waits on the reader is said by its words (`strong`), never by its ink.
 */
export type StopsTone = "neutral" | "danger";

/**
 * The lit stop's ink, on a work's line of the ladder stops (`at` 0 is In progress): the failed ink
 * where it failed, else the one phase ink of the stop it stands at.
 */
function litInk(at: number, tone: StopsTone): string {
  if (tone === "danger") return TONE_INK.failed;
  return STOP_INK[Math.min(Math.max(at + 1, 1), 4) as StopIndex];
}

/** The track between two stops: walked, or still ahead. */
function Track({ walked }: { readonly walked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn("h-px w-3 shrink-0", walked ? "bg-status-off" : "bg-foreground/15")}
    />
  );
}

/** One stop's mark: passed filled, the one it stands at lit in its tone, those ahead hollow. */
function Mark({
  index,
  at,
  tone,
  pulse,
}: {
  readonly index: number;
  readonly at: number;
  readonly tone: StopsTone;
  readonly pulse: boolean;
}) {
  if (index === at)
    return <Dot className={litInk(at, tone)} pulse={pulse} size="md" tone="current" />;
  return index < at ? <Dot size="sm" tone="neutral" /> : <Dot hollow size="sm" tone="neutral" />;
}

/**
 * A work's way through the ladder stops (`STOP_WORDS`, or its first three where nothing goes live),
 * drawn as one line: the stops it passed filled, the one it stands at lit in that stop's phase ink,
 * or the failed ink where it failed (breathing while work runs there, still with reduced
 * motion), those still ahead hollow. Each mark names its stop on hover; `labelled` names every stop
 * under its mark instead, where there is room (an opened panel); `said` names the whole line in one
 * tooltip instead, where a row has room for no more (a list row: where it stands, whose, what comes
 * next). `lead` stands before the first stop, joined to it by a walked track: who or what set it
 * going (who put a task); on a phone it gives way, so the words keep their room. `words` follow the
 * line: where it stands now in a few words, `strong` where they wait on the reader, and `fact` says
 * the one fact under them on hover. `at` is -1 before the first stop.
 */
function Stops({
  stops,
  at,
  tone = "neutral",
  pulse = false,
  lead,
  labelled = false,
  words,
  fact,
  strong = false,
  said,
  className,
}: {
  readonly stops: ReadonlyArray<string>;
  readonly at: number;
  readonly tone?: StopsTone;
  readonly pulse?: boolean;
  readonly lead?: ReactNode;
  readonly labelled?: boolean;
  readonly words?: string | undefined;
  readonly fact?: string | null | undefined;
  readonly strong?: boolean;
  readonly said?: string | undefined;
  readonly className?: string | undefined;
}) {
  if (labelled)
    return <LabelledStops at={at} className={className} pulse={pulse} stops={stops} tone={tone} />;
  const spoken = (
    <span
      className={cn(
        "truncate text-line",
        strong ? "font-medium text-foreground" : "text-muted-foreground",
      )}
    >
      {words}
    </span>
  );
  const marks = stops.map((name, index) => (
    <Fragment key={name}>
      {index === 0 ? null : <Track walked={index <= at} />}
      {said === undefined ? (
        <Tooltip>
          <TooltipTrigger
            aria-label={index === at ? `${name}, where it stands` : name}
            render={<span className="flex size-3 items-center justify-center" role="img" />}
          >
            <Mark at={at} index={index} pulse={pulse} tone={tone} />
          </TooltipTrigger>
          <TooltipPopup>{name}</TooltipPopup>
        </Tooltip>
      ) : (
        <span className="flex size-3 items-center justify-center">
          <Mark at={at} index={index} pulse={pulse} tone={tone} />
        </span>
      )}
    </Fragment>
  ));
  return (
    <span
      className={cn(
        "flex items-center gap-2.5",
        // Only its words narrow; the marks alone never do, so the line beside them gives way.
        words === undefined ? "shrink-0" : "min-w-0",
        className,
      )}
      data-slot="stops"
    >
      <span className="flex shrink-0 items-center">
        {lead === undefined ? null : (
          <span className="flex items-center max-sm:hidden">
            {lead}
            <Track walked />
          </span>
        )}
        {said === undefined ? (
          marks
        ) : (
          <Tooltip>
            <TooltipTrigger
              aria-label={said}
              render={<span className="flex items-center" role="img" />}
            >
              {marks}
            </TooltipTrigger>
            <TooltipPopup>{said}</TooltipPopup>
          </Tooltip>
        )}
      </span>
      {words === undefined ? null : fact === null || fact === undefined ? (
        spoken
      ) : (
        <Tooltip>
          <TooltipTrigger render={<span className="flex min-w-0" />}>{spoken}</TooltipTrigger>
          <TooltipPopup>{fact}</TooltipPopup>
        </Tooltip>
      )}
    </span>
  );
}

/** A stop that left the line: where it stood, of how many, while it fades. */
interface GoneStop {
  readonly name: string;
  readonly index: number;
  readonly of: number;
}

/**
 * The stops a line no longer draws, kept while they fade where they stood, and those it gained
 * since it was first drawn, which fade in. None kept where motion is reduced: nothing fades there.
 */
function useStopChanges(stops: ReadonlyArray<string>) {
  const said = stops.join("\u0000");
  const [seen, setSeen] = useState<{
    readonly said: string;
    readonly stops: ReadonlyArray<string>;
    readonly gone: ReadonlyArray<GoneStop>;
    readonly arrived: ReadonlySet<string>;
  }>({ said, stops, gone: [], arrived: new Set() });
  if (seen.said !== said) {
    const kept = new Set(stops);
    const left = prefersReducedMotion()
      ? []
      : [
          ...seen.gone.filter((stop) => !kept.has(stop.name)),
          ...seen.stops.flatMap((name, index) =>
            kept.has(name) ? [] : [{ name, index, of: seen.stops.length }],
          ),
        ];
    const before = new Set(seen.stops);
    setSeen({
      said,
      stops,
      gone: left,
      arrived: new Set([...seen.arrived, ...stops.filter((name) => !before.has(name))]),
    });
  }
  const faded = (name: string) => {
    setSeen((now) => ({ ...now, gone: now.gone.filter((stop) => stop.name !== name) }));
  };
  return { gone: seen.gone, arrived: seen.arrived, faded };
}

/** Where a stop stands on a line of `of` stops: its share of the line's width from its start. */
function placed(index: number, of: number): CSSProperties {
  return { translate: `${String((index * 100) / of)}% 0` };
}

/** A walked track's fill and a stop's place glide, a stop that comes or goes fades. */
const GLIDES =
  "transition-[translate,opacity,width,scale] duration-200 ease-out-strong motion-reduce:transition-none";

/**
 * Every stop named under its mark (`Stops`' `labelled`), as one line whose stops share its width.
 * When the stops or the one it stands at change, what stays glides to its new place: each stop,
 * its track's length and walked fill, and the lit mark of where it stands; a stop that leaves fades
 * where it stood and one that arrives fades in. All of it stands still where motion is reduced.
 */
function LabelledStops({
  stops,
  at,
  tone,
  pulse,
  className,
}: {
  readonly stops: ReadonlyArray<string>;
  readonly at: number;
  readonly tone: StopsTone;
  readonly pulse: boolean;
  readonly className: string | undefined;
}) {
  const { gone, arrived, faded } = useStopChanges(stops);
  const count = stops.length;
  const stop = (name: string, index: number, of: number, leaving: boolean) => (
    <li
      aria-current={!leaving && index === at ? "step" : undefined}
      aria-hidden={leaving ? true : undefined}
      className={cn(
        "col-start-1 row-start-1 grid min-w-0 gap-1.5",
        GLIDES,
        leaving ? "opacity-0" : arrived.has(name) && "starting:opacity-0",
      )}
      key={name}
      onTransitionEnd={
        leaving
          ? (event) => {
              if (event.target === event.currentTarget && event.propertyName === "opacity")
                faded(name);
            }
          : undefined
      }
      style={placed(index, of)}
    >
      <span className="flex h-2 items-center">
        <span className="flex size-2 shrink-0 items-center justify-center">
          {index === at && !leaving ? null : index < at ? (
            <Dot size="sm" tone="neutral" />
          ) : (
            <Dot hollow size="sm" tone="neutral" />
          )}
        </span>
        {index === of - 1 ? null : (
          // As long as its share of the line, short of the marks at its ends by 4 px each.
          <span
            aria-hidden="true"
            className={cn("relative ms-1 h-px shrink-0 bg-foreground/15", GLIDES)}
            style={{ width: `calc(${String(100 / of)}% - 16px)` }}
          >
            <span
              className={cn(
                "absolute inset-0 origin-left bg-status-off",
                GLIDES,
                index < at ? "scale-x-100" : "scale-x-0",
              )}
            />
          </span>
        )}
      </span>
      <span
        className={cn(
          "truncate text-caption",
          index !== at || leaving ? "text-muted-foreground" : "font-medium text-foreground",
        )}
        style={{ width: `${String(100 / of)}%` }}
      >
        {name}
      </span>
    </li>
  );
  return (
    <div className={cn("grid min-w-0", className)} data-slot="stops">
      <ol className="col-start-1 row-start-1 m-0 grid min-w-0 list-none p-0">
        {stops.map((name, index) => stop(name, index, count, false))}
        {gone.map((each) => stop(each.name, each.index, each.of, true))}
      </ol>
      {at < 0 || at >= count ? null : (
        // Where it stands, lit: one mark that glides from stop to stop.
        <span
          aria-hidden="true"
          className={cn("pointer-events-none col-start-1 row-start-1 flex h-2", GLIDES)}
          style={placed(at, count)}
        >
          <span className="flex size-2 items-center justify-center">
            <Dot className={litInk(at, tone)} pulse={pulse} size="md" tone="current" />
          </span>
        </span>
      )}
    </div>
  );
}

/** A work's stop: Backlog, In progress, In review, Merged, Live. */
export type StopIndex = 0 | 1 | 2 | 3 | 4;

/** A passed stretch's glyph, muted: the full circle, done (a run that finished, work a Draft took). */
export const PASSED_STOP: StopIndex = 3;

/**
 * Whose ink a stop glyph takes: its stop's own, the failed ink where the work failed, or muted where
 * it stopped. That it waits on the reader never recolours it: the glyph's `waits` mark says that.
 */
export type StopGlyphTone = "own" | "failed" | "muted";

type GlyphProps = Omit<SVGProps<SVGSVGElement>, "children">;

/**
 * A stop's ring: one circle on a 16-unit grid that fills as the work goes, clockwise from the top.
 * The full marks are one disc out to the ring's outer edge (6.75), so every mark is one size.
 */
function Glyph({ children, ...props }: GlyphProps & { readonly children?: ReactNode }) {
  return (
    <svg fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 16 16" {...props}>
      <circle cx="8" cy="8" r="6" />
      {children}
    </svg>
  );
}

/** Backlog: the open ring; nobody has picked it up. */
function BacklogGlyph(props: GlyphProps) {
  return <Glyph {...props} />;
}

/** In progress: half the circle filled. */
function InProgressGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

/** In review: three quarters filled; one quarter, the person's yes, is still open. */
function InReviewGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M8 2a6 6 0 1 1-6 6h6z" fill="currentColor" stroke="none" />
    </Glyph>
  );
}

/** Merged: the circle full, one disc out to the ring's outer edge. */
function MergedGlyph(props: GlyphProps) {
  return (
    <svg fill="currentColor" viewBox="0 0 16 16" {...props}>
      <circle cx="8" cy="8" r="6.75" />
    </svg>
  );
}

/** Live: the full circle with a check cut out of it, so the ground shows through the check. */
function LiveGlyph(props: GlyphProps) {
  const cut = useId();
  return (
    <svg fill="none" viewBox="0 0 16 16" {...props}>
      <mask id={cut}>
        <rect fill="white" height="16" width="16" />
        <path
          d="m5.1 8.2 1.9 1.9 3.9-4"
          stroke="black"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.6}
        />
      </mask>
      <circle cx="8" cy="8" fill="currentColor" mask={`url(#${cut})`} r="6.75" />
    </svg>
  );
}

/** Ended off the ladder (dropped): the open ring struck through, as a dropped task's mark is. */
function EndedGlyph(props: GlyphProps) {
  return (
    <Glyph {...props} strokeLinecap="round">
      <path d="m3.9 12.1 8.2-8.2" />
    </Glyph>
  );
}

/** One mark per stop: the circle open, half, three quarters, full, full and checked. */
const STOP_ICONS = [BacklogGlyph, InProgressGlyph, InReviewGlyph, MergedGlyph, LiveGlyph] as const;

/** Phase ink for Backlog, In progress, In review, Merged and Live. */
const STOP_INK = [
  "text-muted-foreground",
  "text-status-busy-text",
  "text-violet-700 dark:text-violet-300",
  "text-status-ok-text",
  "text-teal-700 dark:text-teal-300",
] as const;

const TONE_INK = {
  failed: "text-status-failed-text",
  muted: "text-muted-foreground",
} as const;

/**
 * A change's number: the secondary ink at every stop, red once it failed (its stop's colour stays
 * on its mark).
 */
export function numberInk(tone: StopGlyphTone = "own"): string {
  return tone === "failed" ? TONE_INK.failed : TONE_INK.muted;
}

/** A stop's own ink, for its mark and the words beside it. */
export function stopInk(stop: StopIndex, tone: StopGlyphTone = "own"): string {
  return tone === "own" ? STOP_INK[stop] : TONE_INK[tone];
}

/**
 * The one mark that a work's next step is the reader's (HQ's ask of them): a small amber dot on the
 * top-end edge of the glyph it holds, cut out of `--mark-ground` like every corner dot. The glyph
 * under it keeps its phase's ink and shape; where the work waits on someone else, or on nobody,
 * nothing is drawn. The menu row, the pill, the Board row, the chat card's stop and Settings › Mates
 * say the wait with this mark. It is never red: red is only for what failed (`FailedOnIt`), and
 * a list that holds only waits (Needs you) or a press that carries a count says it without it.
 */
function WaitsOnYou({ children }: { readonly children: ReactNode }) {
  return (
    <span className="relative inline-flex shrink-0" data-slot="waits-on-you">
      {children}
      <Dot aria-label={NEEDS_YOU_WORD} corner="top-end" size="sm" tone="warning" />
    </span>
  );
}

/** What failed: the red corner dot on the glyph it holds, beside the words that say what broke. */
function FailedOnIt({ children }: { readonly children: ReactNode }) {
  return (
    <span className="relative inline-flex shrink-0" data-slot="failed-mark">
      {children}
      <Dot aria-label={FAILED_WORD} corner="top-end" size="sm" tone="danger" />
    </span>
  );
}

const GLYPH_SIZE = { sm: "size-3.5", md: "size-4", lg: "size-5" } as const;

/**
 * A work's lead: the glyph of the stop it stands at, in that stop's ink, or the failed ink where it
 * failed and muted where it is stopped; `ended` draws a work that left the ladder without landing
 * (dropped) struck through, muted. `waits` puts the reader's mark on it (`WaitsOnYou`).
 * `label` is the stop's name from its owner; it is what a screen reader says.
 */
function StopGlyph({
  stop,
  label,
  tone = "own",
  size = "sm",
  waits = false,
  ended = false,
}: {
  readonly stop: StopIndex;
  readonly label: string;
  readonly tone?: StopGlyphTone;
  /** `sm` 14 px on a card or a row, `md` 16 px on a sheet's path, `lg` 20 px in a phase's tooltip. */
  readonly size?: "sm" | "md" | "lg";
  /** HQ asks the reader for its next step. */
  readonly waits?: boolean;
  /** It ended off the ladder: dropped. */
  readonly ended?: boolean;
}) {
  const Icon = ended ? EndedGlyph : STOP_ICONS[stop];
  const glyph = (
    <Icon
      aria-label={label}
      className={cn("shrink-0", GLYPH_SIZE[size], ended ? TONE_INK.muted : stopInk(stop, tone))}
      data-slot="stop-glyph"
      data-stop={ended ? "ended" : stop}
      role="img"
    />
  );
  return waits ? <WaitsOnYou>{glyph}</WaitsOnYou> : glyph;
}

/**
 * How many works a Mate has under way, In progress and In review together: one neutral count,
 * wearing the reader's mark (`WaitsOnYou`) where one of them waits on them. The app bar and the
 * menu's Mate row draw it.
 */
function WorkCount({ count, waits }: { readonly count: number; readonly waits: boolean }) {
  const figure = (
    <Badge aria-label={MATE_BAR_WORDS.workCount(count)} count tone="neutral">
      {String(count)}
    </Badge>
  );
  return waits ? <WaitsOnYou>{figure}</WaitsOnYou> : figure;
}

export { FailedOnIt, StopGlyph, Stops, WaitsOnYou, WorkCount };
