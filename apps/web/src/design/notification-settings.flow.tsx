import type { ComponentProps } from "react";

import {
  BLOCKED_ON_IPHONE,
  NOT_TURNED_ON,
  ThisDeviceView,
} from "~/components/settings/NotificationSettings";

import { defineFlow } from "./mount";
import states from "./notification-settings.states";

const off = {
  install: false,
  blocked: null,
  byWindow: false,
  disabled: false,
  failure: null,
  lone: true,
  on: false,
  onSet: () => {},
  turning: null,
} satisfies ComponentProps<typeof ThisDeviceView>;

export default defineFlow<(typeof states.states)[number], ComponentProps<typeof ThisDeviceView>>(
  states,
  {
    view: ThisDeviceView,
    frame: "page",
    states: {
      off,
      "turning-on": { ...off, turning: "on" },
      "not-turned-on": { ...off, failure: NOT_TURNED_ON },
      on: { ...off, on: true },
      blocked: { ...off, blocked: BLOCKED_ON_IPHONE },
      install: { ...off, install: true },
    },
  },
);
