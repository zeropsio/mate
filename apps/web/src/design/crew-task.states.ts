/**
 * A task a crew takes, on its one lifecycle card: from the crew proposed for it, through the
 * press, the set-up, the lead's plan, the pieces and the Draft, to Live, with every way it stops;
 * then the card's sizes, its side panel, and the Crew tab beside it.
 */
export default {
  title: "Crew takes a task",
  area: "Conversation",
  states: [
    {
      id: "propose-new",
      group: "Proposed",
      label: "A new crew proposed: what each runs on, one press, Edit crew",
    },
    { id: "propose-job", group: "Proposed", label: "A face pressed: that crewmate's job" },
    {
      id: "propose-lead-only",
      group: "Proposed",
      label: "Nobody builds: Edit crew is the one press",
    },
    {
      id: "propose-held",
      group: "Proposed",
      label: "Builders to place first: why, and Edit crew the one press",
    },
    {
      id: "propose-across-repos",
      group: "Proposed",
      label: "Its Draft holds code in several repositories: why, and no press",
    },
    {
      id: "propose-sign-in",
      group: "Proposed",
      label: "An agent signed out: who starts on what, and Sign in",
    },
    {
      id: "propose-standing",
      group: "Proposed",
      label:
        "A standing crew offered: what each runs on, Start with it, Edit crew, the Mate alone behind ···",
    },
    {
      id: "propose-busy",
      group: "Proposed",
      label: "The standing crew at work: the task waits its turn",
    },
    {
      id: "propose-behind",
      group: "Proposed",
      label: "A new crew while another of the Mate's works: it starts once that one is done",
    },
    { id: "propose-run", group: "Proposed", label: "A crew run in an open Draft: where it builds" },
    { id: "propose-board", group: "Proposed", label: "A Board task given to a crew" },
    {
      id: "propose-edited",
      group: "Proposed",
      label: "The crew held by the Crew tab (Edit): no press here",
    },
    { id: "no-crew", group: "Proposed", label: "The Mate has no crew yet: no press" },
    { id: "pick", group: "Proposed", label: "Several crews, none named: pick one on the card" },
    {
      id: "made",
      group: "Proposed",
      label: "Its crew made, its start never taken: Start with it, never Create again",
    },
    { id: "pressed", group: "Started", label: "The press, taken: it runs where the presses stood" },
    {
      id: "up-next",
      group: "Started",
      label: "Its start up next: it waits its turn behind the crew at work, nothing spins",
    },
    { id: "setup", group: "Started", label: "Setting up: the builders' copies coming" },
    {
      id: "setup-failed",
      group: "Started",
      label: "A copy failed: its cause on the code it held, Try again; the Mate's fix behind ···",
    },
    { id: "refused", group: "Started", label: "Could not start: the reason, Start again" },
    {
      id: "with-mate",
      group: "Started",
      label:
        "A builder's copy holds work no Draft has: the start waits on the Mate, nothing to press",
    },
    {
      id: "refused-update",
      group: "Started",
      label: "A Mate not yet updated refused the start: it needs its update",
    },
    {
      id: "off-main",
      group: "Proposed",
      label: "A standing crew whose dev service is off main: Ask the Mate to move it",
    },
    {
      id: "missed-turn",
      group: "Started",
      label:
        "Its start up next could not begin when its turn came: why, and Ask the Mate to move it",
    },
    {
      id: "unshipped",
      group: "Started",
      label:
        "Refused on the merged code, the crew's last work in no Draft: Ask the Mate to ship it",
    },
    { id: "planning", group: "At work", label: "The lead plans: a ring on the lead" },
    { id: "planning-near", group: "At work", label: "The lead plans near a limit" },
    { id: "planning-asks", group: "At work", label: "The lead asks before it has a plan" },
    { id: "plan", group: "At work", label: "The plan waits on you: Accept over its open pieces" },
    {
      id: "plan-accepted",
      group: "At work",
      label:
        "Accept pressed, at a live Mate's pace: Accepting… through the answer until the record shows the plan taken, then the work at once",
    },
    {
      id: "building",
      group: "At work",
      label: "Building: a ring on each builder, pieces done of planned",
    },
    {
      id: "wrapping-up",
      group: "At work",
      label: "Finished: its work goes into its Draft, Stop alone behind ···",
    },
    { id: "building-open", group: "At work", label: "Building, the pieces opened from the meter" },
    {
      id: "building-long",
      group: "At work",
      label: "A plan of 54: what is under way first, what is finished and planned later folded",
    },
    {
      id: "review",
      group: "At work",
      label:
        "A piece waits for your review: your part under the crew's line, no crewmate is marked",
    },
    {
      id: "review-open",
      group: "At work",
      label: "A piece waits, the pieces opened: its row says whose move it is",
    },
    {
      id: "review-yours",
      group: "At work",
      label: "A piece waits and nobody else reviews: your own seat wears the mark",
    },
    { id: "question", group: "At work", label: "A crewmate asks: answered on the card" },
    {
      id: "question-answered",
      group: "At work",
      label:
        "A choice pressed, at a live Mate's pace: Answering… on it through the answer until the record shows the question answered",
    },
    {
      id: "short",
      group: "At work",
      label: "The crew stopped short: the lead's last words, tell it; Finish and Stop behind ···",
    },
    {
      id: "finish-left",
      group: "At work",
      label: "Every piece in, its finish refused as the code moved on: Stop and keep its work",
    },
    { id: "near", group: "At work", label: "A limit at 80%: it comes up, alone" },
    {
      id: "held",
      group: "At work",
      label: "One plan at the crew's stop: the others work, its row moves them or keeps going",
    },
    {
      id: "held-all",
      group: "At work",
      label: "Every plan at the crew's stop: at its limit, one row per plan",
    },
    {
      id: "past-usage",
      group: "At work",
      label: "A run paused at its usage stop before stops were each plan's: why, Resume",
    },
    {
      id: "ended-time",
      group: "At work",
      label: "A past run paused at the hours it was given: why, Resume",
    },
    {
      id: "cant-start",
      group: "At work",
      label: "A piece couldn't start, its copy not set up: Try again",
    },
    {
      id: "two-stopped",
      group: "At work",
      label: "Two pieces of one builder stopped: each says why beside its press",
    },
    {
      id: "two-stopped-closed",
      group: "At work",
      label: "Two pieces stopped and no conversation to open: their rows still say why",
    },
    {
      id: "cant-start-closed",
      group: "At work",
      label: "A piece couldn't start and its row opens nothing: the reason is said once",
    },
    {
      id: "waits-closed",
      group: "At work",
      label: "Pieces that wait for another and no row opens anything: each says which",
    },
    {
      id: "question-closed",
      group: "At work",
      label: "A crewmate asks and no row opens anything: a waiting piece says what it waits for",
    },
    { id: "opening", group: "Draft to Live", label: "Every piece in: the Mate opens its Draft" },
    { id: "draft", group: "Draft to Live", label: "The Draft opened: its number, Accept" },
    { id: "checking", group: "Draft to Live", label: "Accepted: its check runs in the card" },
    { id: "checked", group: "Draft to Live", label: "In review: Merge" },
    { id: "merging", group: "Draft to Live", label: "Merging" },
    { id: "merged", group: "Draft to Live", label: "Merged: the release it goes out in" },
    { id: "live", group: "Draft to Live", label: "Live" },
    {
      id: "draft-row",
      group: "Draft to Live",
      label:
        "Its Draft opened: the proposal is the work's row, the Draft's card under a later answer",
    },
    {
      id: "draft-derived",
      group: "Draft to Live",
      label:
        "Built on the merged code: the Draft the Mate opened in the turn its report woke numbers the row, and its card draws the crew",
    },
    { id: "stopped", group: "Ended", label: "Stopped: one row where it happened" },
    { id: "stopped-open", group: "Ended", label: "Stopped, its row opened" },
    {
      id: "stopped-review",
      group: "Ended",
      label: "Stopped with a piece built: Review it, Drop it",
    },
    {
      id: "stopped-draft",
      group: "Ended",
      label: "Stopped with its work in a Draft: the numbered row, which opens while work is left",
    },
    { id: "nothing", group: "Ended", label: "Finished with nothing to add" },
    { id: "removed-mid", group: "Ended", label: "Its crew removed mid-task" },
    {
      id: "removed-after",
      group: "Ended",
      label: "Its crew removed after it stopped: the row stays as it was",
    },
    { id: "not-now", group: "Ended", label: "Put off: Not now" },
    {
      id: "taken-again",
      group: "Ended",
      label: "Its task given back and taken again: how this take ended, and no press",
    },
    {
      id: "taken-again-unstarted",
      group: "Ended",
      label: "Nobody started it before its task was taken again",
    },
    {
      id: "settled",
      group: "Ended",
      label: "Settled by its report: its crew took another task since",
    },
    {
      id: "chapter",
      group: "Board chapter",
      label: "In a Board task's chapter: titled by the task, its ways in ···, no second card",
    },
    {
      id: "chapter-done",
      group: "Board chapter",
      label: "Ended in the chapter with nothing to add: Mark done its press",
    },
    { id: "folded", group: "Sizes", label: "An older chapter's row, the crew building" },
    {
      id: "folded-review",
      group: "Sizes",
      label: "The row with a piece waiting: Review it on the row",
    },
    { id: "folded-draft", group: "Sizes", label: "The row once its Draft is ready: Accept" },
    {
      id: "panel-proposed",
      group: "Side panel",
      label: "The proposal expanded: the crew, what each runs on, the Brief",
    },
    {
      id: "panel-plan",
      group: "Side panel",
      label: "The plan waiting, expanded: Accept over its pieces",
    },
    {
      id: "panel-review",
      group: "Side panel",
      label: "A piece waiting, expanded: your seat marked, your move over its pieces",
    },
    {
      id: "panel-building",
      group: "Side panel",
      label: "Building, expanded: every piece, what it used",
    },
    {
      id: "panel-draft",
      group: "Side panel",
      label: "The Draft, expanded: the change's steps under the crew",
    },
    {
      id: "tab-proposed",
      group: "Crew tab",
      label: "Proposed: the tab holds the Mate's other crew only",
    },
    {
      id: "tab-edited",
      group: "Crew tab",
      label: "Edit crew pressed: the proposed crew in the tab",
    },
    { id: "tab-setup", group: "Crew tab", label: "Setting up, in the tab and on the card" },
    {
      id: "tab-setup-failed",
      group: "Crew tab",
      label: "A copy failed, in the tab and on the card",
    },
    {
      id: "tab-planning",
      group: "Crew tab",
      label: "Planning: the task on the crew's card is a press",
    },
    {
      id: "tab-plan",
      group: "Crew tab",
      label: "The plan waits: the crew's line says so in its count's place, and shows the card",
    },
    { id: "tab-building", group: "Crew tab", label: "Building: the task and its count" },
    { id: "tab-shown", group: "Crew tab", label: "The task pressed: its card brought into view" },
    { id: "tab-review", group: "Crew tab", label: "A piece waits, in the tab and on the card" },
    { id: "tab-stopped", group: "Crew tab", label: "Stopped: the crew is free again" },
  ],
} as const;
