import type { ReactNode } from "react";
import { cn } from "~/lib/utils";

// ---------------------------------------------------------------------------
// A bubble
// ---------------------------------------------------------------------------

// The log is a ledger (the owner's board, 2026-11-10: "one quiet log, one loud now"): what the
// Mate did, thought and said on the way are lines in the well, no box around any of them and no
// mark beside them. What it said reads as ink among grey steps; the person's own words keep
// their bubble on their side.

/**
 * The log's two sizes, by weight (K14): what anyone said — the person's words, the Mate's — at
 * the conversation's 15 px in ink; everything else at 13 px, grey: what it did (a call's row), what it thought, a
 * time, a caption, the way to more, code.
 */
export const WORDS = "text-prose";
export const META = "text-line";
/** A row's first line in the log: what it did, 13 px on the well's 20 px line. */
export const ROW = "text-line";

/** How a line reads: its words to the person, a thought, a thing it did — and in what state. */
type BubbleTone = "speech" | "thought" | "tool";

const BUBBLE_TONE: Record<BubbleTone, string> = {
  // Its words on the way: ink, among the grey steps.
  speech: "w-full text-foreground [--run-item-ground:var(--run-tray)]",
  // Talking to itself: plain words in the well, quiet.
  thought: "w-full text-muted-foreground [--run-item-ground:var(--run-tray)]",
  // A thing it did: a grey line in the well.
  tool: "w-full text-muted-foreground",
};

/**
 * A line's box in the log, as wide as the well's column. Named a bubble for what reads it — the
 * well's motion, the page's probes — though none of them draws a surface.
 */
export function Bubble({
  tone,
  kind,
  size = WORDS,
  className,
  children,
}: {
  readonly tone: BubbleTone;
  /** What the line stands for, for the page's own tests and probes. */
  readonly kind: string;
  /** Its words' size, for a row or a thought: said at the words' size, thought at the quiet one. */
  readonly size?: typeof WORDS | typeof META | typeof ROW;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={cn("min-w-0", size, BUBBLE_TONE[tone], className)}
      data-chat-bubble={tone}
      data-chat-kind={kind}
    >
      {children}
    </div>
  );
}

/** Only an open the person made rises; a carried, a first or a landing one is simply there. */
export function rises(made: boolean): string | false {
  return made && "animate-detail-in motion-reduce:animate-none";
}
