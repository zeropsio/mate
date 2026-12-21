import { defineFlow } from "./mount";
import { SidePanelScene, sidePanelFixtures } from "./side-panel.fixtures";
import states from "./side-panel.states";

export default defineFlow(states, {
  view: SidePanelScene,
  frame: "page",
  states: sidePanelFixtures,
});
