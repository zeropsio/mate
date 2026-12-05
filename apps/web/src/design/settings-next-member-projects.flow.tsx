import type { ComponentProps } from "react";

import type { TeamReach } from "~/components/settings/teamSettings.logic";
import { MemberProjects } from "~/components/settingsNext/people/PeopleSection";

import { defineFlow } from "./mount";
import states from "./settings-next-member-projects.states";

type Props = ComponentProps<typeof MemberProjects>;

const projects = [
  { key: "orchard", name: "Orchard", groupId: "orchard" },
  { key: "library", name: "Library", groupId: null },
];

export default defineFlow<(typeof states.states)[number], Props, TeamReach["kind"]>(states, {
  view: MemberProjects,
  frame: "page",
  states: {
    "named-projects": { reach: { kind: "projects", projects, unnamed: 0 } },
    "unnamed-projects": { reach: { kind: "projects", projects, unnamed: 2 } },
    "all-projects": { reach: { kind: "everything" } },
  },
});
