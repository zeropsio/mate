/** A Mate's change under its answer: the change card from Ready to Live, and minimised. */
export default {
  title: "Change card",
  area: "Conversation",
  states: [
    { id: "ready", label: "Ready: Accept, and Merge for who may merge" },
    { id: "ready-no-merge", label: "Ready for who may not merge: Accept only" },
    { id: "press-checking", label: "A press lost its answer: Mate asks HQ what happened" },
    { id: "press-unanswered", label: "A press with no answer: Try again asks once more" },
    { id: "sentences", label: "Every sentence of a card with the longest names: none is cut" },
    { id: "ready-long-name", label: "Ready, a long Mate name: Ask to change on its own line" },
    {
      id: "crew-draft",
      label: "A crew's run in its Draft: Feature crew is working on it, no Accept",
    },
    { id: "changed-after-accept", label: "Changed after your Accept: Accept again" },
    { id: "includes", label: "Includes another Draft: Includes #1 beside Accept, which opens it" },
    { id: "changing", label: "Its Mate is changing it: no press" },
    { id: "working-draft", label: "Working, its Draft's copy opens: Open, no Accept" },
    {
      id: "mate-update",
      label: "Ready, HQ withholds Accept until its Mate is updated: Update Lark first",
    },
    { id: "at-work", label: "Ready, its Mate at work on it: no Accept until it stops" },
    { id: "at-work-other", label: "Ready, its Mate at work on another Draft: Accept stays" },
    {
      id: "at-work-paused",
      label: "Ready, its rework paused for a usage limit: Lark resumes at 19:00, face asleep",
    },
    {
      id: "at-work-copy",
      label: "Ready, its copy's conversation at work on nothing named: Lark is working",
    },
    { id: "at-work-ended", label: "Its Mate's run ended: Ready again" },
    {
      id: "ready-watcher",
      label: "Ready, read by a colleague who does not accept: Waits for Nova",
    },
    { id: "at-work-watcher", label: "The same colleague, its Mate at work on it" },
    {
      id: "making-request",
      label: "No Draft yet, asked in the chat: the request as the person's words, Accept waits",
    },
    { id: "making-request-long", label: "No Draft yet, a long request: two lines of it" },
    {
      id: "making-request-picture",
      label: "No Draft yet, asked with only a picture: the picture in the quoted seat",
    },
    {
      id: "making-request-pictures",
      label: "No Draft yet, asked with words and two pictures: the words, then the pictures",
    },
    {
      id: "making-request-many-pictures",
      label: "No Draft yet, asked with words and five pictures: three, then +2",
    },
    { id: "making-task", label: "No Draft yet, a Board task taken: the Board's mark, its title" },
    { id: "making-picked", label: "No Draft yet, its side panel open: on the picked ground" },
    {
      id: "draft-opens",
      label: "The moment its Draft opens: its number and title arrive where they stand",
    },
    {
      id: "accept-pressed",
      label: "Accept pressed: it turns in its seat, the path drawn on to In review",
    },
    { id: "checking", label: "Accepted: its check runs in the card, part by part" },
    { id: "checking-one", label: "Accepted, one part: its bar paced by the usual time" },
    {
      id: "checking-merges",
      label: "Accept and merge: its build runs, then it merges; its Ask held",
    },
    { id: "rechecking", label: "Checked again: other work reached main, timed from the recheck" },
    { id: "checking-first", label: "Accepted, a first check: no usual time, no bar" },
    {
      id: "checking-waits-main",
      label: "Accepted, its build queued behind its Mate's app: it waits for it to build",
    },
    {
      id: "checking-mate-offline",
      label: "Accepted, its Mate offline: checked once Lark is back, no clock",
    },
    {
      id: "checking-mate-stopped",
      label: "Accept and merge, its Mate stopped: start Lark, and it checks and merges it",
    },
    {
      id: "minimised-mate-offline",
      label: "Minimised, accepted to merge, its Mate offline: its short words",
    },
    {
      id: "preview-no-answer",
      label: "A preview didn't answer: Lark tries again at a time, its mark still, no clock",
    },
    { id: "checked", label: "Checked: Merge, and Ask to change beside it" },
    { id: "checked-changing", label: "Checked, its Mate at work on it again: Merge stays" },
    { id: "minimised-checked-changing", label: "Minimised, checked, its Mate at work on it again" },
    { id: "try-draft", label: "Ready, its Draft: the entry part unchanged, the api it changed" },
    { id: "asked", label: "Ask pressed: the composer under the card aimed at #2" },
    { id: "try-draft-reading", label: "Ready, its tiles still read: their row keeps its room" },
    {
      id: "try-draft-twelve",
      label: "Ready, twelve parts: its front door, two more it changed, five beside it behind +5",
    },
    { id: "try-draft-long-title", label: "The same Draft, a title of two lines" },
    {
      id: "try-changing",
      label: "Its Mate changing it: its status says so, no press",
    },
    {
      id: "clash-draft",
      label: "A Draft that clashes with the merged code: Lark is fixing it by itself, no press",
    },
    {
      id: "clash-draft-plain",
      label:
        "A Draft that clashes with the merged code, its Mate not told: the author's Accept beside it",
    },
    { id: "try-draft-asleep", label: "Ready, its Draft's copy asleep: opening wakes it" },
    {
      id: "try-draft-stopped",
      label: "Ready, its Draft's worker-only copy stopped: Stopped with Start",
    },
    {
      id: "try-checking",
      label: "Accepted, its first build: its Draft's copy still opens, a clock and no meter",
    },
    { id: "try-building", label: "Accepted, a later build: a meter and a clock, one part built" },
    {
      id: "try-rebuilding",
      label: "Other changes merged: its preview builds again on today's merged code",
    },
    { id: "try-preview", label: "Checked: its preview, one unchanged part asleep beside it" },
    {
      id: "clash-review",
      label:
        "Checked, its preview clashes with the merged code: Lark is fixing it by itself, no press",
    },
    {
      id: "clash-merges",
      label: "Accepted to merge, then a clash: Lark fixes it and it merges by itself",
    },
    {
      id: "checks-merges",
      label: "Accepted to merge, then GitHub's checks failed: Lark fixes them and it merges",
    },
    {
      id: "checks-merge-now",
      label: "Checks GitHub doesn't require failed: Lark fixes them, Merge now in ···",
    },
    { id: "again-merges", label: "That fix handed over: checking again, then merges" },
    {
      id: "clash-repos",
      label:
        "Checked, a change of several repositories that clashes with the merged code in two of them",
    },
    {
      id: "moved-repo",
      label: "Behind the merged code in one of its repositories, which it names",
    },
    {
      id: "clash-plain",
      label:
        "Checked, it clashes with the merged code and its Mate takes no notice: Merge dimmed, Ask to change",
    },
    { id: "merging", label: "Merge pressed: it turns in its seat, the path drawn on to Merged" },
    { id: "try-preview-building", label: "Checked: one part of its preview building again" },
    { id: "try-preview-many", label: "Checked: three changed parts of ten, seven unchanged" },
    { id: "try-waking", label: "Ready, its Draft's copy waking: a breathing dot" },
    {
      id: "try-failed",
      label: "Its preview's build failed: the part that didn't build, its Mate told",
    },
    {
      id: "try-failed-many",
      label: "Its preview's build failed: the fifth of six parts stands in the row",
    },
    { id: "try-fixing", label: "Its preview's build failed: its Mate fixing it" },
    {
      id: "try-fixing-why",
      label: "Its preview's build failed for a reason longer than a line: its Mate fixing it",
    },
    {
      id: "try-told-why",
      label: "Its preview's build failed for a reason longer than a line: its Mate told",
    },
    {
      id: "behind-main",
      label: "Other changes merged: Check again, and Check again and merge under its ▾",
    },
    { id: "behind-main-author", label: "Out of date for its author: Check again alone" },
    { id: "try-ten", label: "Checked: ten changed parts in two rows, one building, one asleep" },
    {
      id: "checked-colleague",
      label: "Checked, Merge is a colleague's: their face leads the line",
    },
    { id: "built-on", label: "Checked, built on an unmerged Draft: Waits for #1 beside Merge" },
    {
      id: "checked-any-merger",
      label: "Checked for who may neither merge nor ask: Waits for a merger",
    },
    { id: "merge-ask", label: "Checked for who may not merge: Ask for a merge, from a list" },
    { id: "merge-ask-one", label: "Checked, one person may merge it: the press names them" },
    { id: "merge-asked", label: "Dana asked Jana: Waits for her, Take back, or ask someone else" },
    { id: "merge-asked-by-other", label: "A colleague asked Jana, nobody else may merge it" },
    { id: "merge-ask-row", label: "Folded: Ask for a merge on the row, which opens the list" },
    { id: "merge-asked-row", label: "Folded, Jana asked: Waits for Jana" },
    { id: "checked-nothing", label: "Checked, main already has it: nothing to merge, Drop" },
    {
      id: "github-disconnected",
      label: "Checked, GitHub disconnected: Merge needs GitHub, Reconnect",
    },
    {
      id: "github-disconnected-member",
      label:
        "Checked, GitHub disconnected, not yours: Waits for an Owner or Admin to reconnect GitHub",
    },
    {
      id: "github-refused",
      label: "Checked, GitHub refused its push: GitHub's words, Check again",
    },
    { id: "failed", label: "Its check failed: Ask to fix" },
    { id: "failed-why", label: "Its check failed for a reason longer than a line: Ask to fix" },
    { id: "failed-told", label: "Its check failed, its Mate told: no press" },
    {
      id: "merged",
      label:
        "Merged, HQ counts nothing beside it: Goes live in v0.2.1, the version its slide makes",
    },
    { id: "merged-unread", label: "Merged, the release's version unread: Not live yet" },
    { id: "merged-first-release", label: "Merged, no Production yet: Put live… sets one up" },
    {
      id: "merged-main-building",
      label: "Merged, main not running it yet: its own copy opens, main's own ring turns",
    },
    {
      id: "merged-main-address",
      label: "Merged, main runs it: main's tiles, at the addresses that stay",
    },
    { id: "merged-main-failed", label: "Merged, main didn't build it: its own copy still opens" },
    {
      id: "merged-outside",
      label: "Merged, Production deployed outside Mate: it goes live from there",
    },
    { id: "merged-next", label: "Merged: Goes live in v0.2.1 with 2 others" },
    {
      id: "merged-releasing",
      label: "Merged, its release on its way: Releasing v0.2.1, its steps' meter",
    },
    {
      id: "merged-not-yours",
      label: "Merged, HQ lets Jana release, not Dana: no Release, who can",
    },
    {
      id: "try-main-beside",
      label: "Ready, the app alone changed: one part beside it, as its own tile",
    },
    {
      id: "try-main-many",
      label: "Ready, the app alone changed: three parts beside it behind +3",
    },
    {
      id: "clash-repair",
      label: "Accepted, its Mate repairing its clash: where it stood, no press",
    },
    { id: "stops-progress-one", label: "Its tiles at In progress: one service" },
    { id: "stops-progress-three", label: "Its tiles at In progress: three services" },
    { id: "stops-review-one", label: "Its tiles at In review: one service" },
    { id: "stops-review-three", label: "Its tiles at In review: three services, one building" },
    {
      id: "clash-asks",
      label: "A clash its Mate asks a person about: Lark waits for an answer",
    },
    {
      id: "clash-away",
      label: "A clash its offline Mate has not heard of: Lark hasn’t picked it up yet",
    },
    {
      id: "unfinished",
      label: "Its Mate's turn ended with work not handed over: Waits for Lark to finish it",
    },
    {
      id: "rule-stopped",
      label: "Its rule stopped the automatic Accept: Accept, and Let it try again beside it",
    },
    { id: "check-stopped", label: "Its check was stopped: You stopped its check, Accept again" },
    {
      id: "not-checked",
      label: "Its check could not be done: Couldn’t be checked, Accept again",
    },
    { id: "held-by-draft", label: "Ready, another Draft first: Waits for #1, no Accept" },
    { id: "github-checks", label: "Checked, GitHub's own checks still run: HQ's words, no Merge" },
    {
      id: "github-checks-merges",
      label: "Accepted to merge, GitHub's checks still run: merges automatically, Merge now in ···",
    },
    { id: "setup-merge", label: "A setup change: Merge alone, at In review" },
    { id: "setup-merged", label: "A setup change merged: where Production takes it" },
    { id: "design-merging", label: "A design's own change: HQ merges it by itself, no Live stop" },
    { id: "design-merged", label: "A design merged: no word of setup or Production" },
    { id: "stage-failed", label: "Merged, Stage didn't build it" },
    { id: "release-failed", label: "Merged, its release didn't go live: Review release…" },
    { id: "minimised", label: "Minimised to one row: merged, its short words" },
    { id: "minimised-ready", label: "Minimised, ready: Accept on the row, no words" },
    {
      id: "minimised-merges",
      label: "Minimised, accepted to merge: checking, then it merges by itself",
    },
    { id: "minimised-held", label: "Minimised, ready while HQ is away: Accept held, no line" },
    { id: "ready-held", label: "Ready while HQ is away: presses held, Reconnecting… beside them" },
    { id: "minimised-at-work", label: "Minimised, ready, its Mate at work on it: no Accept" },
    { id: "picked", label: "Its side panel open: on the picked ground" },
    { id: "minimised-picked", label: "Minimised and picked: no press, the panel holds it" },
    { id: "minimised-failed", label: "Minimised, failed: the cause, Ask to fix on the row" },
    { id: "minimised-told", label: "Minimised, failed and told: the cause, its Mate on it" },
    { id: "minimised-changing", label: "Minimised, its Mate changing it: its face leads" },
    { id: "minimised-building", label: "Minimised, building: the step of its build" },
    { id: "minimised-fixing", label: "Minimised, a part didn't build: its Mate fixing it" },
    {
      id: "minimised-clash-draft",
      label: "Minimised, a Draft that clashes with the merged code: Lark is fixing it",
    },
    {
      id: "minimised-clash-repos",
      label: "Minimised, clashing with the merged code in two of its repositories",
    },
    {
      id: "minimised-clash-review",
      label: "Minimised, in review and clashing with the merged code",
    },
    { id: "minimised-merging", label: "Minimised, merging: Merge runs on the row" },
    { id: "minimised-making", label: "Minimised, no Draft yet: the request, who makes it" },
    {
      id: "minimised-making-picture",
      label: "Minimised, no Draft yet, asked with a picture: the picture where the words stood",
    },
    {
      id: "minimised-making-pictures",
      label: "Minimised, no Draft yet, a long request and four pictures: words cut, three and +1",
    },
    { id: "minimised-making-task", label: "Minimised, no Draft yet: a Board task taken" },
  ],
} as const;
