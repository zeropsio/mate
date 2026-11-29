import { ProjectWaits } from "~/components/zerops/project/ProjectWaits";

import { twoDraftWaits } from "./change-rows.fixtures";
import { defineFlow } from "./mount";
import states from "./project-waits.states";

export default defineFlow(states, {
  view: ProjectWaits,
  frame: "page",
  states: { "two-drafts": twoDraftWaits },
});
