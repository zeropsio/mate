import Sidebar from "~/components/Sidebar";

import { defineFlow } from "./mount";
import { sidebarCreateFixtures, type SidebarCreateProps } from "./sidebar-create.fixtures";
import states from "./sidebar-create.states";

export default defineFlow<(typeof states.states)[number], SidebarCreateProps>(states, {
  view: Sidebar,
  frame: "menu",
  states: sidebarCreateFixtures,
});
