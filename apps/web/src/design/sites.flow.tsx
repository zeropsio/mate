import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";

import { defineFlow } from "./mount";
import { sitesFixtures } from "./sites.fixtures";
import states from "./sites.states";

export default defineFlow(states, {
  view: ZeropsReviewProvider,
  frame: "popover",
  states: sitesFixtures,
});
