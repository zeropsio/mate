import { Fragment, useState, type CSSProperties, type ReactNode, type SVGProps } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { Dot, type DotTone } from "./dot";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./tooltip";

/** A stop's ink: the dot tones but `current`, which only a corner mark takes. */
export type StopsTone = Exclude<DotTone, "current">;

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
  if (index === at) return <Dot pulse={pulse} size="md" tone={tone} />;
  return index < at ? <Dot size="sm" tone="neutral" /> : <Dot hollow size="sm" tone="neutral" />;
}

/**
 * A thing's way through a fixed run of stops, drawn as one line: the stops it passed filled, the
 * one it stands at lit in its state's tone (breathing while work runs there, still with reduced
 * motion), those still ahead hollow. Each mark names its stop on hover; `labelled` names every
 * stop under its mark instead, where there is room (an opened panel), the one it stands at in the
 * attention ink where it waits on the reader (`warning`); `said` names the whole line
 * in one tooltip instead, where a row has room for no more (a list row: where it stands, whose,
 * what comes next). `lead` stands before the
 * first stop, joined to it by a walked track: who or what set it going (who put a task); on a
 * phone it gives way, so the words keep their room. `words`
 * follow the line: where it stands now in a few words, `strong` where they wait on the reader,
 * and `fact` says the one fact under them on hover. `at` is -1 before the first stop.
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
          index !== at || leaving
            ? "text-muted-foreground"
            : tone === "warning"
              ? "font-medium text-status-attention-text"
              : "font-medium text-foreground",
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
            <Dot pulse={pulse} size="md" tone={tone} />
          </span>
        </span>
      )}
    </div>
  );
}

/** A work's stop: Backlog, In progress, In review, Merged, Live. */
export type StopIndex = 0 | 1 | 2 | 3 | 4;

/** Whose ink a stop glyph takes: its stop's own, or what the work's state says over it. */
export type StopGlyphTone = "own" | "attention" | "failed" | "muted";

type GlyphProps = Omit<SVGProps<SVGSVGElement>, "children">;

/** A stop picture's frame: a 16-unit grid at lucide's stroke weight, so it sits beside its icons. */
function Glyph({ children, ...props }: GlyphProps & { readonly children: ReactNode }) {
  return (
    <svg
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={4 / 3}
      viewBox="0 0 16 16"
      {...props}
    >
      {children}
    </svg>
  );
}

/** Backlog: the sheet waits in the tray; nobody has picked it up. */
function BacklogGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M1.5 9.5h3.25l1 1.75h4.5l1-1.75h3.25" />
      <path d="M1.5 9.5V13a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9.5" />
      <path d="M3.75 9.5V3a1.5 1.5 0 0 1 1.5-1.5h5.5a1.5 1.5 0 0 1 1.5 1.5v6.5" />
      <path d="M6.25 4.5h3.5M6.25 7h2" />
    </Glyph>
  );
}

/** In progress: a pencil on the sheet; a Mate is writing it. */
function InProgressGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M10.5 6.5V3A1.5 1.5 0 0 0 9 1.5H3.5A1.5 1.5 0 0 0 2 3v10a1.5 1.5 0 0 0 1.5 1.5h3" />
      <path d="M4.5 5h3.5M4.5 8h2" />
      <path d="M12.25 7.75a1.25 1.25 0 0 1 1.77 1.77L9.5 14.04l-2.4.6.6-2.4z" />
    </Glyph>
  );
}

/** In review: the sheet with a check badge; it waits for the person's yes. */
function InReviewGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M7.75 14.5H3.5A1.5 1.5 0 0 1 2 13V3a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 11 3v4" />
      <path d="M4.5 5h4M4.5 8h2.5" />
      <circle cx="11.5" cy="11.5" r="3" />
      <path d="M10.25 11.6l.85.85 1.65-1.75" />
    </Glyph>
  );
}

/** Merged: the open book; the sheet is bound into main. */
function MergedGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M8 4.75v9.5" />
      <path d="M8 4.75C6.5 3.4 4.4 2.85 1.5 3v9.5c2.9-.15 5 .4 6.5 1.75 1.5-1.35 3.6-1.9 6.5-1.75V3c-2.9-.15-5 .4-6.5 1.75z" />
    </Glyph>
  );
}

/** Live: the sheet folded and flown out; everyone has it. */
function LiveGlyph(props: GlyphProps) {
  return (
    <Glyph {...props}>
      <path d="M14.5 1.5 1.5 6.75l5 2.25 2.25 5z" />
      <path d="M14.5 1.5 6.5 9" />
    </Glyph>
  );
}

/** One picture per stop: the work as one sheet, in the tray, written, badged, bound, flown out. */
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
  attention: "text-status-attention-text",
  failed: "text-status-failed-text",
  muted: "text-muted-foreground",
} as const;

/** Share the mark's ink with its change number. */
export function stopInk(stop: StopIndex, tone: StopGlyphTone = "own"): string {
  return tone === "own" ? STOP_INK[stop] : TONE_INK[tone];
}

/**
 * A work's lead: the glyph of the stop it stands at, in that stop's ink, or the attention ink where
 * it waits on the reader, the failed ink where it failed and muted where it is stopped. `label` is
 * the stop's name from its owner; it is what a screen reader says.
 */
function StopGlyph({
  stop,
  label,
  tone = "own",
  size = "sm",
}: {
  readonly stop: StopIndex;
  readonly label: string;
  readonly tone?: StopGlyphTone;
  readonly size?: "sm" | "lg";
}) {
  const Icon = STOP_ICONS[stop];
  return (
    <Icon
      aria-label={label}
      className={cn("shrink-0", size === "sm" ? "size-3.5" : "size-5", stopInk(stop, tone))}
      data-slot="stop-glyph"
      data-stop={stop}
      role="img"
    />
  );
}

export { StopGlyph, Stops };
