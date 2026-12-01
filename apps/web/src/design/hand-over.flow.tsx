import { ZeropsAssignMateDialog } from "~/components/zerops/ZeropsAssignMateDialog";
import states from "./hand-over.states";
import { handOverFixtures } from "./hand-over.fixtures";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ZeropsAssignMateDialog,
  frame: "page",
  states: handOverFixtures,
});
