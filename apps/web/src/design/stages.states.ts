export default {
  title: "Stages: several Stage projects",
  area: "Project",
  states: [
    { id: "project", label: "Project page with two Stages: QA and Demo" },
    {
      id: "project-none",
      label: "Project page with no Stage yet: what a Stage is, Add a Stage, Options…",
    },
    { id: "first-sending", label: "The first Stage pressed: on its way to HQ" },
    { id: "first-setting-up", label: "The first Stage being made: its setting-up row" },
    { id: "first-refused", label: "The first Stage refused: HQ's reason under the press" },
    { id: "add", label: "Options… on the first Stage: its name, source and rule" },
    { id: "add-next", label: "A further Stage: its name filled, its details open" },
    { id: "add-branch", label: "Add a Stage from a branch, only manually" },
    {
      id: "yourself",
      label: "Set up the Stage yourself: the sheet's name, source and rule carried",
    },
    { id: "places", label: "Settings, Places: each Stage and Add a Stage" },
    { id: "settings", label: "One Stage's place page: Demo, How it builds" },
  ],
} as const;
