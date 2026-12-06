import { EnvironmentId } from "@t3tools/contracts";

import { ZeropsReadOnlyConversationFooter } from "~/components/zerops/ZeropsReadOnlyConversationFooter";

import { defineFlow } from "./mount";
import states from "./read-along.states";

export default defineFlow(states, {
  view: ZeropsReadOnlyConversationFooter,
  frame: "conversation",
  states: {
    // Dana's Mate Wren, read by a colleague: the footer says whose Mate it is.
    colleague: {
      environmentId: EnvironmentId.make("environment-wren"),
      pendingApprovals: [],
      pendingUserInputs: [],
      readOnly: {
        notice: "Wren is Dana's Mate — you can read along.",
        waitingLabel: "Waiting for Dana",
      },
    },
  },
});
