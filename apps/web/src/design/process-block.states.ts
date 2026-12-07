/** A Mate on its own: building, a Draft, stopped short. */
const mate = [
  { id: "p2-build", label: "A Mate builds, its conversation naming it", shows: "work:building" },
  { id: "p3-draft", label: "A Draft ready to accept", shows: "work:draft" },
  { id: "opening", label: "Opening a Draft", shows: "work:opening" },
  { id: "p8-left", label: "Stopped before a Draft", shows: "work:left" },
] as const;

/** A crew's set-up. */
const crewSetup = [
  { id: "p12-setup-plan", label: "A crew sets up before its plan", shows: "crew-setup:plan" },
  { id: "p19-setup", label: "A crew sets up before a task", shows: "crew-setup:task" },
  { id: "p20-setup-failed", label: "A builder's set-up failed", shows: "crew-setup:task" },
  { id: "setup-stood", label: "A crew whose copies already stood", shows: "crew-setup:plan" },
] as const;

/** A crew's plan and its pieces. */
const crewBuild = [
  { id: "planning", label: "The lead writes its plan", shows: "work:planning" },
  { id: "planning-asks", label: "The lead asks before its plan", shows: "work:planning" },
  { id: "p23-plan", label: "The crew's plan to accept", shows: "work:plan" },
  { id: "p24-build", label: "The crew builds", shows: "work:building" },
  { id: "p36-asks", label: "A piece asks a question", shows: "work:building" },
  { id: "p39-failed-check", label: "A piece's check failed", shows: "work:building" },
  { id: "p40-piece-accept", label: "A finished piece to accept", shows: "work:building" },
  { id: "piece-stopped", label: "A builder stopped mid-way", shows: "work:building" },
  { id: "one-piece", label: "A run of one piece builds", shows: "work:building" },
  { id: "one-piece-accept", label: "A run of one piece to accept", shows: "work:building" },
  { id: "p44-need", label: "The work needs a vault value", shows: "work:building" },
  { id: "p45-two-asks", label: "A half-answered piece and two more", shows: "work:building" },
] as const;

/** A crew's run once every piece is in: its finish comes next. */
const crewFinish = [
  { id: "crew-all-in", label: "Every piece in: the lead finishes", shows: "work:opening" },
  {
    id: "crew-all-in-no-lead",
    label: "Every piece in, no lead: the person finishes",
    shows: "work:opening",
  },
] as const;

/** Accepted to live: its check, the merge, main. */
const review = [
  { id: "p58-accepted", label: "Accepted, its check starts", shows: "work:checking" },
  { id: "p59-checking", label: "Its check runs", shows: "work:checking" },
  { id: "p60-checked", label: "Checked, ready to merge", shows: "work:checked" },
  { id: "p61-merging", label: "GitHub's checks before main", shows: "work:merging" },
  { id: "p62-merged", label: "In main, going out in a release", shows: "work:merged" },
  { id: "p68-live", label: "Live in its release", shows: "work:live" },
] as const;

/** A release. */
const release = [
  { id: "p65-release", label: "A release to press", shows: "release:ready" },
  { id: "p66-releasing", label: "A release deploying", shows: "release:running" },
  { id: "release-failed", label: "A release failed", shows: "release:failed" },
  { id: "release-live", label: "A release live", shows: "release:live" },
] as const;

export default {
  title: "Process block",
  area: "Work",
  states: [...mate, ...crewSetup, ...crewBuild, ...crewFinish, ...review, ...release],
} as const;
