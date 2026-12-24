import { LazyLinkStage } from "~/components/zerops/MateLinkStageLazy";

import { designColdFixtures, type DesignColdProps } from "./designs-away.fixtures";
import states from "./designs-away.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], DesignColdProps>(states, {
  view: LazyLinkStage,
  frame: "page",
  states: designColdFixtures,
});
