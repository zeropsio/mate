import { RightPanelFailure } from "~/components/RightPanelBoundary";

import { defineFlow } from "./mount";
import states from "./right-panel.states";

export default defineFlow(states, {
  view: RightPanelFailure,
  frame: "page",
  states: { failed: { onClose: () => {} } },
});
