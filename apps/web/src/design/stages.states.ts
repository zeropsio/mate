export default {
  title: "Stages: several Stage projects",
  area: "Project",
  states: [
    { id: "project", label: "Project page with two Stages: QA and Demo" },
    {
      id: "creating",
      label: "A third Stage, Beta, being created: its row says so and how far, 2 of 4",
    },
    { id: "creating-page", label: "Beta's own page while it is being created" },
    {
      id: "project-none",
      label: "Project page with no Stage yet: its row, Add a Stage…",
    },
    { id: "first-setting-up", label: "The first Stage being made: its row, which opens its steps" },
    {
      id: "first-held-rename",
      label: "No Stage yet while the project is renamed: when one can be added",
    },
    { id: "first-held-delete", label: "No Stage yet while the project is deleted" },
    { id: "first-failed", label: "Stage's first deploy failed: why, whole" },
    { id: "hidden", label: "No access to either: Dana said not now, the ask for Stage waits" },
    { id: "hiddenFailed", label: "No access to either, and HQ could not list the asks" },
    { id: "add", label: "Add a Stage, Options open: its name, source and rule" },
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
    { id: "settings", label: "One Stage's place page: Demo, How it builds, Remove" },
    { id: "update-held", label: "Demo behind release: half merged change #41 holds its Update" },
    { id: "update-refused", label: "Demo's Update: press it, it needs what change #41 adds" },
    {
      id: "update-waits",
      label: "Demo's Update: press it, HQ could not submit it yet and says why",
    },
    {
      id: "update-left",
      label: "Demo's Update: press it, HQ planned it and says what it left out",
    },
    { id: "deploy-queued", label: "Demo's page: api's deploy waits, with HQ's reason" },
    { id: "not-added", label: "Demo's page: the rest was added, mailer left out and why" },
    {
      id: "not-added-changed",
      label: "Demo's page after the setup files changed; press Add mailer",
    },
    { id: "not-added-reader", label: "Demo's page for a person who may not add a service" },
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
