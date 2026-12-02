import type { ChangeHistoryStep } from "@t3tools/client-runtime/zerops";

import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";

const MARK = { done: "neutral", failed: "danger", live: "success" } as const;

/**
 * What happened to a change, oldest first (`changeHistory`): each step's words, red where it
 * failed, and its time where HQ recorded one. Its dots stand in the column of the line's mark.
 */
export function ChangeHistoryList({
  steps,
  timeOf,
}: {
  readonly steps: ReadonlyArray<ChangeHistoryStep>;
  /** A recorded time in the reader's own format. */
  readonly timeOf: (at: string) => string;
}) {
  return (
    <ol aria-label="What happened to it" className="flex min-w-0 flex-col gap-1">
      {steps.map((step) => (
        <Text className="flex min-w-0 gap-1.5" key={step.key} render={<li />} variant="remark">
          <span aria-hidden="true" className="flex h-lh w-3.5 shrink-0 items-center justify-center">
            <Dot size="sm" tone={MARK[step.tone]} />
          </span>
          <span className="min-w-0 wrap-break-word">
            <span className={step.tone === "failed" ? "text-status-failed-text" : undefined}>
              {step.words}
            </span>
            {step.at === undefined ? null : (
              <Text className="ms-2" render={<span />} variant="meta">
                {timeOf(step.at)}
              </Text>
            )}
          </span>
        </Text>
      ))}
    </ol>
  );
}
