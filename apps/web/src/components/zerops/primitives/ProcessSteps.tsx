import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import type * as React from "react";

import { cn } from "~/lib/utils";
import { Alert } from "~/components/ui/alert";
import { Text } from "~/components/ui/text";
import { StepGlyph, type StepGlyphState } from "./StepGlyph";

/** A list's marks are every step list's: `StepGlyph`. */
const STEP_GLYPH: Record<ProcessStepState, StepGlyphState> = {
  queued: "waiting",
  running: "running",
  done: "done",
  failed: "failed",
};

type ProcessStepState = "queued" | "running" | "done" | "failed";

type ProcessStep = Readonly<{
  id: string;
  label: string;
  state: ProcessStepState;
  stateLabel: string;
  /** Muted text after the label, e.g. an attestation. */
  note?: string;
  /** Right-aligned, tabular-nums, formatted through {@link formatStepDuration}. */
  durationMs?: number;
}>;

/** `4s` under a minute, `1m` / `1m 12s` at or above it — the card's one format. Never negative. */
function formatStepDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return "0s";
  }
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
}

// A word that says nothing the glyph doesn't already say — never shown.
// "Skipped" keeps its word even though it shares the "done" glyph: a
// checkmark alone reads as done, not skipped.
const REDUNDANT_STATE_LABELS: ReadonlySet<string> = new Set(["Done", "Waiting"]);

type ProcessStepsProps = Omit<React.ComponentProps<"ol">, "children"> &
  (
    | {
        readonly steps: ReadonlyArray<ProcessStep>;
        /**
         * Without a density, a list of steps: each its mark, its name and what it reported, the
         * state in the same line where the mark does not say it, its time at the end. `rows` is a
         * list of results on its own.
         */
        readonly density?: undefined;
      }
    | ProcessRowsProps
  );

function ProcessSteps(props: ProcessStepsProps) {
  if (props.density === "rows") return <ProcessRows {...props} />;
  const { "aria-label": ariaLabel = "Process steps", className, steps, ...rest } = props;
  return (
    <ol
      {...rest}
      aria-label={ariaLabel}
      className={cn("space-y-1", className)}
      data-zerops-primitive="process-steps"
    >
      {steps.map((step) => (
        <li
          aria-current={step.state === "running" ? "step" : undefined}
          className="flex items-center gap-2"
          data-zerops-process-state={step.state}
          key={step.id}
        >
          <StepGlyph state={STEP_GLYPH[step.state]} />
          <span className="min-w-0 flex-1 text-line leading-5 text-foreground">
            {step.label}
            {step.note !== undefined ? (
              <span className="text-muted-foreground"> · {step.note}</span>
            ) : null}
            {REDUNDANT_STATE_LABELS.has(step.stateLabel) ? null : (
              <span className="ms-1.5 text-muted-foreground">{step.stateLabel}</span>
            )}
          </span>
          {step.durationMs !== undefined ? (
            <Text className="shrink-0" variant="meta">
              {formatStepDuration(step.durationMs)}
            </Text>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------ the rows */

/**
 * One row of a list of results (a Draft's check phase by phase, GitHub's checks): its state glyph,
 * its title and its time at the end, and a chevron where it opens on its reason (`body`). A closed
 * row is never tinted. One row is open at a time, first the one marked `open`.
 */
type ProcessSubRow = Readonly<{
  id: string;
  glyph?: StepGlyphState | undefined;
  title: string;
  time?: string | undefined;
  /** What an open row holds: its reason, muted, on the failure ground. */
  body?: Readonly<{ text: string }> | undefined;
  /** Opens first, before the person picks another. */
  open?: boolean | undefined;
}>;

/**
 * A list of results on its own (a sheet's Checks fold): each row its state glyph, its title and its
 * time at the end.
 */
type ProcessRowsProps = {
  readonly density: "rows";
  readonly rows: ReadonlyArray<ProcessSubRow>;
};

/** Times end on one x: a right-aligned column wide enough for "6m 20s". */
const ROW_TIME = "inline-block min-w-11 text-end";

/** {@link ProcessRowsProps}: one row open at a time, first the one the derivation names. */
function ProcessRows({
  "aria-label": ariaLabel = "Steps",
  rows,
}: Pick<React.ComponentProps<"ol">, "aria-label"> & ProcessRowsProps) {
  // undefined: the person has not picked; null: they closed the open one.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const named = rows.find((row) => row.open === true && row.body !== undefined)?.id ?? null;
  const open =
    picked === undefined || (picked !== null && !rows.some((row) => row.id === picked))
      ? named
      : picked;
  return (
    <ol
      aria-label={ariaLabel}
      className="m-0 grid list-none gap-px p-0"
      data-zerops-primitive="process-rows"
    >
      {rows.map((row) => {
        const opens = row.body !== undefined;
        const isOpen = opens && open === row.id;
        const toggle = () => setPicked(isOpen ? null : row.id);
        return (
          <li className="grid min-w-0" data-process-row={row.id} key={row.id}>
            <div
              aria-expanded={opens ? isOpen : undefined}
              className={cn(
                "-mx-2 flex min-h-7 min-w-0 items-center gap-2 rounded-control px-2 text-line text-foreground",
                opens &&
                  "cursor-pointer outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [@media(hover:hover)]:hover:bg-item-hover",
              )}
              onClick={opens ? toggle : undefined}
              onKeyDown={
                opens
                  ? (event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      toggle();
                    }
                  : undefined
              }
              role={opens ? "button" : undefined}
              tabIndex={opens ? 0 : undefined}
            >
              {row.glyph === undefined ? (
                <span aria-hidden="true" className="size-3.5 shrink-0" />
              ) : (
                <StepGlyph state={row.glyph} />
              )}
              <span className="min-w-0 flex-1 truncate">{row.title}</span>
              <Text
                className="flex shrink-0 items-center gap-2.5 empty:hidden"
                render={<span />}
                variant="meta"
              >
                {row.time === undefined ? null : <span className={ROW_TIME}>{row.time}</span>}
                {opens ? (
                  <span className="grid size-4 place-items-center">
                    {isOpen ? (
                      <ChevronDownIcon className="size-3.5" />
                    ) : (
                      <ChevronRightIcon className="size-3.5" />
                    )}
                  </span>
                ) : null}
              </Text>
            </div>
            {isOpen && row.body !== undefined ? (
              <div className="-mx-2 mt-1 mb-2" data-process-body="failed">
                <Alert surface="block" variant="error">
                  <Text render={<p />} variant="description">
                    {row.body.text}
                  </Text>
                </Alert>
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export { formatStepDuration, ProcessSteps };
export type { ProcessStep, ProcessStepState, ProcessSubRow };
