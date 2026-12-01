import { MatePageConversationStage } from "~/components/zerops/MatePageConversationStage";
import { matePageFixtures } from "./mate-page.fixtures";
import states from "./mate-page.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: MatePageConversationStage,
  frame: "page",
  states: matePageFixtures,
});
