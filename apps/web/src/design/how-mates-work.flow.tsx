import { MatesSettingsView } from "~/components/settings/MatesSettings";

import { howMatesWorkFixtures, type HowMatesWorkProps } from "./how-mates-work.fixtures";
import { defineFlow } from "./mount";
import states from "./how-mates-work.states";

export default defineFlow<(typeof states.states)[number], HowMatesWorkProps>(states, {
  view: MatesSettingsView,
  frame: "page",
  states: howMatesWorkFixtures,
});
