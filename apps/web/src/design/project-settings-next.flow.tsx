import type { ComponentProps } from "react";

import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import type { SettingsSectionId } from "~/components/settingsNext/settingsNext.logic";

import { defineFlow } from "./mount";
import states from "./project-settings-next.states";

type Props = ComponentProps<typeof SettingsNext>;

const project = {
  groupId: "orchard",
  projectName: "Orchard",
  organizationName: "Studio",
};

export default defineFlow<(typeof states.states)[number], Props, "index" | SettingsSectionId>(
  states,
  {
    view: SettingsNext,
    frame: "page",
    states: {
      index: { ...project, setup: undefined },
      "reading-project": { ...project, projectName: undefined, setup: undefined },
      places: { ...project, setup: "places" },
      values: { ...project, setup: "values" },
      mates: { ...project, setup: "mates" },
      access: { ...project, setup: "access" },
      automation: { ...project, setup: "automation" },
      people: { ...project, setup: "people" },
    },
  },
);
