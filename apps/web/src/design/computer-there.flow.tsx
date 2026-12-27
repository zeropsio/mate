import { ComputerThere } from "~/components/zerops/ZeropsComputerThere";
import type { SignShown, TerminalShown } from "~/components/zerops/ZeropsComputerThere";

import { computerThereFixtures } from "./computer-there.fixtures";
import states from "./computer-there.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], TerminalShown | SignShown>(states, {
  view: (shown) => <ComputerThere {...shown} />,
  frame: "page",
  states: computerThereFixtures,
});
