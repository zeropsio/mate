import type {
  CrewSetupProcess,
  ReleaseProcess,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";

import { ProcessBlock, type ProcessBlockProps } from "~/components/zerops/process/ProcessBlock";

import { defineFlow } from "./mount";
import { processBlockStates } from "./process-block.fixtures";
import states from "./process-block.states";

/** Every moment `processSteps` derives a block for: each is some state's `shows`. */
type ProcessMoment =
  | `work:${WorkProcess["at"]}`
  | `release:${ReleaseProcess["at"]}`
  | `crew-setup:${CrewSetupProcess["next"]}`;

export default defineFlow<(typeof states.states)[number], ProcessBlockProps, ProcessMoment>(
  states,
  { view: ProcessBlock, frame: "conversation", states: processBlockStates },
);
