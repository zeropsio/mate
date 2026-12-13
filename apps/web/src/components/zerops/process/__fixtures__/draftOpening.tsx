/**
 * The moment a Draft opens, for the design harness: the card of work no Draft holds yet (`before`)
 * and, under it, a press that stands for its Mate opening the Draft, after which the same card is
 * drawn as that Draft's (`after`), so its number and title arrive where they stand. Fixtures only:
 * nothing here ships.
 */
import { useState } from "react";

import { Button } from "../../../ui/button";
import { ChangeCard, type ChangeCardProps } from "../ChangeCard";

export function DraftOpeningStill({
  before,
  after,
}: {
  readonly before: ChangeCardProps;
  readonly after: ChangeCardProps;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <div className="grid gap-4">
      <ChangeCard {...(opened ? after : before)} />
      <div>
        <Button onClick={() => setOpened(!opened)} size="sm" variant="secondary">
          {opened ? "Back to no Draft" : "Its Mate opens its Draft"}
        </Button>
      </div>
    </div>
  );
}
