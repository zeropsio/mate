import { AutomationPageView } from "~/components/settings/AutomationSettings";

import { automationFixtures, type AutomationProps } from "./automation.fixtures";
import { defineFlow } from "./mount";
import states from "./automation.states";

export default defineFlow<(typeof states.states)[number], AutomationProps>(states, {
  view: AutomationPageView,
  frame: "page",
  states: automationFixtures,
});
