export default {
  title: "People project access",
  area: "Settings",
  states: [
    { id: "named-projects", label: "Projects with readable names", shows: "projects" },
    { id: "unnamed-projects", label: "Projects with withheld names", shows: "projects" },
    { id: "all-projects", label: "All projects by role", shows: "everything" },
  ],
} as const;
