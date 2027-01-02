import Sidebar from "~/components/Sidebar";

import { menuAutomationFixtures } from "./menu-automation.fixtures";
import { defineFlow } from "./mount";
import states from "./menu-automation.states";

export default defineFlow(states, {
  view: Sidebar,
  frame: "menu",
  states: menuAutomationFixtures,
});
