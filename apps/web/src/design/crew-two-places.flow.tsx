import {
  type CrewTaskCardState,
  CrewTaskStill,
  stillCrew,
} from "~/components/ask/__fixtures__/crewTask";
import { Popover } from "~/components/ui/popover";

import { ALL_IN, AT_WORK, CrewAtTaskStill, SMALL } from "./crew-at-task.fixtures";
import { CARD, FRAME, run } from "./crew-task.fixtures";
import states from "./crew-two-places.states";
import { workRow } from "./crews-card.fixtures";
import { defineFlow } from "./mount";

/** The crews' card beside the task's own card, both of one crew. */
function CrewTwoPlacesScene({ card }: { readonly card: CrewTaskCardState }) {
  const crew = stillCrew(card, FRAME);
  return (
    <div
      className="grid content-start items-start gap-8 bg-background p-6 grid-cols-[minmax(0,1fr)] max-sm:p-4 lg:grid-cols-[36rem_minmax(0,44rem)]"
      data-scene
    >
      <Popover>
        <div className="w-144 max-w-full rounded-card border border-border bg-popover [--mark-ground:var(--color-popover)]">
          <CrewAtTaskStill
            card={card}
            row={{ ...workRow("task", FRAME.task), said: null, onOpen: () => {} }}
          />
        </div>
      </Popover>
      <CrewTaskStill crew={crew} frame={FRAME} state={card} />
    </div>
  );
}

export default defineFlow(states, {
  view: CrewTwoPlacesScene,
  frame: "page",
  states: {
    "two-setup": { card: CARD.setup },
    "two-planning": { card: CARD.planning },
    "two-plan": { card: { run: run("plan") } },
    "two-small": { card: { run: SMALL } },
    "two-building": { card: CARD.building },
    "two-seven": { card: { run: AT_WORK } },
    "two-long": { card: { run: run("long") } },
    "two-question": { card: { run: run("choice") } },
    "two-held": { card: { run: run("held") } },
    "two-paused": { card: { run: run("paused") } },
    "two-wrapping": { card: { run: ALL_IN } },
  },
});
