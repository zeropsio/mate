import { BirthDeletionOutcomes } from "~/components/zerops/BirthDeletionOutcomes";

import { birthDeletionFixtures } from "./birth-deletion.fixtures";
import states from "./birth-deletion.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: BirthDeletionOutcomes,
  frame: "toast",
  states: birthDeletionFixtures,
});
