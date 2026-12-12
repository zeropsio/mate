# Stage checks

Whether a Draft's described revision still builds on its stage is HQ's. HQ reads the revision's
stage definitions from the trees it holds and, where they changed, queues one Preview build of
origin `describe` (no Acceptance, no version) for the Draft's Mate. The Mate builds it as it builds
an Accept's, through zcp; neither the Mate server nor zcp keeps a check of its own.

## What holds

- **HQ queues it only for a Mate that runs it.** The Mate's overview says previews protocol 4
  (`MATE_PREVIEWS_PROTOCOL.check`) while its zcp lists `previews-check` beside `previews`,
  `previews-wake` and `pools-sleep` (`zcpPreviewsProtocol`). Below 4, HQ queues none and its
  Accept builds the same parts.
- **The Draft's standing says it, and the card draws it from there.** HQ stands the Draft at
  `checking` while the build is open (`building`, `waiting` offline, or `unavailable` until its
  `retryAt`), then `failed` with the next move the Mate's (`describe`), or `ready` with a note
  where it was stopped or could not build. Clients read only that standing and the build: the
  Draft's card runs "Checking its stage" from the build's start, with the build's parts as its
  steps (`workMoment`'s `stageCheck`, `changeCard`), and its status says the Draft is being
  checked, never put on the Preview by an Accept.
- **Accept waits for it.** HQ refuses Accept `build_open` while it is open and
  `revision_not_ready` once it failed; the card offers whatever HQ's `may` offers, Stop included.
- **A failure is told once, by HQ,** to the task or Mate that holds the change, as for any failed
  Preview build.
- **The Mate relays no check of its own.** Before zcp's `previews-check` zcp ran the check in
  `describe-change` and the Mate relayed its status file's `checks`; zcp at protocol 4 writes
  none, and the Mate no longer reads them. A Mate on a zcp below 4 shows no stage check until its
  zcp updates. The cut landed when every linked Mate but one ran zcp at 4, and that one held no
  open check; its updater takes the Mate first, so a check it started in that window and that then
  failed is never told: the Mate describes again.

HQ's side: the changes spec in HQ's repository, _Stage checks (`describe`)_.
