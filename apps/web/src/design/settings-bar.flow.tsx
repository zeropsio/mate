import { SettingsBarView, type SettingsBarViewProps } from "~/components/settings/SettingsBar";
import { SETTINGS_ROOMS } from "~/components/settings/settingsRooms";

import { defineFlow } from "./mount";
import states from "./settings-bar.states";

const person = { name: "Nina Hart", picture: null };
const organization: SettingsBarViewProps = {
  room: "organization",
  owner: "Northwind",
  person,
  pages: SETTINGS_ROOMS.organization,
  current: "/settings/team",
  viewOnly: false,
};

export default defineFlow<
  (typeof states.states)[number],
  SettingsBarViewProps,
  SettingsBarViewProps["room"]
>(states, {
  view: SettingsBarView,
  frame: "page",
  states: {
    organization,
    "view-only": {
      ...organization,
      pages: SETTINGS_ROOMS.organization.filter(
        ({ to }) => to !== "/settings/billing" && to !== "/settings/activity",
      ),
      viewOnly: true,
    },
    you: {
      room: "you",
      owner: "You",
      person,
      pages: SETTINGS_ROOMS.you,
      current: "/settings/general",
      viewOnly: false,
    },
    "long-name": { ...organization, owner: "The Long Now Research Cooperative of Greater Bohemia" },
  },
});
