/**
 * A crew's run as one small bar, a segment per piece: what is done, what is in review, what waits
 * on the reader or broke, and the rest on the track. The run's meter and the overview's line draw it.
 */
import type { CrewProgress } from "@t3tools/contracts";

import type { CrewRunSegment } from "~/components/ask/crewRunCard.logic";
import { cn } from "~/lib/utils";

/**
 * A segment's ink by what its piece is: done blue, in review the same blue lighter, yours amber,
 * failed red. A piece being built stays on the track, so "0 of 1" never reads as a full bar.
 */
const SEGMENT_INK: Readonly<Record<CrewRunSegment, string>> = {
  done: "bg-status-busy",
  review: "bg-status-busy/40",
  waits: "bg-status-attention",
  failed: "bg-status-failed",
  left: "bg-muted-foreground/15",
};

/** The most pieces the bar draws one by one: past them its gaps would leave no ink to see. */
const SINGLE_SEGMENTS = 12;

/** The segments of a run known by its counts alone. */
export const progressSegments = ({
  done,
  review = 0,
  total,
}: CrewProgress): ReadonlyArray<CrewRunSegment> =>
  Array.from({ length: total }, (_, index) =>
    index < done ? "done" : index < done + review ? "review" : "left",
  );

/** The bar's stretches in order, each its ink and how many pieces it stands for. */
function stretches(
  segments: ReadonlyArray<CrewRunSegment>,
): ReadonlyArray<{ readonly ink: CrewRunSegment; readonly pieces: number }> {
  if (segments.length <= SINGLE_SEGMENTS) return segments.map((ink) => ({ ink, pieces: 1 }));
  const drawn: Array<{ ink: CrewRunSegment; pieces: number }> = [];
  for (const ink of segments) {
    const last = drawn.at(-1);
    if (last?.ink === ink) last.pieces += 1;
    else drawn.push({ ink, pieces: 1 });
  }
  return drawn;
}

export function PiecesBar({
  segments,
  className,
}: {
  readonly segments: ReadonlyArray<CrewRunSegment>;
  readonly className?: string | undefined;
}) {
  return (
    <span aria-hidden="true" className={cn("flex h-1 w-18 shrink-0 gap-0.5", className)}>
      {stretches(segments).map(({ ink, pieces }, index) => (
        <span
          className={cn(
            "h-full min-w-0 basis-0 rounded-full transition-colors duration-200 ease-out",
            SEGMENT_INK[ink],
          )}
          style={{ flexGrow: pieces }}
          // A segment stands for its piece by place: done, in review, yours, then the rest.
          // oxlint-disable-next-line react/no-array-index-key
          key={index}
        />
      ))}
    </span>
  );
}
