import { ConversationOnItsWay } from "~/components/ChatViewBoundary";

import states from "./conversation-code.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ConversationOnItsWay,
  frame: "page",
  states: { waiting: {} },
});
