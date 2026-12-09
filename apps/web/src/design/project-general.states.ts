import type { FlowStates } from "./mount";

export default {
  title: "Project General",
  area: "Settings",
  states: [
    { id: "mateweb-general", label: "Rename… and Delete project… as an Owner" },
    { id: "kanboard-general", label: "Kanboard: Rename… and Delete project…" },
    { id: "p2empty-general", label: "p2-empty: nothing set up, Rename… and Delete project…" },
    { id: "xyz-reader-general", label: "A Reader, offered neither" },
    { id: "reading", label: "The project's name is unread" },
  ],
} as const satisfies FlowStates;
