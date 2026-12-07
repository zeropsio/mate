import { ProcessBlock } from "~/components/zerops/process/ProcessBlock";

import { defineFlow } from "./mount";
import { crewPieceStates } from "./process-block.fixtures";
import states from "./crew-pieces.states";

export default defineFlow(states, {
  view: ProcessBlock,
  frame: "conversation",
  states: crewPieceStates,
});
