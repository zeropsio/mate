/**
 * `CheckChips` — a verify's checks as one wrapping row of chips, each a glyph in its tone beside
 * the check's name and result.
 *
 * Presentational, props only (R2): every word is the reducer's.
 */
import type { JSX } from "react";
import { CheckIcon, ClockIcon, PlayIcon, XIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { type ProcessStep, type ProcessStepState } from "../primitives";
import { Badge } from "~/components/ui/badge";

const STEP_GLYPH: Record<
  ProcessStepState,
  { readonly Icon: typeof CheckIcon; readonly className: string }
> = {
  queued: { Icon: ClockIcon, className: "text-status-off" },
  running: { Icon: PlayIcon, className: "text-status-busy" },
  done: { Icon: CheckIcon, className: "text-status-ok-text" },
  failed: { Icon: XIcon, className: "text-status-failed-text" },
};

export function CheckChips({
  "aria-label": ariaLabel,
  steps,
}: {
  readonly "aria-label": string;
  readonly steps: ReadonlyArray<ProcessStep>;
}): JSX.Element {
  return (
    <ul aria-label={ariaLabel} className="flex flex-wrap gap-1.5" data-zerops-verify-checks>
      {steps.map((step) => {
        const { Icon, className } = STEP_GLYPH[step.state];
        return (
          <Badge data-zerops-process-state={step.state} key={step.id} render={<li />}>
            <Icon aria-hidden="true" className={cn("size-3", className)} />
            <span className="truncate">{step.label}</span>
            <span className="sr-only">{step.stateLabel}</span>
            {step.note !== undefined ? (
              <span className="text-muted-foreground tabular-nums">{step.note}</span>
            ) : null}
          </Badge>
        );
      })}
    </ul>
  );
}
