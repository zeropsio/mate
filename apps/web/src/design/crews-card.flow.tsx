import { CrewsCardScene, crewsCardScenes } from "./crews-card.fixtures";
import states from "./crews-card.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: CrewsCardScene,
  frame: "page",
  states: crewsCardScenes,
});
