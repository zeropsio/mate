import { ComposerStandInDock } from "~/components/chat/ComposerStandIn";

import {
  contextArchiveDock,
  proposalsOpen,
  proposalsPut,
  proposalsPutting,
  stackArrives,
  stackEverything,
  stackInView,
  stackTwoProposals,
} from "./composer-top.fixtures";
import states from "./composer-top.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ComposerStandInDock,
  frame: "page",
  states: {
    "context-archive": contextArchiveDock,
    "stack-two-proposals": stackTwoProposals,
    "stack-in-view": stackInView,
    "stack-everything": stackEverything,
    "stack-arrives": stackArrives,
    "proposals-open": proposalsOpen,
    "proposals-putting": proposalsPutting,
    "proposals-put": proposalsPut,
  },
});
