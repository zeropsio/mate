import Sidebar from "~/components/Sidebar";

import { defineFlow } from "./mount";
import { overviewFixtures } from "./overview.fixtures";
import states from "./sidebar-waits.states";

export default defineFlow(states, {
  view: Sidebar,
  frame: "menu",
  // The overview's Mate lines, so Needs you says each Mate's changes as its card does.
  states: { "mate-lines": { ...overviewFixtures["mate-lines"], props: {} } },
});
