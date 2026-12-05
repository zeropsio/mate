import { Fragment, type ReactNode } from "react";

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
 * stop under its mark instead, where there is room (an opened panel); `said` names the whole line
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
                index === at ? "font-medium text-foreground" : "text-muted-foreground",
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
    <span className={cn("flex min-w-0 items-center gap-2.5", className)} data-slot="stops">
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

export { Stops };
