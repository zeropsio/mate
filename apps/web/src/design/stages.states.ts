export default {
  title: "Stages: several Stage projects",
  area: "Project",
  states: [
    { id: "project", label: "Project page with two Stages: QA and Demo" },
    { id: "project-none", label: "Project page with no Stage yet" },
    { id: "add", label: "Add a Stage, the defaults shown" },
    { id: "add-branch", label: "Add a Stage from a branch, only manually" },
    { id: "places", label: "Settings, Places: each Stage and Add a Stage" },
    { id: "settings", label: "One Stage's place page: Demo, How it builds" },
  ],
} as const;
