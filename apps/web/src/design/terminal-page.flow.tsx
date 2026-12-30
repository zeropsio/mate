import { TerminalOfItsOwner } from "~/components/zerops/TerminalOfItsOwner";

import { defineFlow } from "./mount";
import states from "./terminal-page.states";

export default defineFlow(states, {
  view: TerminalOfItsOwner,
  frame: "page",
  states: {
    // Dana's Mate, its Terminal page opened by a colleague.
    colleague: { owner: "Dana", serviceId: "svc-wren" },
    "owner-unnamed": { owner: undefined, serviceId: undefined },
  },
});
