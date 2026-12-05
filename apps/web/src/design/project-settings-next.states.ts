export default {
  title: "Project Settings",
  area: "Settings",
  states: [
    { id: "index", label: "Settings index", shows: "index" },
    { id: "reading-project", label: "Project name arriving", shows: "index" },
    { id: "places", label: "Places", shows: "places" },
    { id: "values", label: "Values", shows: "values" },
    { id: "mates", label: "Mates", shows: "mates" },
    { id: "access", label: "Access", shows: "access" },
    { id: "automation", label: "Automation", shows: "automation" },
    { id: "general", label: "General", shows: "general" },
    { id: "people", label: "People", shows: "people" },
  ],
} as const;
