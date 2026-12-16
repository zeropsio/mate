/**
 * A part's address arriving, for the design harness: the card with its tiles as they stand
 * (`before`) and, under it, a press that stands for the runs report naming the address, after
 * which the same card is drawn with it (`after`), so the tile turns into its press where it stands
 * and nothing beside it moves. Fixtures only: nothing here ships.
 */
import { useState } from "react";

import { Button } from "../../../ui/button";
import { ChangeCard, type ChangeCardProps } from "../ChangeCard";

export function SitesArrivingStill({
  before,
  after,
}: {
  readonly before: ChangeCardProps;
  readonly after: ChangeCardProps;
}) {
  const [arrived, setArrived] = useState(false);
  return (
    <div className="grid gap-4">
      <ChangeCard {...(arrived ? after : before)} />
      <div>
        <Button
          data-sites-arrive=""
          onClick={() => setArrived(!arrived)}
          size="sm"
          variant="secondary"
        >
          {arrived ? "Back to building" : "Its address arrives"}
        </Button>
      </div>
    </div>
  );
}
