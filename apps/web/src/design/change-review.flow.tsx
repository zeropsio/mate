import { defineFlow } from "./mount";
import { ChangeReviewStage, changeReviewFixtures } from "./change-review.fixtures";
import states from "./change-review.states";

export default defineFlow(states, {
  view: ChangeReviewStage,
  frame: "page",
  states: changeReviewFixtures,
});
