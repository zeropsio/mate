import type { ComponentProps } from "react";

import {
  BLOCKED_ON_IPHONE,
  NOT_TURNED_ON,
  NotificationSettingsView,
} from "~/components/settings/NotificationSettings";

import { defineFlow } from "./mount";
import {
  ALL_QUIET,
  BLOCKED_HERE,
  CANNOT_RING,
  FAILED,
  HERE,
  LONG_NAMES,
  NONE,
  ONE,
  OTHER_CHATS,
  OTHERS,
  READING,
  SEVERAL,
  SIXTY,
  TWENTY_THREE,
} from "./notification-settings.fixtures";
import states from "./notification-settings.states";

type Props = ComponentProps<typeof NotificationSettingsView>;

const off: Props = {
  handheld: null,
  here: HERE,
  otherChats: OTHER_CHATS,
  organizations: TWENTY_THREE,
  others: [],
};

export default defineFlow<(typeof states.states)[number], Props>(states, {
  view: NotificationSettingsView,
  frame: "page",
  states: {
    off,
    "turning-on": { ...off, here: { ...HERE, turning: "on" } },
    "not-turned-on": { ...off, here: { ...HERE, failure: NOT_TURNED_ON } },
    on: { ...off, here: { ...HERE, on: true, lone: false }, others: OTHERS },
    blocked: { ...off, here: { ...HERE, blocked: BLOCKED_HERE } },
    unsupported: { ...off, here: { ...HERE, blocked: CANNOT_RING } },
    "iphone-blocked": { ...off, handheld: "iPhone", here: { ...HERE, blocked: BLOCKED_ON_IPHONE } },
    install: { ...off, handheld: "iPhone", here: { ...HERE, install: true } },
    window: { ...off, here: { ...HERE, byWindow: true, on: true, lone: false } },
    "app-silent": { ...off, handheld: "iPhone", here: null },
    one: { ...off, organizations: ONE },
    "all-quiet": { ...off, organizations: ALL_QUIET },
    sixty: { ...off, organizations: SIXTY },
    "long-names": { ...off, organizations: LONG_NAMES },
    several: { ...off, organizations: SEVERAL },
    reading: { ...off, organizations: READING },
    failed: { ...off, organizations: FAILED },
    none: { ...off, organizations: NONE },
  },
});
