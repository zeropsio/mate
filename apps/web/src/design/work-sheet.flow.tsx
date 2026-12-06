import { defineFlow } from "./mount";
import { WorkSheetState } from "./reviewHarnessStates";
import states from "./work-sheet.states";
import { workSheetFixtures, type WorkSheetStateProps } from "./work-sheet.fixtures";

export default defineFlow<(typeof states.states)[number], WorkSheetStateProps>(states, {
  view: WorkSheetState,
  frame: "page",
  states: workSheetFixtures,
});
