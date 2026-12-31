/**
 * A crew run's pieces meter, the task's glyph, and an ended run's one row: what the crew's run
 * card draws, and what a run whose crew is gone is drawn as from its report alone.
 */
import { crewFarWords, crewInReviewWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import { clockWords, dayWords, type HourClock, sameDay } from "@t3tools/shared/dateWords";
import { ChevronDownIcon, SquareKanbanIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Text } from "../ui/text";
import type { CrewRunMeter, CrewRunSegment } from "./crewRunCard.logic";

/**
 * A segment's ink by what its piece is: done blue, yours amber, failed red. A piece being built is
 * not done: it stays on the track, so "0 of 1" never reads as a full bar.
 */
const SEGMENT_INK: Readonly<Record<CrewRunSegment, string>> = {
  done: "bg-status-busy",
  waits: "bg-status-attention",
  failed: "bg-status-failed",
  left: "bg-muted-foreground/15",
};

/** The most pieces the meter draws one by one: past them its gaps would leave no ink to see. */
const SINGLE_SEGMENTS = 12;

/**
 * The meter's stretches in order, each its ink and how many pieces it stands for: a piece each, or
 * for a large plan one stretch per ink.
 */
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

/**
 * The card's one meter: a segment per piece of work, then pieces done of pieces planned, and beside
 * them, where its line is wide enough, how many of the rest are in review.
 */
export function PiecesMeter({
  meter,
  last,
  barGoes,
  reviewGoes = "max-sm:hidden @max-lg:hidden",
}: {
  readonly meter: CrewRunMeter;
  /** With every piece in, what comes last, in the count's place (`CrewLineEnd`). */
  readonly last?: string | undefined;
  /** The width of its container under which its words stand alone, and say the same. */
  readonly barGoes?: "max-sm:hidden" | "@max-sm:hidden" | "@max-md:hidden" | undefined;
  /** Where the second fact gives way, so what its row is about stays whole. */
  readonly reviewGoes?: "max-sm:hidden @max-lg:hidden" | "@max-[40rem]:hidden" | "hidden";
}) {
  const review = crewInReviewWords(meter);
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span aria-hidden="true" className={cn("flex h-1 w-18 gap-0.5", barGoes)}>
        {stretches(meter.segments).map(({ ink, pieces }, index) => (
          <span
            className={cn(
              "h-full min-w-0 basis-0 rounded-full transition-colors duration-200 ease-out",
              SEGMENT_INK[ink],
            )}
            style={{ flexGrow: pieces }}
            // A segment stands for its piece by place; the order says done, yours, then the rest.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
          />
        ))}
      </span>
      <span className="text-caption whitespace-nowrap text-foreground tabular-nums">
        {last ?? crewFarWords(meter)}
        {review === null || last !== undefined ? null : (
          <span className={cn("text-muted-foreground", reviewGoes)}>{` · ${review}`}</span>
        )}
      </span>
    </span>
  );
}

/** A task's glyph, leading the card as it leads every task's card. */
const CrewTaskGlyph = () => <SquareKanbanIcon />;

/** A run that ended at `at`: today its time, earlier its day. */
export function endedWhen(at: string | null, nowMs: number, clock: HourClock): string | null {
  if (at === null) return null;
  if (Number.isNaN(Date.parse(at))) return null;
  return sameDay(at, nowMs) ? clockWords(at, "time", clock) : dayWords(at, "day");
}

/**
 * An ended run's one row: the task's glyph and title, its meter, the Draft it went into where it
 * names one, how it ended and when, then its chevron where there is a card to open. A run whose
 * crew is gone has none (`crewReportRow`): nothing on its row presses.
 */
export function EndedRunRow({
  title,
  meter,
  draft = null,
  ended,
  when,
  open,
}: {
  readonly title: string;
  readonly meter: CrewRunMeter | null;
  /** The Draft it went into, as a press to its change. */
  readonly draft?: ReactNode;
  readonly ended: string | null;
  /** When it ended (`endedWhen`); `null` where unknown. */
  readonly when: string | null;
  /** Its card, opened in place; absent where there is none. */
  readonly open?: { readonly label: string; readonly onOpen: () => void } | undefined;
}) {
  return (
    <Card data-crew-run="row" variant="default">
      <div className="flex min-h-12 min-w-0 items-center gap-3 px-3 py-2 sm:px-4">
        <span aria-hidden="true" className="flex shrink-0 text-muted-foreground [&_svg]:size-4">
          <CrewTaskGlyph />
        </span>
        <Text className="min-w-0 flex-1" truncate variant="heading">
          {title}
        </Text>
        {meter === null ? null : (
          <span className="flex shrink-0 max-sm:hidden">
            <PiecesMeter meter={meter} />
          </span>
        )}
        {draft}
        {ended === null ? null : (
          <Text className="shrink-0 whitespace-nowrap" variant="note">
            <span className="text-foreground">{when === null ? ended : `${ended} ${when}`}</span>
          </Text>
        )}
        {open === undefined ? null : (
          <Button aria-label={open.label} onClick={open.onOpen} size="icon-sm" variant="ghost">
            <ChevronDownIcon />
          </Button>
        )}
      </div>
    </Card>
  );
}
