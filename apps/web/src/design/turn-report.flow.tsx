import { TurnReport } from "~/components/chat/TurnReport";

import { twoDraftReport } from "./change-rows.fixtures";
import { defineFlow } from "./mount";
import states from "./turn-report.states";

export default defineFlow(states, {
  view: TurnReport,
  frame: "conversation",
  states: { "two-drafts": twoDraftReport },
});
