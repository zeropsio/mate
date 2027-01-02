/**
 * The scene of a crew at its task in the places that draw it: the top bar's faces, the crews' card
 * they open, and the task's own card.
 */
import {
  type CrewTaskCardState,
  CrewTaskClock,
  CrewTaskStill,
  stillBarCrews,
  stillCrew,
} from "~/components/ask/__fixtures__/crewTask";
import { Popover } from "~/components/ui/popover";
import { CrewLights } from "~/components/zerops/crew/CrewLights";

import { CrewAtTaskStill } from "./crew-at-task.fixtures";
import { FRAME } from "./crew-task.fixtures";
import { workRow } from "./crews-card.fixtures";

const opensNothing = () => {};

/** Its crew's faces over the crews' card, beside the task's own card: all three of one crew. */
export function CrewTwoPlacesScene({
  card,
  now,
}: {
  readonly card: CrewTaskCardState;
  /** What the running clocks count to, where the made-up run is dated; absent, the page's own. */
  readonly now?: number;
}) {
  const crew = stillCrew(card, FRAME);
  const inBar = stillBarCrews(card, FRAME);
  return (
    <CrewTaskClock now={now}>
      <div
        className="grid content-start items-start gap-8 bg-background p-6 grid-cols-[minmax(0,1fr)] max-sm:p-4 xl:grid-cols-[48rem_minmax(0,44rem)]"
        data-scene
      >
        <Popover>
          <div className="@container/app-bar flex w-3xl max-w-full flex-col gap-3">
            {inBar.length === 0 ? null : (
              <CrewLights
                card={(part) => <span className="flex">{part}</span>}
                crews={inBar}
                raise={() => null}
              />
            )}
            <div className="w-144 max-w-full rounded-card border border-border bg-popover [--mark-ground:var(--color-popover)]">
              <CrewAtTaskStill
                card={card}
                row={{ ...workRow("task", FRAME.task), said: null, onOpen: opensNothing }}
              />
            </div>
          </div>
        </Popover>
        <CrewTaskStill crew={crew} frame={FRAME} state={card} />
      </div>
    </CrewTaskClock>
  );
}
