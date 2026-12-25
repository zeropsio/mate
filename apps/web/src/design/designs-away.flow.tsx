import { ConversationOpeningProvider } from "~/components/chat/ConversationOpeningStage";
import { LazyLinkStage } from "~/components/zerops/MateLinkStageLazy";

import { designColdFixtures, type DesignColdProps } from "./designs-away.fixtures";
import states from "./designs-away.states";
import { defineFlow } from "./mount";

/** The stage under the page's opening, whose wait it carries (`useLongWait`). */
const StageOnPage = (props: DesignColdProps) => (
  <ConversationOpeningProvider>
    <LazyLinkStage {...props} />
  </ConversationOpeningProvider>
);

export default defineFlow<(typeof states.states)[number], DesignColdProps>(states, {
  view: StageOnPage,
  frame: "page",
  states: designColdFixtures,
});
