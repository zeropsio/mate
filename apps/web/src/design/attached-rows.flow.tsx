import { SnapshotCrewChat } from "./crewHarnessChats";
import { attachedRowsFixtures } from "./attached-rows.fixtures";
import states from "./attached-rows.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: SnapshotCrewChat,
  frame: "page",
  states: attachedRowsFixtures,
});
