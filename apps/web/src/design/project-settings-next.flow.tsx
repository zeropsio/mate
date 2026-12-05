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

function settingsFixture(props: Props) {
  return {
    kind: "evidence",
    evidence: { viewer: { user: null, activeOrganization: null } },
    props,
  } as const;
}

export default defineFlow<(typeof states.states)[number], Props, "index" | SettingsSectionId>(
  states,
  {
    view: SettingsNext,
    frame: "page",
    states: {
      index: settingsFixture({ ...project, setup: undefined }),
      "reading-project": settingsFixture({ ...project, projectName: undefined, setup: undefined }),
      places: settingsFixture({ ...project, setup: "places" }),
      values: settingsFixture({ ...project, setup: "values" }),
      mates: settingsFixture({ ...project, setup: "mates" }),
      access: settingsFixture({ ...project, setup: "access" }),
      automation: settingsFixture({ ...project, setup: "automation" }),
      general: settingsFixture({ ...project, setup: "general" }),
      people: settingsFixture({ ...project, setup: "people" }),
    },
  },
);
