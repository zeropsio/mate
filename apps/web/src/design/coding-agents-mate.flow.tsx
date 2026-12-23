import type { ComponentProps } from "react";

import { ProviderSettingsPanel } from "~/components/settings/ProviderSettingsPanel";

import { DIALED } from "./coding-agents.fixtures";
import states from "./coding-agents-mate.states";
import { defineFlow } from "./mount";

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof ProviderSettingsPanel>
>(states, {
  view: ProviderSettingsPanel,
  frame: "page",
  states: { connecting: { environmentId: DIALED } },
});
