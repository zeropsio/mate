import type { FlowStates } from "./mount";

export default {
  title: "Add a place",
  area: "Projects",
  states: [
    { id: "rows", label: "Production and stage: Put live…, Add a Stage…" },
    { id: "stage-confirm", label: "Add a Stage: its name, what it creates, costs, who opens it" },
    {
      id: "stage-options",
      label: "Add a Stage, More options open and changed: the trigger names what differs",
    },
    { id: "stage-access", label: "Add a Stage, Who can open it opened: the access list in place" },
    {
      id: "stage-name-taken",
      label: "Add a Stage, its name taken: why under the field, the press waits",
    },
    {
      id: "stage-name-empty",
      label: "Add a Stage with no name: why under the field, the press waits",
    },
    {
      id: "stage-branch",
      label: "Add a Stage from a branch with none typed: the fold opens on it",
    },
    { id: "stage-reading", label: "Add a Stage while its setup files are read: the room held" },
    {
      id: "stage-other-creating",
      label: "Add a Stage while another Stage is created: it waits for it",
    },
    { id: "stage-other-change", label: "Add a Stage while another change runs: it waits" },
    {
      id: "stage-setup-missing",
      label: "Add a Stage with no setup files: the warning, the press waits",
    },
    { id: "stage-unreadable", label: "Add a Stage with setup files unreadable: the press waits" },
    { id: "stage-limit", label: "Add a Stage at Zerops' project limit: the press waits" },
    {
      id: "stage-findings",
      label: "Add a Stage HQ refused on findings: the Mate is asked to fix them",
    },
    {
      id: "stage-git-only",
      label: "Add a Stage only as a Git branch: the press goes to the Git form",
    },
    { id: "stage-sending", label: "Add a Stage pressed: on its way to HQ" },
    { id: "stage-refused", label: "Add a Stage refused: HQ's reason in the footer" },
    { id: "stage-creating", label: "The Stage being created: its row opens its steps" },
    { id: "stage-failed", label: "A Stage that stopped: the dialog again, its steps a link" },
    {
      id: "live-confirm",
      label: "First release: Trying it out picked by default, the press ready",
    },
    { id: "live-picked", label: "First release, picked: what goes out, what it creates" },
    {
      id: "live-customers",
      label: "First release, For real customers picked: what it runs, what the app needs",
    },
    { id: "live-checking", label: "First release while its first release is checked" },
    { id: "live-moved", label: "First release after what goes out changed: Check again" },
    { id: "live-other-change", label: "First release while another change runs: it waits" },
    {
      id: "live-setup-missing",
      label: "First release with no setup files for Production: the warning",
    },
    {
      id: "live-unmerged",
      label: "First release with nothing merged, other ways offered: none picked",
    },
    {
      id: "live-unmerged-alone",
      label: "First release with nothing merged and no other way: Close only",
    },
    {
      id: "live-findings",
      label: "First release HQ refused on findings: the Mate is asked to fix them",
    },
    {
      id: "live-way-repository",
      label: "First release, Deploy with your own pipeline: the repository asked",
    },
    {
      id: "live-way-outside",
      label: "First release, already live elsewhere: where it runs asked",
    },
    {
      id: "plan-untouched",
      label: "Put live with its services: the tile's preset, nothing opened",
    },
    {
      id: "plan-runtime",
      label:
        "Put live with its services, For real customers: the app that can run several opened, its number alone",
    },
    {
      id: "plan-database-ha",
      label: "Put live with its services: the database made not highly available, the tile says so",
    },
    {
      id: "plan-dedicated",
      label:
        "Put live with its services: the app on a dedicated processor up to 4 cores, its price moved",
    },
    {
      id: "plan-free-tier",
      label:
        "Put live before the organization's first top-up: Zerops' free-tier bounds, Dedicated not offered",
    },
    {
      id: "plan-many",
      label: "Put live with five services: the app runs several, jobs one with its reason, opened",
    },
    {
      id: "plan-crowded",
      label:
        "Put live with eleven services of many kinds: runtimes that run several, one with its reason and one whose setup says nothing",
    },
    {
      id: "plan-chosen-one",
      label: "Put live with an app that can run several set to one container by the person",
    },
    { id: "plan-one", label: "Put live with an app that runs one container, its reason beside it" },
    {
      id: "plan-no-line",
      label: "Put live with an app whose setup says nothing of its containers: one, and a switch",
    },
    {
      id: "plan-no-line-more",
      label: "The same app switched to more containers: what it must handle is said",
    },
    {
      id: "plan-unread",
      label: "Put live while HQ's review is read: no number and no total yet",
    },
    {
      id: "plan-max",
      label:
        "Put live with the app's widest values: 10 containers, 8 dedicated cores, 47.875 GB of memory",
    },
    { id: "live-sending", label: "First release pressed: on its way to HQ" },
    { id: "live-creating", label: "Production being created: its row opens its steps" },
    { id: "live-failed", label: "Production that stopped: the dialog again, its steps a link" },
  ],
} as const satisfies FlowStates;
