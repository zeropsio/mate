import { EnvironmentId, ProjectId } from "@t3tools/contracts";

import { ProjectSettingsPage } from "~/components/settings/ProjectSettingsPanel";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import states from "./project-settings.states";

const project = {
  environmentId: EnvironmentId.make("lark"),
  id: ProjectId.make("weather"),
  title: "Weather dashboard",
  workspaceRoot: "/var/www/weather",
  defaultModelSelection: null,
  scripts: [
    { id: "dev", name: "Start", command: "pnpm dev", icon: "play" },
    { id: "test", name: "Test", command: "pnpm test", icon: "test" },
  ],
  createdAt: "2026-06-01T08:00:00.000Z",
  updatedAt: "2026-06-01T08:00:00.000Z",
} as const;
/** The project's group, as the settings page names it: its environment and folder. */
const projectKey = "lark:/var/www/weather";

export default defineFlow(states, {
  view: ProjectSettingsPage,
  frame: "page",
  states: {
    reading: {
      kind: "route",
      props: { projectKey: "local:missing" },
      route: { path: "/projects/$projectKey", entry: "/projects/local:missing" },
    },
    actions: {
      kind: "evidence",
      props: { projectKey },
      route: {
        path: "/projects/$projectKey",
        entry: `/projects/${encodeURIComponent(projectKey)}`,
      },
      evidence: { ...organizationEvidence, atomSeeds: { projects: [project] } },
    },
  },
});
