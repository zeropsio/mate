import { CrewLineScene, crewLineScenes } from "./crew-line.fixtures";
import states from "./crew-line.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: CrewLineScene,
  frame: "page",
  states: crewLineScenes,
});
