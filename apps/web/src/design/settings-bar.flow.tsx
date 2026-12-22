import { SettingsBarView, type SettingsBarViewProps } from "~/components/settings/SettingsBar";
import { SettingsFind } from "~/components/settings/settingsParts";

import { defineFlow } from "./mount";
import { ORGANIZATION_PAGES, YOUR_PAGES } from "./settings-bar.fixtures";
import states from "./settings-bar.states";

const person = { name: "Nina Hart", picture: null };
const organization: SettingsBarViewProps = {
  room: "organization",
  owner: "Northwind",
  person,
  pages: ORGANIZATION_PAGES,
  current: "/settings/team",
  viewOnly: false,
  end: <SettingsFind label="Find a person" onChange={() => {}} value="" />,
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
      pages: ORGANIZATION_PAGES.filter(
        ({ to }) => to !== "/settings/billing" && to !== "/settings/activity",
      ),
      viewOnly: true,
    },
    you: {
      room: "you",
      owner: "You",
      person,
      pages: YOUR_PAGES,
      current: "/settings/general",
      viewOnly: false,
    },
    "long-name": { ...organization, owner: "The Long Now Research Cooperative of Greater Bohemia" },
  },
});
