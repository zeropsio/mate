# Platform editing rules

Forms distinguish the base observation, current source data and unsaved edits. Source updates must
not overwrite local edits. Resolve conflicting fields before a replacement write; discarding edits
returns to current source data.

A local timestamp or a read before a write cannot prevent lost updates. Use conditional writes
only where the source enforces their preconditions.

Link asynchronous work only through verified source identities and relationships. Time proximity
or a shared hostname cannot establish causality.

## Platform states

A Zerops object's status is a fact Zerops owns. Each system that reads Zerops (the web and the Mate
server here, zcp, HQ) decodes a status word once, where the read enters it, into one typed value of
the object's kind: the exact word, from the closed list the Zerops SDK enum for that kind holds
(service stack, service, project, process, app version), or **unknown** with the word received. No
other code compares a status string, prefix or substring.

- The decoder keeps every word apart: `FAILED` and `ACTION_FAILED`, `ACTIVE` and `BACKUP`,
  `STOPPING` and `STARTING` lead to different writes, so no shared grouping replaces them. A
  spelling outside the enum (`DONE`, a process's `CANCELLED`) is an input alias only where a
  recorded answer showed it, read beside the word received; a filter sent to Zerops uses its
  enum's own spelling.
- Each decoder is proven by one literal test of its kind's SDK list at the pinned SDK version, a
  near-miss word and an unknown word. A word the SDK adds is unknown until its decoder has it.
- **Does it run** is one reading per product: one table from the service's word, the process under way
  and whether a version went live, in `platformStatus.ts` here (`serviceStands`, `serviceRunsCode`),
  `internal/platform` in zcp and `internal/zerops` in HQ. "Runs" needs proof, and "not known" is a
  word of its own, never told as running or as stopped. The three tables are held to one recorded
  list of cases, `runs-cases.json`, the same bytes in each repository, its sum pinned by each test.
  Whether it answers, and whether a person may start or stop it, are other questions with their own
  readers.
- **Unknown is neither running nor ended.** `running` and `ended` are each named positively; a
  waiter on an unknown word keeps waiting under its own bound and names the word when it gives up,
  and a later known word supersedes it.
- **Decisions keep their owners.** What a state means for a write or a verdict (a process or
  version outcome, Restart's write, a release's hold, cancel eligibility, whether Production
  serves, a first build) is decided by that decision's owner from the typed words, joined with the
  other facts it needs (the expected version, the matching build process, who stopped a service).
  A status settles none of these alone: `ACTIVE` is no proof an address answers.
- **Gone** is not a status. A project is gone by its owner's proof (HQ's gone proof, V: **Gone
  proof**; the web's path-specific not-found); `DELETING`, a denial or a failed read is never gone.
- Where HQ carries a Zerops word on (deploy evidence to the web, statuses to zcp), the receiver
  decodes it with its own decoder, and the wire and stored words stay the platform's.

**How a state is shown.** One view per kind gives each word its label (`READY_TO_DEPLOY` reads
`Ready to deploy`) and default tone; a surface adds no status word of its own.

- A row for the object itself (a service card, a process line) shows the label in its tone.
- A surface that answers its own question (Production serves, is stopped, is down) says its answer
  when its owner can conclude it; where it cannot, it says unknown with what blocks it, the object
  and label beside (`unknown · api Upgrading`). With nothing read, it says unknown alone.
- An unknown word shows as received, grey.
- The agent reads the word and zcp's decisions from the same decoders.
