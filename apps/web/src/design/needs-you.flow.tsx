import { SidebarChromeHeader } from "~/components/sidebar/SidebarChrome";

import { defineFlow } from "./mount";
import { needsYouFixtures } from "./needs-you.fixtures";
import states from "./needs-you.states";

/** The menu's head, its red count open on Needs you, as the count's press opens it. */
export default defineFlow(states, {
  view: SidebarChromeHeader,
  frame: "menu",
  states: needsYouFixtures,
});
