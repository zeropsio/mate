import { MacInstallPage } from "~/components/mac/MacInstallPage";

import states from "./mac.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: MacInstallPage,
  frame: "page",
  states: { install: {} },
});
