import { ProjectSettingsPage } from "~/components/settings/ProjectSettingsPanel";

import { defineFlow } from "./mount";
import states from "./project-settings.states";

export default defineFlow(states, {
  view: ProjectSettingsPage,
  frame: "page",
  states: {
    reading: {
      kind: "route",
      props: { projectKey: "local:missing" },
      route: { path: "/projects/$projectKey", entry: "/projects/local:missing" },
    },
  },
});
