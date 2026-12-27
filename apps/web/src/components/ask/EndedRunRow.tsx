/**
 * A crew run's pieces meter, the task's glyph, and an ended run's one row: what the crew's run
 * card draws, and what a run whose crew is gone is drawn as from its report alone.
 */
import { crewFarWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import { clockWords, dayWords, type HourClock, sameDay } from "@t3tools/shared/dateWords";
import { ChevronDownIcon, SquareKanbanIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Text } from "../ui/text";
import { PiecesBar } from "../zerops/crew/PiecesBar";
import type { CrewRunMeter } from "./crewRunCard.logic";

/** The card's one meter: a segment per piece of work, then how far the run is in words. */
export function PiecesMeter({
  meter,
  crowded = false,
}: {
  readonly meter: CrewRunMeter;
  /** Beside more than a phone's row has room for: there its words stand alone, and say the same. */
  readonly crowded?: boolean;
}) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <PiecesBar className={crowded ? "@max-sm:hidden" : undefined} segments={meter.segments} />
      <span className="text-caption whitespace-nowrap text-foreground tabular-nums">
        {crewFarWords(meter)}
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
        {meter === null ? null : <PiecesMeter meter={meter} />}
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
