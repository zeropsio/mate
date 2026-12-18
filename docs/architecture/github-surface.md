# The GitHub surface

What the web says about a change's GitHub side. Each state is read from its one owner in
`packages/client-runtime`; this page names the states a design draws, and each owner's unit cases
hold them.

- Work the Mate did not make is told as someone else's, with its next step. A person's push to a
  Draft's branch (HQ `draftReason` `pushed_by_person`, `draftBy`) is that person's push the Mate
  takes in (cell D11), a commit on a change's GitHub branch (sending, diverged) is GitHub work the
  Mate brings in (C7). A draft reason this client does not know reads as changed outside the Mate,
  never as the Mate's own newer version. A remote HQ marks archived, gone or paused (`githubState`,
  `pauseReason`) is said so on the repository page with its remedy (Disconnect beside archived or
  gone) and never as In sync; an unknown state or reason reads as stopped, never as synced
  (`repoState`). Merge on the card follows HQ's change standing alone, never the remote. A pull
  request whose text people edited on GitHub (`textEditedSince`) says that text is theirs and Mate
  no longer writes it. Drop says whether the change's GitHub branch stays or is deleted, as the
  app's `dropDeletesBranch` setting reads; only who HQ's `may` allows changes that setting.
- What GitHub holds a change for is said as GitHub said it (`githubWait.ts`): a wait for checks
  names the required checks HQ lists (`requiredChecks`) and reads as failed only when one of them
  failed, never for an optional check, and the pull requests' aggregate decides none; a mergeable
  change calls a check still running or failed optional; a review that asked for changes (`githubReview`) says so with
  its words, opens the review's page and goes to the Mate as its ask; a Merge HQ refused for the
  version that still stands says it did not happen, or which repositories it already landed in
  (`repos[].mergedSha`), and why, while the recheck runs; a Drop after such a partial landing says
  what stays on main.
