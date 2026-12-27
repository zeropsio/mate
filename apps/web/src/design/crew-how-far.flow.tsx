import { CrewHowFarScene, crewHowFarScenes } from "./crew-how-far.fixtures";
import states from "./crew-how-far.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: CrewHowFarScene,
  frame: "page",
  states: crewHowFarScenes,
});
