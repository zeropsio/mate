import { use, useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { type Failure, Mark } from "./RunMarks";
import { TimelineRowCtx } from "./timelineContext";
import {
  CallGroupContext,
  ChatLineContext,
  InSlotContext,
  ListedContext,
  PlopsContext,
  RidesContext,
} from "./runCardContext";

/**
 * A run of calls, one after another: each a line of the ledger, every call's
 * time on the well's one right edge. One holder for the run, so a call joining
 * it grows it at its foot and never re-keys a row above.
 */
export function CallGroup({ children }: { readonly children: ReactNode }) {
  const shownRef = useRef(false);
  useEffect(() => {
    shownRef.current = true;
  }, []);
  return (
    <CallGroupContext value={shownRef}>
      <div className="grid w-full min-w-0 gap-2" data-chat-calls>
        {children}
      </div>
    </CallGroupContext>
  );
}

/**
 * One call, as its line of the log — a failure by its red word, never a flood;
 * in the working row, with its mark in the row's column beside it. A call
 * joining a run of calls already there rises in on its own; one that came with
 * its run rises in with it.
 */
export function CallRow({
  kind,
  mark,
  failure = null,
  children,
}: {
  /** What the call stands for, for the page's own tests and probes. */
  readonly kind: string;
  /** Its mark in the working row: the Mate's face while it runs, its kind's once it is done. */
  readonly mark: ReactNode;
  /** Where it failed: still broken, or undone by a later step. */
  readonly failure?: Failure | null;
  readonly children: ReactNode;
}) {
  const group = use(CallGroupContext);
  // A call a resync brings is simply there.
  const { syncing } = use(TimelineRowCtx);
  // One riding in a card that plops rises in, though its card is new.
  const rides = use(RidesContext);
  const [joined] = useState(() => ((group?.current ?? false) || rides) && !syncing);
  const lineKey = use(ChatLineContext);
  // As it mounted: a call that landed by a plop never rises in later.
  const plopping = use(PlopsContext);
  const [plops] = useState(plopping);
  const inSlot = use(InSlotContext);
  // In a folded row's list it is a line of that row: the row is what the card's motion reads.
  if (use(ListedContext)) {
    return (
      <div
        className="relative min-w-0"
        data-chat-failed={failure ?? undefined}
        data-chat-kind={kind}
        data-quick-call
      >
        {children}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "relative min-w-0",
        joined && !plops && "animate-run-rise motion-reduce:animate-none",
      )}
      data-run-rises={joined && !plops ? "" : undefined}
      data-chat-bubble={failure === null ? "tool" : "failed"}
      data-chat-failed={failure ?? undefined}
      data-chat-kind={kind}
      data-chat-row
      data-run-key={lineKey ?? undefined}
    >
      {/* In the working row its mark stands off its words, over the row's column; in the log it
          is a line among lines and wears none. */}
      {inSlot ? (
        <span className="absolute end-full top-0 me-2">
          <Mark line="call">{mark}</Mark>
        </span>
      ) : null}
      {children}
    </div>
  );
}
