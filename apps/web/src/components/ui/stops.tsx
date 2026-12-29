import { Fragment, useState, type CSSProperties, type ReactNode, type SVGProps } from "react";

import { FAILED_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";

import { WorkRing } from "~/components/zerops/primitives/WorkRing";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { Badge } from "./badge";
import { Dot } from "./dot";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./tooltip";

/** `danger` where the work failed at the stop it stands at. */
export type StopsTone = "neutral" | "danger";

/** One stop of a line, as every surface marks it (`StopGlyph`), at the line's size. */
function LineStop({
  name,
  index,
  at,
  tone,
  pulse,
}: {
  readonly name: string;
  readonly index: number;
  readonly at: number;
  readonly tone: StopsTone;
  readonly pulse: boolean;
}) {
  const here = index === at;
  return (
    <StopGlyph
      label={name}
      size="xs"
      standing={here ? "here" : index < at ? "passed" : "ahead"}
      stop={Math.min(index + 1, PRODUCTION) as StopIndex}
      tone={here && tone === "danger" ? "failed" : "own"}
      turns={here && pulse}
    />
  );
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

/**
 * A work's way through the ladder stops (`STOP_WORDS`, or its first three where nothing goes live),
 * drawn as one line of the marks every surface draws (`StopGlyph`), the one it stands at turning
 * while work runs there. Each mark names its stop on hover; `labelled` names every stop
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
            <LineStop at={at} index={index} name={name} pulse={pulse} tone={tone} />
          </TooltipTrigger>
          <TooltipPopup>{name}</TooltipPopup>
        </Tooltip>
      ) : (
        <span className="flex size-3 items-center justify-center">
          <LineStop at={at} index={index} name={name} pulse={pulse} tone={tone} />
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
      <span className="flex h-3 items-center">
        <span className="flex size-3 shrink-0 items-center justify-center">
          {index === at && !leaving ? null : (
            <LineStop at={leaving ? -1 : at} index={index} name={name} pulse={false} tone={tone} />
          )}
        </span>
        {index === of - 1 ? null : (
          // As long as its share of the line, short of the marks at its ends by 4 px each.
          <span
            aria-hidden="true"
            className={cn("relative ms-1 h-px shrink-0 bg-foreground/15", GLIDES)}
            style={{ width: `calc(${String(100 / of)}% - 20px)` }}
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
          className={cn("pointer-events-none col-start-1 row-start-1 flex h-3", GLIDES)}
          style={placed(at, count)}
        >
          <span className="flex size-3 items-center justify-center">
            <LineStop at={at} index={at} name={stops[at] ?? ""} pulse={pulse} tone={tone} />
          </span>
        </span>
      )}
    </div>
  );
}

/** A work's stop: Backlog, Draft, Pull request, main, Production. */
export type StopIndex = 0 | 1 | 2 | 3 | 4;

/**
 * Where the stop stands from the work: still ahead, the one it stands at, or passed. The work's own
 * stop is where it stands on every surface with one mark.
 */
export type StopStanding = "ahead" | "here" | "passed";

/** Red where the work failed there, muted where it is stopped or only shown ahead of a press. */
export type StopGlyphTone = "own" | "failed" | "muted";

type GlyphProps = Omit<SVGProps<SVGSVGElement>, "children">;

/**
 * A stop's mark on a 16-unit grid: its ring while it is ahead, its ring with the dot in it where the
 * work stands, the dot alone once passed. Only the ink goes, so nothing beside it moves.
 */
function StopMark({
  ring,
  dot,
  ...props
}: GlyphProps & { readonly ring: boolean; readonly dot: string | undefined }) {
  return (
    <svg fill="none" viewBox="0 0 16 16" {...props}>
      {ring ? <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth={1.5} /> : null}
      {dot === undefined ? null : <circle className={dot} cx="8" cy="8" r="3.25" />}
    </svg>
  );
}

/** main: the branch the work merges into, at every standing. */
function BranchGlyph(props: GlyphProps) {
  return (
    <svg
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.5}
      viewBox="0 0 16 16"
      {...props}
    >
      <path d="M4.25 2v8M11.75 6a6 6 0 0 1-5.5 6" />
      <circle cx="11.75" cy="4" r="2" />
      <circle cx="4.25" cy="12" r="2" />
    </svg>
  );
}

/** Ended off the ladder (dropped): the open ring struck through, as a dropped task's mark is. */
function EndedGlyph(props: GlyphProps) {
  return (
    <svg
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth={1.5}
      viewBox="0 0 16 16"
      {...props}
    >
      <circle cx="8" cy="8" r="6" />
      <path d="m3.9 12.1 8.2-8.2" />
    </svg>
  );
}

const TONE_INK = {
  failed: "text-status-failed-text",
  muted: "text-muted-foreground",
} as const;

/** Words of what is live (its version, "Live"), in Production's green. */
export const LIVE_INK = "text-status-ok-text";

function glyphInk(stop: StopIndex, standing: StopStanding, tone: StopGlyphTone): string {
  if (tone === "failed") return TONE_INK.failed;
  // The branch has more ink than a ring: fainter ahead, the two weigh the same.
  if (standing === "ahead" && stop === MAIN) return "text-muted-foreground/80";
  return standing === "here" && tone === "own" && stop !== BACKLOG
    ? "text-foreground"
    : TONE_INK.muted;
}

const BACKLOG: StopIndex = 0;
const MAIN: StopIndex = 3;
const PRODUCTION: StopIndex = 4;

/**
 * A change's number: the secondary ink at every stop, red once it failed (its stop's colour stays
 * on its mark).
 */
export function numberInk(tone: StopGlyphTone = "own"): string {
  return tone === "failed" ? TONE_INK.failed : TONE_INK.muted;
}

/**
 * The one mark that a work's next step is the reader's (HQ's ask of them): a small amber dot on the
 * top-end edge of the glyph it holds, cut out of `--mark-ground` like every corner dot. The glyph
 * under it keeps its ink and shape; where the work waits on someone else, or on nobody,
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

const GLYPH_SIZE = { xs: "size-3", sm: "size-3.5", md: "size-4", lg: "size-5" } as const;
const GLYPH_PX = { xs: 12, sm: 14, md: 16, lg: 20 } as const;

/**
 * A work's stop as one mark, the same on every surface (`StopMark`, main its branch). It has no
 * colour of its own: the text's ink where the work stands, muted elsewhere, red where it failed
 * there, and Production's dot green once it is live. `turns` says it is being worked on: the ring
 * turns about the dot (`WorkRing`), and nothing blinks; a Mate at it stands there in person instead
 * (`StopAtWork`). `ended` draws a work that left the ladder without landing (dropped) struck through.
 * `waits` puts the reader's mark on it (`WaitsOnYou`). `label` is the stop's name from its owner; it
 * is what a screen reader says.
 */
function StopGlyph({
  stop,
  label,
  standing = "here",
  tone = "own",
  size = "sm",
  waits = false,
  turns = false,
  ended = false,
}: {
  readonly stop: StopIndex;
  readonly label: string;
  readonly standing?: StopStanding;
  readonly tone?: StopGlyphTone;
  /** `xs` 12 px in a line of stops, `sm` 14 px on a card or a row, `md` 16 px on a sheet's path, `lg` 20 px in a phase's tooltip. */
  readonly size?: keyof typeof GLYPH_SIZE;
  /** HQ asks the reader for its next step. */
  readonly waits?: boolean;
  /** Work runs on it now. */
  readonly turns?: boolean;
  /** It ended off the ladder: dropped. */
  readonly ended?: boolean;
}) {
  const here = standing === "here" && stop !== BACKLOG;
  const said = {
    "aria-label": label,
    "data-slot": "stop-glyph",
    "data-stop": ended ? "ended" : stop,
    role: "img",
  } as const;
  const className = cn("shrink-0", GLYPH_SIZE[size]);
  const ink = glyphInk(stop, turns ? "here" : standing, tone);
  const glyph = ended ? (
    <EndedGlyph className={cn(className, TONE_INK.muted)} {...said} />
  ) : turns ? (
    <span className="relative flex shrink-0">
      {stop === MAIN ? (
        <BranchGlyph className={cn(className, ink)} {...said} />
      ) : (
        <StopMark className={cn(className, ink)} dot="fill-current" ring={false} {...said} />
      )}
      {/* Main keeps its branch, so the ring runs outside it; another stop's is its own ring. */}
      <WorkRing around={stop === MAIN ? "branch" : "stop"} on size={GLYPH_PX[size]} />
    </span>
  ) : stop === MAIN ? (
    <BranchGlyph className={cn(className, ink)} {...said} />
  ) : (
    <StopMark
      className={cn(className, ink)}
      dot={
        here || standing === "passed"
          ? here && stop === PRODUCTION && tone === "own"
            ? "fill-status-ok"
            : "fill-current"
          : undefined
      }
      ring={standing !== "passed"}
      {...said}
    />
  );
  return waits ? <WaitsOnYou>{glyph}</WaitsOnYou> : glyph;
}

/**
 * How many works a Mate has under way, Drafts and Pull requests together: one neutral count,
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
