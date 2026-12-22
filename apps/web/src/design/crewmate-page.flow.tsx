import { CrewmatePage } from "~/components/zerops/crew/CrewmatePage";

import { crewmatePageFixtures } from "./crewmate-page.fixtures";
import states from "./crewmate-page.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: CrewmatePage,
  frame: "panel",
  panel: { visit: "crew", mate: "Opal" },
  states: crewmatePageFixtures,
});
