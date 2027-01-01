/** The release's and the roll back's sheets in every state they reach, reading to done. */
export default {
  title: "Release review",
  area: "Review",
  states: [
    { id: "p65-ready", label: "P65 · Plant shop's v0.4.2, ready: the offer" },
    {
      id: "release-outside-commit",
      label:
        "Release · no change, one commit that came in without a change: its sha, author and subject",
    },
    {
      id: "untold-part",
      label:
        "Production's api runs a version no release made: what goes out says this release puts the merged code on it",
    },
    {
      id: "release-halves",
      label: "Release · a change merged on GitHub in web alone: HQ's words under the steps",
    },
    { id: "p66-releasing", label: "P66 · Releasing v0.4.2: web deployed, api deploying" },
    { id: "p98-failed", label: "P98 · v0.4.2 failed at api: Release again, or ask Lark" },
    { id: "release-reading", label: "Release · reading what goes out and what production needs" },
    { id: "release", label: "A release" },
    { id: "release-one", label: "Release · one change, one service" },
    { id: "release-create", label: "Release · ready, with a service to create first" },
    { id: "release-creates-two", label: "Release · ready, with a database and an app to create" },
    {
      id: "release-containers",
      label: "Release · one service moves to one container with its reason, another to several",
    },
    {
      id: "release-by-hand",
      label: "Release · one service runs a version put there by hand, which the release replaces",
    },
    { id: "release-stops", label: "Release · the recipe no longer runs one service: it stops" },
    {
      id: "release-tag-workflows",
      label: "Release · its tag push to GitHub may start two workflows: named",
    },
    {
      id: "release-git-tag-workflows",
      label: "Release to a Git branch · HQ's preflight says its tag may start two workflows: named",
    },
    {
      id: "release-git-tag-quiet",
      label: "Release to a Git branch · its tag starts no workflow: nothing said",
    },
    {
      id: "release-tag-quiet",
      label: "Release · its tag push to GitHub starts no workflow: nothing said",
    },
    {
      id: "release-create-reading",
      label: "Release · the plan is still read, the changes are listed",
    },
    {
      id: "release-reading-working",
      label: "Release · the plan read for 4 s: what HQ's review reads",
    },
    {
      id: "release-head-moved",
      label:
        "Release · main moved under the review: Mate checks what goes out again, the new head's changes",
    },
    {
      id: "release-moved-again",
      label: "Release · main moved again while it was checked: plain words, with Review again",
    },
    {
      id: "release-press-moved",
      label: "Release · the press refused, what goes out moved since the review: with Review again",
    },
    {
      id: "release-group-unread",
      label: "Release · what goes out could not be checked: plain words, with Review again",
    },
    {
      id: "release-reading-unanswered",
      label: "Release · no plan after 45 s: the wait is over, with Try again",
    },
    {
      id: "release-plan-unreadable",
      label: "Release · the plan could not be read, with Review again",
    },
    {
      id: "release-blocked-gate",
      label: "Release · HQ holds it, in HQ's words, its name for production said as Production",
    },
    {
      id: "release-findings",
      label:
        "Release · HQ found what stops it: each finding a tinted callout, its identifiers folded",
    },
    {
      id: "release-code-unpinned",
      label: "Release · HQ's review blocks it on a part's code: in plain words, Ask Lark to fix it",
    },
    {
      id: "release-blocked-permission",
      label: "Release · not this person's to press: who can, and where who releases is chosen",
    },
    {
      id: "release-limited-zerops",
      label:
        "Release · held where the project limits who merges and releases: who releases, by name",
    },
    {
      id: "release-nobody",
      label:
        "Release · the project's limit names nobody who may release now, and where to change it",
    },
    { id: "release-nothing", label: "Release · nothing merged to release" },
    {
      id: "release-value-lacking",
      label:
        "Release · the code reads a value production's vault lacks: a row of the reader's step",
    },
    { id: "release-value-saving", label: "Release · the lacking value being saved" },
    {
      id: "release-value-failed",
      label: "Release · Zerops did not take the value, with Try again",
    },
    {
      id: "release-value-saved",
      label: "Release · the value added: the release goes on as before",
    },
    {
      id: "release-values-two",
      label: "Release · two values production lacks, one added: the press waits on the other",
    },
    { id: "release-value-left-empty", label: "Release · the lacking value left empty" },
    {
      id: "release-values-unread",
      label: "Release · production's vault could not be read: said, and nobody is asked to type",
    },
    { id: "release-value-reading", label: "Release · what production's vault lacks is still read" },
    {
      id: "release-unreviewed",
      label: "A release carrying a commit nobody reviewed, opening in the Git browser",
    },
    { id: "release-many", label: "Release · more than six changes" },
    { id: "release-first", label: "The first release" },
    { id: "release-no-stage", label: "Next release · no Stage: nowhere to look at it, Add stage" },
    {
      id: "release-stage-failed",
      label: "Next release · Stage didn't deploy it: its words and Ask Juno to fix it",
    },
    {
      id: "release-many-mates",
      label: "Next release · 15 changes from 10 Mates, long titles, 12 parts on Stage",
    },
    {
      id: "release-zerops-address",
      label: "Next release · production has no own domain: it opens at its Zerops address",
    },
    { id: "release-version", label: "The person's version, with the code's declaration" },
    { id: "release-version-invalid", label: "A version that already exists" },
    { id: "release-pressed", label: "Release · pressed, HQ has not answered" },
    { id: "release-create-running", label: "Release · HQ creating the service" },
    { id: "release-running-steps", label: "Release · created, the app building" },
    {
      id: "release-create-failed",
      label: "Release · stopped, Zerops could not create the service",
    },
    { id: "release-create-refused", label: "Release · stopped, HQ refused the creation" },
    { id: "release-key-reading", label: "Release · reading, a step per service the release lists" },
    {
      id: "release-key-early-jobs",
      label: "Release · the deploys' rows came before the creation's: it is still creating",
    },
    {
      id: "release-reopened-key",
      label:
        "See why · opened on the release that stopped on production's key, nothing pressed here",
    },
    {
      id: "release-reopened",
      label: "See why · opened on a release whose deploy failed, the next one a press away",
    },
    {
      id: "release-key-deploy",
      label: "Release · stopped at a deploy, the key HQ keeps no longer answers",
    },
    { id: "releasing", label: "Releasing · two services" },
    {
      id: "releasing-values-added",
      label: "Releasing · building, the two values it added said under its first step",
    },
    {
      id: "releasing-left-out",
      label: "Releasing · the note HQ left on its deploys stays under the steps",
    },
    { id: "release-late", label: "Releasing · taking longer than usual" },
    { id: "released", label: "Released" },
    { id: "released-tag-pushed", label: "Released · its tag pushed to GitHub: nothing said" },
    {
      id: "released-tag-refused",
      label: "Released · GitHub refused its tag, in GitHub's words, with Push tag again",
    },
    {
      id: "released-tag-push-refused",
      label: "Released · Push tag again refused, HQ's words under the tag",
    },
    {
      id: "released-tag-gone",
      label: "Released · one tag deleted on GitHub since, another moved, each with Push tag again",
    },
    {
      id: "released-tag-reader",
      label: "Released · a reader who may not release sees the refused tag, no Push tag again",
    },
    { id: "release-failed", label: "Release failed · no job says why" },
    { id: "release-failed-words", label: "Release failed · the platform's words" },
    {
      id: "release-build-paused",
      label: "Release · Zerops paused new builds: Run again, no Mate, and Copy details for support",
    },
    {
      id: "release-build-failed-code",
      label: "Release · the build failed in the code: Ask the Mate, Run again quiet, Open log",
    },
    {
      id: "release-run-again-failed",
      label: "Release · its Run again failed: the Run again's own reason and handles",
    },
    {
      id: "release-build-paused-running",
      label: "Release · the paused build's Run again, asked: Running again…",
    },
    { id: "release-deploy-refused", label: "Release · HQ's deploy refused at its one try" },
    { id: "release-stalled-reason", label: "Release stalled · HQ's reason" },
    { id: "release-stalled-unknown", label: "Release stalled · HQ couldn't tell" },
    { id: "release-superseded", label: "Release · a newer one was tagged after it" },
    { id: "rollback", label: "Roll back" },
    { id: "rollback-containers", label: "Roll back, containers turned" },
    { id: "rollback-containers-unread", label: "Roll back, containers not read" },
    { id: "rollback-by-hand", label: "Roll back, one service left on its version put by hand" },
    { id: "rollback-stops", label: "Roll back to a version without one service: it stops" },
    { id: "rollback-comparing", label: "Roll back, HQ comparing" },
    { id: "rollback-uncompared", label: "Roll back, HQ could not compare" },
    {
      id: "rollback-no-access",
      label:
        "Roll back · not this person's to press: HQ's words, no steps, where who releases is chosen",
    },
    {
      id: "rollback-limited",
      label: "Roll back · the merge limit's: HQ's words name who may roll back, no steps",
    },
    {
      id: "rollback-nobody",
      label: "Roll back · nobody the merge limit names may now: no steps, nobody can",
    },
    { id: "rolled-back", label: "Rolled back · what left, and the version it was saved as" },
    { id: "rollback-deploy-answer", label: "Roll back · queued deploy" },
  ],
} as const;
