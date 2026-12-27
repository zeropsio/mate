import { type ComputersTried, ComputersTry } from "~/components/zerops/ZeropsComputersTry";

import { computerLevelsFixtures } from "./computer-levels.fixtures";
import states from "./computer-levels.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], ComputersTried>(states, {
  view: (page) => (
    <ComputersTry key={JSON.stringify([page.view, page.opened, page.lineFrom])} {...page} />
  ),
  frame: "panel",
  panel: { page: "computer", mate: "Juno" },
  states: computerLevelsFixtures,
});
