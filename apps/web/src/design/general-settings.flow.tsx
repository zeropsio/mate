import { GlobalSettingsFrame } from "~/components/settings/GlobalSettingsFrame";
import { GeneralSettingsPanel } from "~/components/settings/SettingsPanels";

import { defineFlow } from "./mount";
import states from "./general-settings.states";

const general: Parameters<typeof GlobalSettingsFrame>[0] = {
  pathname: "/settings/general",
  narrow: false,
  children: <GeneralSettingsPanel />,
};

export default defineFlow(states, {
  view: GlobalSettingsFrame,
  frame: "page",
  states: {
    default: general,
    narrow: { ...general, narrow: true },
  },
});
