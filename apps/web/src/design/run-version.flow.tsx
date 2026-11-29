import { RunVersionDialog, type RunVersionDialogProps } from "~/components/zerops/RunVersionDialog";
import { defineFlow } from "./mount";
import { runVersionFixtures } from "./run-version.fixtures";
import states from "./run-version.states";

export default defineFlow<
  (typeof states.states)[number],
  RunVersionDialogProps,
  RunVersionDialogProps["state"]["kind"]
>(states, {
  view: RunVersionDialog,
  frame: "page",
  states: runVersionFixtures,
});
