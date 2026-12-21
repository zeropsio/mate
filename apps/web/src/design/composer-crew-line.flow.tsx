import { ComposerCrewLineScene, composerCrewLineScenes } from "./composer-crew-line.fixtures";
import states from "./composer-crew-line.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ComposerCrewLineScene,
  frame: "page",
  states: composerCrewLineScenes,
});
