/**
 * A crew run's pieces meter, the task's glyph, and an ended run's one row: what the crew's run
 * card draws, and what a run whose crew is gone is drawn as from its report alone.
 */
import { clockWords, dayWords, type HourClock, sameDay } from "@t3tools/shared/dateWords";
import { ChevronDownIcon, SquareKanbanIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Text } from "../ui/text";
import type { CrewRunMeter, CrewRunSegment } from "./crewRunCard.logic";

/** A segment's ink by what its piece is: done blue, building a lighter blue, yours amber. */
const SEGMENT_INK: Readonly<Record<CrewRunSegment, string>> = {
  done: "bg-status-busy",
  building: "bg-status-busy/40",
  waits: "bg-status-attention",
  failed: "bg-status-failed",
  left: "bg-muted-foreground/15",
};

/** The card's one meter: a segment per piece of work, then pieces done of pieces planned. */
export function PiecesMeter({
  meter,
  words,
  yours = false,
}: {
  readonly meter: CrewRunMeter;
  readonly words: string;
  /** The words are the reader's move, in place of the count: said in the attention ink. */
  readonly yours?: boolean;
}) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span aria-hidden="true" className="flex h-1 w-18 gap-0.5">
        {meter.segments.map((segment, index) => (
          <span
            className={cn(
              "h-full min-w-0 flex-1 rounded-full transition-colors duration-200 ease-out",
              SEGMENT_INK[segment],
            )}
            // A segment stands for its piece by place; the order says done, yours, then the rest.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
          />
        ))}
      </span>
      <span
        className={cn(
          "text-caption whitespace-nowrap tabular-nums",
          yours ? "font-medium text-status-attention-text" : "text-foreground",
        )}
      >
        {words}
      </span>
    </span>
  );
}

/** A task's glyph, leading the card as it leads every task's card. */
export const CrewTaskGlyph = () => <SquareKanbanIcon />;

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
          <PiecesMeter meter={meter} words={`${String(meter.done)} of ${String(meter.total)}`} />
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
