import type { ComponentProps } from "react";

import { Page } from "~/components/ui/page";
import { MateSettings } from "~/components/zerops/project/MateSettings";
import { mateSettingsFixtures } from "./mate-settings.fixtures";
import states from "./mate-settings.states";
import { defineFlow } from "./mount";

export default defineFlow(states, {
  view: (props: ComponentProps<typeof MateSettings>) => (
    <Page width="column">
      <MateSettings {...props} />
    </Page>
  ),
  frame: "page",
  states: mateSettingsFixtures,
});
