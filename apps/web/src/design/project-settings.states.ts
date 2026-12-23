import type { FlowStates } from "./mount";

export default {
  title: "Project Settings",
  area: "Settings",
  states: [
    { id: "reading", label: "Reading your projects" },
    { id: "actions", label: "A project with its actions" },
  ],
} as const satisfies FlowStates;
