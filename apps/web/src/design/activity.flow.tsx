import { ActivityPagesView } from "~/components/settings/ActivitySettings";

import { diagnosticActivity, productNameActivity, sharedNameActivity } from "./activity.fixtures";
import states from "./activity.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ActivityPagesView,
  frame: "page",
  states: {
    "shared-name": sharedNameActivity,
    "product-names": productNameActivity.props,
    "diagnostic-sessions": diagnosticActivity,
  },
});
