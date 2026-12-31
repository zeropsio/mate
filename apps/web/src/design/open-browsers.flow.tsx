import type { ComponentProps } from "react";
import { defineFlow } from "./mount";
import { many, opened, OpenBrowsersFoot, ownUnproved, two } from "./open-browsers.fixtures";
import states from "./open-browsers.states";

export default defineFlow<(typeof states.states)[number], ComponentProps<typeof OpenBrowsersFoot>>(
  states,
  { view: OpenBrowsersFoot, frame: "page", states: { two, opened, many, unproved: ownUnproved } },
);
