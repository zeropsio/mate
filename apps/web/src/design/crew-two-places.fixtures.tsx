/** The scene of a crew at its task in the two places that draw it: the crews' card and the task's. */
import {
  type CrewTaskCardState,
  CrewTaskClock,
  CrewTaskStill,
  stillCrew,
} from "~/components/ask/__fixtures__/crewTask";
import { Popover } from "~/components/ui/popover";

import { CrewAtTaskStill } from "./crew-at-task.fixtures";
import { FRAME } from "./crew-task.fixtures";
import { workRow } from "./crews-card.fixtures";

const opensNothing = () => {};

/** The crews' card beside the task's own card, both of one crew. */
export function CrewTwoPlacesScene({
  card,
  now,
}: {
  readonly card: CrewTaskCardState;
  /** What the running clocks count to, where the made-up run is dated; absent, the page's own. */
  readonly now?: number;
}) {
  const crew = stillCrew(card, FRAME);
  return (
    <CrewTaskClock now={now}>
      <div
        className="grid content-start items-start gap-8 bg-background p-6 grid-cols-[minmax(0,1fr)] max-sm:p-4 lg:grid-cols-[36rem_minmax(0,44rem)]"
        data-scene
      >
        <Popover>
          <div className="w-144 max-w-full rounded-card border border-border bg-popover [--mark-ground:var(--color-popover)]">
            <CrewAtTaskStill
              card={card}
              row={{ ...workRow("task", FRAME.task), said: null, onOpen: opensNothing }}
            />
          </div>
        </Popover>
        <CrewTaskStill crew={crew} frame={FRAME} state={card} />
      </div>
    </CrewTaskClock>
  );
}
