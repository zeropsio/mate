import { SettingsBarView, type SettingsBarViewProps } from "~/components/settings/SettingsBar";
import { SettingsFind } from "~/components/settings/settingsParts";

import { defineFlow } from "./mount";
import { ORGANIZATION_PAGES, YOUR_PAGES } from "./settings-bar.fixtures";
import states from "./settings-bar.states";

const person = { name: "Nina Hart", picture: null };
const organization: SettingsBarViewProps = {
  room: "organization",
  homes: { organization: "/settings/team", you: "/settings/general" },
  organization: "Northwind",
  organizationPicture: null,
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
        ({ to }) =>
          to !== "/settings/billing" && to !== "/settings/activity" && to !== "/settings/voice",
      ),
      viewOnly: true,
    },
    you: {
      ...organization,
      room: "you",
      pages: YOUR_PAGES,
      current: "/settings/general",
      end: undefined,
    },
    "long-name": {
      ...organization,
      organization: "The Long Now Research Cooperative of Greater Bohemia",
    },
    alone: {
      ...organization,
      homes: { organization: undefined, you: "/settings/general" },
      room: "you",
      pages: YOUR_PAGES,
      current: "/settings/general",
      end: undefined,
    },
  },
});
