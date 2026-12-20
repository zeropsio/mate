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
      id: "add-own-mate",
      label: "Give it its own Mate, checked: the Stage is born with a Mate someone builds in",
    },
    { id: "add-access", label: "Who can open it, opened: the app's people at their level" },
    {
      id: "add-git",
      label: "Only a Git branch can be a Stage here: the sheet leads to the Git form",
    },
    {
      id: "add-limit",
      label: "An unverified organization at its project limit: the limit line, Add a Stage waits",
    },
    { id: "places", label: "Settings, Places: each Stage and Add a Stage" },
    { id: "settings", label: "One Stage's place page: Demo, How it builds, Remove this Stage" },
    { id: "remove", label: "Remove… pressed: what goes with Demo and what stays" },
    { id: "remove-keeps", label: "Remove… on a Stage HQ adopted: its project stays in Zerops" },
    { id: "removing", label: "Demo being removed" },
    { id: "remove-refused", label: "Remove refused: a deploy to the Stage is under way" },
  ],
} as const;
