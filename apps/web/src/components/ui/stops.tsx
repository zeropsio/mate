import { Fragment, type ReactNode, type SVGProps } from "react";

import { cn } from "~/lib/utils";
import { Dot, type DotTone } from "./dot";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./tooltip";

/** A stop's ink: the dot tones but `current`, which only a corner mark takes. */
export type StopsTone = Exclude<DotTone, "current">;

/** The track between two stops: walked, or still ahead. */
function Track({ walked, labelled }: { readonly walked: boolean; readonly labelled: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "h-px shrink-0",
        labelled ? "mx-1 flex-1" : "w-3",
        walked ? "bg-status-off" : "bg-foreground/15",
      )}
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
    return (
      <ol className={cn("m-0 flex min-w-0 list-none p-0", className)} data-slot="stops">
        {stops.map((name, index) => (
          <li
            aria-current={index === at ? "step" : undefined}
            className="grid min-w-0 flex-1 basis-0 gap-1.5"
            key={name}
          >
            <span className="flex h-2 items-center">
              <span className="flex size-2 shrink-0 items-center justify-center">
                <Mark at={at} index={index} pulse={pulse} tone={tone} />
              </span>
              {index === stops.length - 1 ? null : <Track labelled walked={index < at} />}
            </span>
            <span
              className={cn(
                "truncate text-caption",
                index !== at
                  ? "text-muted-foreground"
                  : tone === "warning"
                    ? "font-medium text-status-attention-text"
                    : "font-medium text-foreground",
              )}
            >
              {name}
            </span>
          </li>
        ))}
      </ol>
    );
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
      {index === 0 ? null : <Track labelled={false} walked={index <= at} />}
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
            <Track labelled={false} walked />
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

/** A stop's own ink: Backlog rests, the two working stops are busy, the two done stops are ok. */
const STOP_INK = [
  "text-muted-foreground",
  "text-status-busy",
  "text-status-busy",
  "text-status-ok",
  "text-status-ok",
] as const;

const TONE_INK = {
  attention: "text-status-attention",
  failed: "text-status-failed",
  muted: "text-muted-foreground",
} as const;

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
      className={cn(
        "shrink-0",
        size === "sm" ? "size-3.5" : "size-5",
        tone === "own" ? STOP_INK[stop] : TONE_INK[tone],
      )}
      data-slot="stop-glyph"
      data-stop={stop}
      role="img"
    />
  );
}

export { StopGlyph, Stops };
