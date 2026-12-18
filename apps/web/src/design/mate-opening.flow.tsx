import { LazyLinkStage } from "~/components/zerops/MateLinkStageLazy";

import { mateOpeningFixtures, type MateOpeningProps } from "./mate-opening.fixtures";
import states from "./mate-opening.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], MateOpeningProps>(states, {
  view: LazyLinkStage,
  frame: "page",
  states: mateOpeningFixtures,
});
