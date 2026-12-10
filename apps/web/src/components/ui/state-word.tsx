import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { Dot } from "./dot";

/** A state word's ink: its tone's text colour. Only a wait on the reader is amber. */
const INK = {
  neutral: "text-muted-foreground",
  info: "text-status-busy-text",
  warning: "text-status-attention-text font-medium",
  danger: "text-status-failed-text font-medium",
} as const;

type StateWordTone = keyof typeof INK;

/** Its words' wrap by where the room narrows (`wrap`). */
const WRAP = {
  container: "@max-xl:[text-wrap-style:pretty] @xl:truncate",
  phone: "max-sm:[text-wrap-style:pretty] sm:truncate",
} as const;

type StateWordProps = Omit<ComponentProps<"span">, "children"> & {
  readonly tone: StateWordTone;
  /** Something runs now: a breathing dot leads the word. */
  readonly pulse?: boolean;
  readonly children: string;
  /**
   * Where its words wrap whole instead of cut to one line: below the Board's wide container
   * (`"container"`, a row's words) or on a phone (`"phone"`); cut everywhere by default. A failure's
   * why is read whole on a phone.
   */
  readonly wrap?: keyof typeof WRAP | undefined;
};

/**
 * The one drawing of a named state's words (docs/architecture/project-board.md §1): the word in
 * its tone's ink, led by a breathing dot while something runs and by a dot for a failure. A state's
 * words come from its answer (`rowStateView`); this draws them the same on a Board row, a card's
 * head, Needs you and the phone. A failure is its word and a dot, never a coloured edge.
 */
function StateWord({ tone, pulse = false, className, wrap, children, ...props }: StateWordProps) {
  return (
    <span
      {...props}
      className={cn("inline-flex min-w-0 items-center gap-1.5 text-line", INK[tone], className)}
      data-slot="state-word"
      data-tone={tone}
      role={tone === "danger" ? "alert" : props.role}
    >
      {pulse ? <Dot pulse tone="info" /> : tone === "danger" ? <Dot tone="danger" /> : null}
      <span className={cn("min-w-0", wrap === undefined ? "truncate" : WRAP[wrap])}>
        {children}
      </span>
    </span>
  );
}

export { StateWord, type StateWordTone };
