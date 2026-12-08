export default {
  title: "Project page",
  area: "Projects",
  states: [
    { id: "overview-wizzard", label: "Wizzard · Overview", shows: "overview" },
    { id: "overview-harbor", label: "Harbor shop · Production down", shows: "overview" },
    { id: "overview-fresh", label: "New project · Overview", shows: "overview" },
    { id: "overview-reader", label: "Wizzard · Read-only Overview", shows: "overview" },
    { id: "overview-setup", label: "Wizzard · Stage setup failed", shows: "overview" },
    { id: "overview-unavailable", label: "Overview · Project unavailable", shows: "overview" },
    { id: "places-wizzard", label: "Wizzard · Places", shows: "places" },
    { id: "mates-wizzard", label: "Wizzard · Mates", shows: "mates" },
    { id: "mate-harbor", shows: "mates", label: "Harbor shop · Finch's settings" },
    { id: "mate-harbor-tools", shows: "mates", label: "Harbor shop · Finch's Tools page" },
    { id: "access-wizzard", label: "Wizzard · Access", shows: "access" },
    { id: "code-wizzard", label: "Wizzard · Code", shows: "code" },
    { id: "general-wizzard", label: "Wizzard · General", shows: "general" },
  ],
} as const;
