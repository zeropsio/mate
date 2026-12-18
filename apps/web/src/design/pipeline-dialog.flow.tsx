import { PipelineDialogHost } from "~/components/zerops/pipeline/PipelineDialogHost";

import { pipelineDialogFixtures } from "./pipeline-dialog.fixtures";
import states from "./pipeline-dialog.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: PipelineDialogHost,
  frame: "page",
  states: pipelineDialogFixtures,
});
