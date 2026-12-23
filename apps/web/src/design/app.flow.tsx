import { AppSceneView, appScenes } from "./app.fixtures";
import states from "./app.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: AppSceneView,
  frame: "page",
  states: appScenes,
});
