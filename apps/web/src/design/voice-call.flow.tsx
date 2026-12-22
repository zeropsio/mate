import { defineFlow } from "./mount";
import { VoiceCallScene, voiceCallScenes } from "./voice-call.fixtures";
import states from "./voice-call.states";

export default defineFlow(states, {
  view: VoiceCallScene,
  frame: "page",
  states: voiceCallScenes,
});
