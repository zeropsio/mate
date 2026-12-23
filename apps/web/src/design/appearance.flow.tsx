import { AppearanceSettingsPanel } from "~/components/settings/SettingsPanels";

import {
  appearanceAtDefaults,
  appearanceChanged,
  appearanceLongNames,
} from "./appearance.fixtures";
import states from "./appearance.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], Record<string, never>>(states, {
  view: AppearanceSettingsPanel,
  frame: "page",
  states: {
    defaults: appearanceAtDefaults,
    changed: appearanceChanged,
    "long-names": appearanceLongNames,
  },
});
