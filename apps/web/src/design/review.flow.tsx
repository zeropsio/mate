import { defineFlow } from "./mount";
import { KitChangeSheetStage, reviewFixtures } from "./review.fixtures";
import states from "./review.states";

export default defineFlow(states, {
  view: KitChangeSheetStage,
  frame: "page",
  states: reviewFixtures,
});
