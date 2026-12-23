import { TurnSceneView, turnScenes } from "./turn.fixtures";
import { defineFlow } from "./mount";
import states from "./turn.states";

export default defineFlow(states, {
  view: TurnSceneView,
  frame: "page",
  states: turnScenes,
});
