import { ReviewScreensSceneView, reviewScreensScenes } from "./review-screens.fixtures";
import states from "./review-screens.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ReviewScreensSceneView,
  frame: "page",
  states: reviewScreensScenes,
});
