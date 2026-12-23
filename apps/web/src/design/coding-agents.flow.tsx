import type { ComponentProps } from "react";

import { CodingAgentsListView } from "~/components/settings/CodingAgentsList";

import {
  EMPTY,
  FINDING,
  LONG_MATE_NAMES,
  NONE_WAITING,
  ONE_MATE,
  SOME_WAITING,
  WITH_DEVICE,
} from "./coding-agents.fixtures";
import { defineFlow } from "./mount";
import states from "./coding-agents.states";

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof CodingAgentsListView>
>(states, {
  view: CodingAgentsListView,
  frame: "page",
  states: {
    "some-waiting": { state: SOME_WAITING },
    "none-waiting": { state: NONE_WAITING },
    one: { state: ONE_MATE },
    "long-names": { state: LONG_MATE_NAMES },
    "with-device": { state: WITH_DEVICE },
    finding: { state: FINDING },
    empty: { state: EMPTY },
  },
});
