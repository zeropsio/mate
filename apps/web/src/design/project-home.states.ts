export default {
  title: "Project page",
  area: "Projects",
  states: [
    { id: "overview-wizzard", label: "Wizzard · Overview", shows: "overview" },
    { id: "overview-harbor", label: "Harbor shop · Production down", shows: "overview" },
    { id: "overview-fresh", label: "Recipe box · New project", shows: "overview" },
    { id: "overview-reader", label: "Wizzard · Read-only Overview", shows: "overview" },
    { id: "places-wizzard", label: "Wizzard · Places", shows: "places" },
    { id: "mates-wizzard", label: "Wizzard · Mates", shows: "mates" },
    { id: "access-wizzard", label: "Wizzard · Access", shows: "access" },
    { id: "code-wizzard", label: "Wizzard · Code", shows: "code" },
    { id: "reader-wizzard", label: "Wizzard · Overview for a reader", shows: "overview" },
  ],
} as const;
