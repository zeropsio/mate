# The zcp check relay

zcp runs the long checks on a Mate (a stand-up and a Draft's stage check) and writes where each
stands to its status file (`ZCP_STATUS_FILE`, JSON v1, replaced whole by rename). The Mate server
is the one reader that turns those lines into what the person and the Mate see. One relay does it
for every long check; a new check kind is a new section it reads, never a second relay beside it.

## What holds

- **zcp owns the check, the Mate server owns the telling.** zcp decides parts, phases, the outcome
  and its words (`outcome`); the Mate server only relays them, and adds its own words only where
  zcp could write none: the zcp process that ran the check is gone while the check still reads
  running.
- **Progress goes to the call that started the check.** A stand-up's progress goes to its
  conversation's open stand-up call. A Draft check's progress goes to the `describe-change` call
  that started it, by that call's item, so it keeps showing after the call returned early and the
  conversation moved on. A part reads its phase (build, deploy, health) and since when; the card
  counts the time from the check's start.
- **Progress ends with the check.** When the check ends, is replaced by a newer one, or its zcp
  process is gone, the relay clears the progress on that item, so no card reads a finished check as
  running.
- **A check that outlived its call wakes the conversation once.** zcp marks a check `told: true`
  when its call returned the outcome itself; then nothing is woken. A check that ended after its
  call returned (`told: false`) wakes the conversation that made the call with zcp's outcome, once
  per Draft revision: the wake's key is the application, the Draft's number and its head, kept in
  the engine's persisted wakes, so a restart of the Mate server never wakes twice.
- **A dead process is noticed without a write: the relay's one poll.** Its job is the one miss no
  event reports: a zcp runner killed without writing again (ended with the agent's CLI). It runs
  only while a followed entry reads running and not told, every 20 seconds beside each change of
  the file, and stops with that entry's end. A stand-up, an ended or told entry, or an entry not
  written yet is read only at a change. When it finds the process gone, the entry reads
  unfinished: the progress is cleared and the conversation is woken once with that.
- **A restart forgets nothing it owed.** The Mate server follows checks in memory, and an update
  restarts it while a check runs. At its boot it reads the file once more: every check not
  `told: true` whose `describe-change` call the engine's record opened before this server started
  is followed again from that call (its conversation, its item, the run's principal) to its end.
  A wake is asked only once the engine admits (`MateEngine.admitted`): an update's boot keeps its
  fence closed until zcp commits it, and the fence's opening is the event the wake waits on, one
  wake, no timer.
- **The relay follows a check for at most two hours**; a check longer than that is told by its
  own call or not at all.

## The checks section

Each entry of the status file's `checks` names its Draft (`app`, `repo`, `number`, `head`),
the zcp process that runs it (`process`: pid and start), when its call and the check started
(`callStartedAt`, `startedAt`), its `state` (running, passed, failed, unfinished) with
`since` and `endedAt`, `told`, its `parts` (`hostname`, `phase`, `state`, `at`,
`reason` on failure) and, once ended, `outcome`: the text the Mate is woken with. An entry the
relay cannot read whole (no state, number, app or head) is skipped, never guessed.
