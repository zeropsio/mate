import { DesignsSceneView, designsScenes } from "./designs.fixtures";
import states from "./designs.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: DesignsSceneView,
  frame: "page",
  states: designsScenes,
});
