import { defineFlow } from "./mount";
import { ReleaseReviewStage, releaseReviewFixtures } from "./release-review.fixtures";
import states from "./release-review.states";

export default defineFlow(states, {
  view: ReleaseReviewStage,
  frame: "page",
  states: releaseReviewFixtures,
});
