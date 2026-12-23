import { PointedSceneView, pointedScenes } from "./pointed.fixtures";
import states from "./pointed.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: PointedSceneView,
  frame: "page",
  states: pointedScenes,
});
