import { CrewsInPlaceScene, crewsInPlaceScenes } from "./crews-in-place.fixtures";
import states from "./crews-in-place.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: CrewsInPlaceScene,
  frame: "page",
  states: crewsInPlaceScenes,
});
