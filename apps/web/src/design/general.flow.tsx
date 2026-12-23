import { GeneralSettingsPanel } from "~/components/settings/SettingsPanels";

import { generalAtDefaults, generalChanged } from "./general.fixtures";
import states from "./general.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], Record<string, never>>(states, {
  view: GeneralSettingsPanel,
  frame: "page",
  states: { defaults: generalAtDefaults, changed: generalChanged },
});
