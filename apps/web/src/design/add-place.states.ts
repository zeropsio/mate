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
    { id: "stage-too-large", label: "Add a Stage with setup files too large: the press waits" },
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
    {
      id: "stage-moved",
      label: "Add a Stage refused: its setup files changed, the new ones drawn",
    },
    { id: "stage-creating", label: "The Stage being created: its row opens its steps" },
    { id: "stage-failed", label: "A Stage that stopped: the dialog again, its steps a link" },
    {
      id: "live-confirm",
      label: "First release: Standard picked by default, the press ready",
    },
    { id: "live-picked", label: "First release, picked: what goes out, what it creates" },
    {
      id: "live-customers",
      label: "First release, High availability picked: what it runs, what the app needs",
    },
    { id: "live-checking", label: "First release while its first release is checked" },
    { id: "live-moved", label: "First release after what goes out changed: Check again" },
    { id: "live-other-change", label: "First release while another change runs: it waits" },
    {
      id: "live-setup-missing",
      label: "Merged, and nothing says what it runs on: its setup stands ahead",
    },
    { id: "rows-unmerged", label: "Production with nothing merged: Merge a change first" },
    { id: "live-unmerged", label: "Nothing merged, a change ready: Review change" },
    { id: "live-unmerged-several", label: "Nothing merged, several changes ready" },
    { id: "live-unmerged-making", label: "Nothing merged, a change being built: its Mate opens" },
    { id: "live-unmerged-waits", label: "Nothing merged, a colleague merges it: Close" },
    { id: "live-unmerged-nothing", label: "No change yet: tell the Mate what to build" },
    { id: "live-unmerged-no-mate", label: "No change and no Mate of the reader's: Add a Mate" },
    {
      id: "live-unmerged-sign-in",
      label: "No change, and the reader's Mate waits for its sign-in: that first",
    },
    { id: "live-limit", label: "At Zerops' project limit: said before the press, which waits" },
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
        "Put live with its services, High availability: the app that can run several opened, its number alone",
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
    {
      id: "plan-alone",
      label: "An app on one server with no database: one way to run it, so nothing is asked",
    },
    { id: "plan-alone-grows", label: "The same with nothing said of its servers: more by hand" },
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
      label:
        "Put live before it is known whether there is anything to ask: the answer's room, no word of it",
    },
    {
      id: "plan-unanswered",
      label: "Put live where HQ's review did not answer: both ways, the dearer one with no price",
    },
    {
      id: "plan-max",
      label:
        "Put live with the app's widest values: 10 containers, 8 dedicated cores, 47.875 GB of memory",
    },
    {
      id: "public-several",
      label: "Put live with several parts: which one gets a public address, named on its row",
    },
    {
      id: "public-open",
      label:
        "The same row opened: a switch per part, the api its setup leaves unsaid beside the web closed",
    },
    {
      id: "public-all",
      label: "The same with the api opened by the person: both named",
    },
    {
      id: "public-unknown",
      label: "Put live with a part HQ cannot judge: said as maybe, its switch the person's",
    },
    {
      id: "public-none",
      label: "Put live with every part closed: nobody outside opens it",
    },
    { id: "live-sending", label: "First release pressed: on its way to HQ" },
    { id: "live-creating", label: "Production being created: its row opens its steps" },
    { id: "live-going", label: "The same window once pressed: Production is set up" },
    { id: "live-releasing", label: "The same window: its first release deploys" },
    { id: "live-waiting", label: "The same window: it waits for the reader to continue" },
    { id: "live-waiting-other", label: "A colleague's Put live that waits for them" },
    { id: "live-failed", label: "It stopped: why on the step that did, Put live again" },
    { id: "live-opening", label: "HQ says it is live and Zerops still opens its address" },
    { id: "live-live", label: "It is live: its address, a domain, what went out" },
  ],
} as const satisfies FlowStates;
