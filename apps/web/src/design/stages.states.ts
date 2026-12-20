export default {
  title: "Stages: several Stage projects",
  area: "Project",
  states: [
    { id: "project", label: "Project page with two Stages: QA and Demo" },
    {
      id: "creating",
      label: "A third Stage, Beta, being created: its row says so and how far, 2 of 4",
    },
    { id: "creating-places", label: "Settings, Places while Beta is being created" },
    { id: "creating-page", label: "Beta's own page while it is being created" },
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
    { id: "settings", label: "One Stage's place page: Demo, How it builds, Remove" },
    { id: "remove", label: "The Remove row: what goes with Demo, Remove Demo…" },
    {
      id: "remove-open",
      label: "Remove Demo… pressed: the delete dialog, what goes and stays, the name typed",
    },
    {
      id: "remove-keeps",
      label: "Remove… on a Stage HQ adopted: its project stays in Zerops, its name asked",
    },
    { id: "removing", label: "Demo being removed: the row says so" },
    { id: "remove-refused", label: "Remove refused in the dialog: the Stage holds its own Mate" },
    {
      id: "remove-own-mate",
      label: "Remove dialog on a Stage holding its own Mate: it says Rhea goes with it",
    },
  ],
} as const;
