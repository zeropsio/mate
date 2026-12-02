import { CrewRunDialogView } from "~/components/zerops/crew/CrewRunDialog";

import { crewRunDialogFixtures } from "./crew-run-dialog.fixtures";
import states from "./crew-run-dialog.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: CrewRunDialogView,
  frame: "page",
  states: crewRunDialogFixtures,
});
