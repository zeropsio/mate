import { SitesPanel } from "~/components/zerops/SidebarProjectSites";

import { defineFlow } from "./mount";
import { sitesFixtures } from "./sites.fixtures";
import states from "./sites.states";

export default defineFlow(states, {
  view: SitesPanel,
  frame: "popover",
  states: sitesFixtures,
});
