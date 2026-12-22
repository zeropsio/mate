import { ComposerDictationScene, composerDictationScenes } from "./composer-dictation.fixtures";
import states from "./composer-dictation.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: ComposerDictationScene,
  frame: "page",
  states: composerDictationScenes,
});
