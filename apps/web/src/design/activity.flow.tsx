import { ActivityPageView } from "~/components/settings/ActivitySettings";

import { sharedNameActivity } from "./activity.fixtures";
import states from "./activity.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ActivityPageView,
  frame: "page",
  states: { "shared-name": sharedNameActivity },
});
