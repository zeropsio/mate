import type { FlowStates } from "./mount";

export default {
  title: "Project Settings",
  area: "Settings",
  states: [{ id: "reading", label: "Reading your projects" }],
} as const satisfies FlowStates;
