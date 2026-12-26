import { ConfirmDialogHost } from "~/components/ConfirmDialogHost";
import { ComputersPage, type ComputersPageProps } from "~/components/zerops/ZeropsComputerPanel";

import { defineFlow } from "./mount";
import { yourComputerFixtures } from "./your-computer.fixtures";
import states from "./your-computer.states";

export default defineFlow<(typeof states.states)[number], ComputersPageProps>(states, {
  view: (props) => (
    <>
      <ComputersPage {...props} />
      <ConfirmDialogHost />
    </>
  ),
  frame: "panel",
  panel: { page: "computer", mate: "Juno" },
  states: yourComputerFixtures,
});
