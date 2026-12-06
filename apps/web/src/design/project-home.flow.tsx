import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import type { SettingsTab } from "~/components/settingsNext/settingsNext.logic";
import type { ComponentProps } from "react";

import { defineFlow } from "./mount";
import { projectHomeFixtures } from "./project-home.fixtures";
import states from "./project-home.states";

type ProjectHomeProps = ComponentProps<typeof SettingsNext>;

function ProjectHome(props: ProjectHomeProps) {
  return (
    <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[435px_minmax(0,1fr)] max-md:grid-cols-1">
      <div aria-hidden="true" className="bg-sidebar max-md:hidden" />
      <SettingsNext {...props} />
    </div>
  );
}

export default defineFlow<(typeof states.states)[number], ProjectHomeProps, SettingsTab>(states, {
  frame: "page",
  states: projectHomeFixtures,
  view: ProjectHome,
});
