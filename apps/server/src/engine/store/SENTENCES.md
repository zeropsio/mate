next: ES16

- ES1 — A step's events, its run and item rows and its queued effects are written by one commit; breaks: a run the record shows admitted with no effect queued to carry it never starts
- ES2 — A write that fails anywhere inside a step leaves no receipt, event, run, item, effect or conversation row of it, and the same command then commits whole; breaks: a half-written receipt makes the retry a duplicate and the person's message is lost
- ES3 — A command committed again under its id, accepted or rejected, returns its first answer and writes nothing; breaks: a client's resend sends the message twice
- ES4 — A conversation's events are numbered without a gap, each conversation on its own, and a rejected command takes no number; breaks: a reader waiting for the missing number stalls the conversation
- ES5 — A commit from a state older than the stored head is refused and writes nothing, so the actor reloads; breaks: two writers interleave their events
- ES6 — A conversation loads from its snapshot and the events after it to the same state as a fold of its whole record, its lease included; breaks: after a restart the conversation is not the one its record holds
- ES7 — A snapshot of another state version is never read: the conversation is folded from its record; breaks: a release that changes the state's shape loads its conversations wrong
- ES8 — The conversation's row names the agent it belongs to, as the boot and the usage watch read it; breaks: after a restart the conversation's agent is unknown and its usage unwatched
- ES9 — A step whose event this build cannot encode (a driver's call state the contracts do not know) is refused as invalid-signal, writing only its receipt, and the conversation still loads; breaks: one unreadable event makes the conversation unloadable for good
- ES10 — A conversation's window carries the crew card that opened each run it holds, ended or not, beside the person's messages; breaks: a crewmate's conversation opens on a finished turn with no task, and its card drops in above it on Show work
- ES11 — A conflict notice opens one visible notice item and one repair turn after the active turn ends, even when HQ repeats it; breaks: the author waits on a Mate that was never told
- ES12 — A lease acquire that requests a starting choice opens one answerable card with the choices zcp gave, even if another tool item repeats that request id. Breaks: one question has two cards or asks from the wrong versions.
- ES13 — Only the first answer to a starting choice settles it and tells the agent that exact choice. Breaks: two devices start the same work from different bases.
- ES15 — A starting choice takes main or an offered change at whichever accepted version the answer names, and refuses any other change or words. Breaks: a person cannot build on a change accepted again since zcp listed it, or the Mate starts from a change it was never offered.
- ES14 — Replaying a saved check notice whose failed check is still called review-build fails at event decode with a schema error. Breaks: a conversation that fails to replay is reported as a generic load failure.
