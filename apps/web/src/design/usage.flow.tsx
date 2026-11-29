import { UsagePage } from "~/components/usage/UsagePage";

import { defineFlow } from "./mount";
import { usageFixtures } from "./usage.fixtures";
import states from "./usage.states";

export default defineFlow(states, {
  view: UsagePage,
  frame: "page",
  states: usageFixtures,
});
