import { ZeropsProjectsPage } from "~/components/zerops/ZeropsProjectsPage";

import { defineFlow } from "./mount";
import { overviewAutomationFixtures } from "./overview-automation.fixtures";
import states from "./overview-automation.states";

export default defineFlow(states, {
  view: ZeropsProjectsPage,
  frame: "page",
  states: overviewAutomationFixtures,
});
