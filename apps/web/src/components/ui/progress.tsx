import { CheckIcon, CircleAlertIcon, CircleDashedIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { FailureDetails } from "./failure";
import { Meter } from "./meter";
import { progressClock, progressFraction, type ProgressState } from "./progress.logic";
import { Spinner } from "./spinner";
import { useForwardOnly } from "./useForwardOnly";

export type ProgressView =
  | { readonly state: "running" }
  /** Stopped until a person acts, and it goes on from the same step: no clock, no estimate. */
  | { readonly state: "waiting" }
  | {
      readonly state: "done";
      /** What it made, as the line it becomes: "HQ is ready". */
      readonly result: ReactNode;
      /** Where to go next, at the row's end: "Open HQ". */
      readonly action?: ReactNode;
    }
  | {
      readonly state: "failed";
      /** Why it stopped, in the person's words. */
      readonly cause: ReactNode;
      /** The one action that fixes the cause, at the row's end. */
      readonly action?: ReactNode;
      /** The source's own words, folded under Details. */
      readonly details?: ReactNode;
    };

const RUNNING: ProgressView = { state: "running" };

const METER_TONE = {
  running: "primary",
  waiting: "warning",
  done: "success",
  failed: "danger",
} as const satisfies Record<ProgressState, string>;

/**
 * A long operation, as one row: the step it is on in words that replace themselves in place (never
 * a growing list), its clock beside an honest estimate that says when it overruns, and a bar that
 * only moves forward. Done, the row becomes its result; stopped, it says why and offers the one
 * action that fixes it — the clock and the bar (a `Meter`) stay where they stopped. Waiting for a
 * person, it keeps its step's words and the bar, in amber, and says no time.
 */
function Progress({
  steps,
  at,
  view = RUNNING,
  startedAtMs = null,
  endedAtMs = null,
  estimateMs = null,
  paceMs = null,
  pacedFromMs = null,
  nowMs,
  identity = "",
  className,
  label,
  renderSurface,
  size = "md",
  look = "row",
  glyph = true,
  meter: drawsMeter = true,
}: {
  /** Each step's words while it runs: "Deploying HQ". */
  readonly steps: readonly string[];
  /** The step it is on, from 0. */
  readonly at: number;
  readonly view?: ProgressView | undefined;
  /** When it began, from the source's evidence; `null` when unknown — the row then has no clock. */
  readonly startedAtMs?: number | null;
  /** When it ended, done or stopped: the clock stays there. */
  readonly endedAtMs?: number | null;
  /** The measured usual duration of the whole operation. */
  readonly estimateMs?: number | null;
  /**
   * How long it usually takes, where its steps say little of how far it has got: the bar is paced
   * by time instead (`progressFraction`), and the row says no estimate of its own — its caller
   * says it once, in its own place.
   */
  readonly paceMs?: number | null;
  /**
   * Where its start is unknown (`startedAtMs` null): when the page began watching it, for its
   * paced bar alone. The row says no time it does not know: the clock stays off.
   */
  readonly pacedFromMs?: number | null;
  /** The caller's clock, when it has one; else the row reads the shared second while it runs. */
  readonly nowMs?: number | undefined;
  /** The operation's identity: a new one starts its bar afresh. */
  readonly identity?: string;
  readonly className?: string;
  /** The operation's name for assistive technology: "Setting up HQ". */
  readonly label: string;
  /** Places the meter with the surface accompanying the progress row. */
  readonly renderSurface?: ((meter: ReactElement) => ReactNode) | undefined;
  /**
   * `md` a row of its own; `sm` inside a line of text: its glyph, words and clock at the line's
   * size, the row no taller than the line, the meter close under it; `inline` one line (a card's
   * check), a short meter between its words and its clock; in a narrow container (a phone's card)
   * its words keep the line with the clock and the meter runs under them, full width.
   */
  readonly size?: "md" | "sm" | "inline";
  /** `page`: the one thing on its page, its mark a turning spinner; mark and bar in the page's ink. */
  readonly look?: "row" | "page" | undefined;
  /** Its state's mark before its words; none where the row stands in a list whose marks say it. */
  readonly glyph?: boolean | undefined;
  /** No meter where it could not move: one step, with no estimate or pace to move it by. */
  readonly meter?: boolean | undefined;
}) {
  const state: ProgressState = view.state;
  // A step once reached stays reached: an input that lags behind never takes the row back.
  const reached = useForwardOnly(at, `${identity}:step`);
  const ownNow = useSecondsNowMs(nowMs === undefined && state === "running");
  const now = nowMs ?? ownNow;
  const ended = state === "running" ? null : (endedAtMs ?? now);
  // An ended row whose end is unknown says no time rather than one it would make up.
  const clock = progressClock({
    startedAtMs:
      state === "waiting" || (state !== "running" && endedAtMs === null) ? null : startedAtMs,
    nowMs: now,
    endedAtMs: ended,
    estimateMs,
  });
  const fraction = useForwardOnly(
    progressFraction({
      at: reached,
      count: steps.length,
      elapsedMs:
        (startedAtMs ?? pacedFromMs) === null
          ? null
          : (ended ?? now) - (startedAtMs ?? pacedFromMs ?? 0),
      estimateMs,
      paceMs,
      state,
    }),
    identity,
  );
  const step = steps[Math.min(Math.max(0, reached), steps.length - 1)] ?? "";
  const words = view.state === "done" ? view.result : view.state === "failed" ? view.cause : step;
  const action =
    view.state === "running" || view.state === "waiting" ? null : (view.action ?? null);
  const time = [clock.elapsed, clock.note].filter((part) => part !== null).join(" · ");
  const attached = renderSurface !== undefined;
  const inline = size === "inline";
  const line = size !== "md";
  const page = look === "page";
  const meter = !drawsMeter ? null : (
    <Meter
      className={
        attached
          ? "h-[3px]"
          : inline
            ? "w-28 shrink-0 @max-md:order-last @max-md:w-full"
            : undefined
      }
      color={(attached || page) && state === "running" ? "var(--foreground)" : undefined}
      label={label}
      role="progressbar"
      tone={METER_TONE[state]}
      value={fraction}
    />
  );
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        attached ? "gap-4 sm:gap-5" : line ? "gap-1.5" : "gap-2",
        className,
      )}
      data-progress-state={state}
      data-slot="progress"
    >
      <div
        className={cn(
          "flex min-w-0 items-center gap-2",
          attached ? "min-h-5 justify-center px-5" : line ? "min-h-5" : "min-h-7",
          inline
            ? "gap-3 @max-md:flex-wrap @max-md:gap-y-1.5"
            : // Longer than usual, its time says so: under its words where both do not fit.
              clock.overrun && "flex-wrap",
        )}
      >
        <span
          aria-hidden="true"
          hidden={!glyph}
          className={cn(
            "flex shrink-0 items-center justify-center *:size-full",
            line ? "size-3.5" : "size-4",
            state === "running" && (page ? "text-foreground" : "text-primary"),
            state === "done" && "text-success",
            state === "failed" && "text-status-failed-text",
            state === "waiting" && "text-status-attention-text",
          )}
        >
          {state === "done" ? (
            <CheckIcon />
          ) : state === "failed" || state === "waiting" ? (
            <CircleAlertIcon />
          ) : page ? (
            <Spinner />
          ) : (
            <CircleDashedIcon />
          )}
        </span>
        <span
          aria-live="polite"
          className={cn(
            "min-w-0 text-foreground",
            line ? "text-line" : page ? "text-emphasis" : "text-body",
            inline
              ? "truncate @max-md:flex-1 @max-md:basis-0"
              : !attached && (clock.overrun ? "flex-auto" : "flex-1"),
          )}
          data-slot="progress-words"
          role={state === "failed" ? "alert" : "status"}
        >
          {words}
        </span>
        {inline ? meter : null}
        {time === "" ? null : (
          <span
            className={cn(
              "shrink-0 tabular-nums",
              line ? "text-line" : "text-caption",
              clock.overrun ? "text-foreground" : "text-muted-foreground",
            )}
            data-slot="progress-time"
          >
            {time}
          </span>
        )}
        {action === null ? null : <span className="shrink-0">{action}</span>}
      </div>
      {inline || meter === null ? null : renderSurface === undefined ? meter : renderSurface(meter)}
      {view.state === "failed" && view.details !== undefined && view.details !== null ? (
        <FailureDetails>{view.details}</FailureDetails>
      ) : null}
    </div>
  );
}

export { Progress };
