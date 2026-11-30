import { MateLinkStage } from "~/components/zerops/MateLinkStage";

import { mateOpeningFixtures, type MateOpeningProps } from "./mate-opening.fixtures";
import states from "./mate-opening.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], MateOpeningProps>(states, {
  view: MateLinkStage,
  frame: "page",
  states: mateOpeningFixtures,
});
