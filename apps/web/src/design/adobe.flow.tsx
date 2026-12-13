import { AdobeSceneView, adobeScenes } from "./adobe.fixtures";
import states from "./adobe.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: AdobeSceneView,
  frame: "page",
  states: adobeScenes,
});
