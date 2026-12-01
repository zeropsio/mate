import Sidebar from "~/components/Sidebar";

import { defineFlow } from "./mount";
import { sidebarStageFixtures } from "./sidebar-stage.fixtures";
import states from "./sidebar-stage.states";

export default defineFlow(states, {
  view: Sidebar,
  frame: "menu",
  states: sidebarStageFixtures,
});
