import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Dot } from "./dot";

/** A state's tone: its dot and its word always stand together. */
export type StatusTone = "success" | "info" | "danger" | "warning" | "neutral";

/** A state as one word with its tone; `moving` while work on it is under way (the dot breathes). */
export interface StatusState {
  readonly word: ReactNode;
  readonly tone: StatusTone;
  readonly moving?: boolean | undefined;
}

/**
 * A state in a row: its dot, then its word, in the row's muted ink; red only when it failed. The
 * word wraps and is never hidden. A page's head says its state with `StatePill` instead; a Mate
 * list keeps `Badge`.
 */
function StatusMark({
  className,
  state,
}: {
  readonly className?: string;
  readonly state: StatusState;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-baseline gap-1.5",
        state.tone === "danger" ? "text-status-failed-text" : "text-muted-foreground",
        className,
      )}
      data-slot="status-mark"
      data-tone={state.tone}
    >
      <Dot className="shrink-0 self-center" pulse={state.moving === true} tone={state.tone} />
      <span className="min-w-0">{state.word}</span>
    </span>
  );
}

const PILL_TONE: Record<StatusTone, string> = {
  success: "bg-status-ok-surface text-status-ok-text",
  info: "bg-status-busy-surface text-status-busy-text",
  danger: "bg-status-failed-surface text-status-failed-text",
  warning: "bg-status-attention-surface text-status-attention-text",
  neutral: "bg-foreground/6 text-muted-foreground",
};

/** A state in a page's head, beside its title: the one place a pill stands. */
function StatePill({
  className,
  state,
}: {
  readonly className?: string;
  readonly state: StatusState;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-caption font-semibold",
        PILL_TONE[state.tone],
        className,
      )}
      data-slot="state-pill"
      data-tone={state.tone}
    >
      <Dot pulse={state.moving === true} tone={state.tone} />
      {state.word}
    </span>
  );
}

export { StatePill, StatusMark };
