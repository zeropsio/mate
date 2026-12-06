import { workCardStates, type WorkCardColumn } from "./work-card.fixtures";
import { defineFlow } from "./mount";
import states from "./work-card.states";

/** The cards and chapter heads of one moment, a row of the conversation apart as its timeline stands them. */
function WorkCardColumnView({ rows }: WorkCardColumn) {
  return (
    <div className="grid min-w-0 gap-4">
      {rows.map(({ key, element }) => (
        <div key={key}>{element}</div>
      ))}
    </div>
  );
}

export default defineFlow(states, {
  view: WorkCardColumnView,
  frame: "conversation",
  states: workCardStates,
});
