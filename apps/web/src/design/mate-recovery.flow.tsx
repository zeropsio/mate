import { RecoveryOutcomeStatus } from "~/components/zerops/RecoveryOutcomes";

import { mateRecoveryFixtures } from "./mate-recovery.fixtures";
import states from "./mate-recovery.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: RecoveryOutcomeStatus,
  frame: "toast",
  states: mateRecoveryFixtures,
});
