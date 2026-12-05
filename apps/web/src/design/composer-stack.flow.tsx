import { ComposerStandInDock } from "~/components/chat/ComposerStandIn";

import {
  proposalsOpen,
  proposalsPut,
  proposalsPutting,
  stackEverything,
  stackInView,
  stackTwoProposals,
} from "./composer-stack.fixtures";
import states from "./composer-stack.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ComposerStandInDock,
  frame: "page",
  states: {
    "stack-two-proposals": stackTwoProposals,
    "stack-in-view": stackInView,
    "stack-everything": stackEverything,
    "proposals-open": proposalsOpen,
    "proposals-putting": proposalsPutting,
    "proposals-put": proposalsPut,
  },
});
