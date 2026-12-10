# Testing in this repository

The shared [testing rules](../testing-rules.md) say what may become a test; this file maps them to
this repository's checks, inputs and suites. Suites other than T1 run only when a maintainer asks
(`AGENTS.md`).

- T1 is `node scripts/t1.ts`, which runs every unit's cases at every landing and in CI's `T1` job,
  one Vitest run per workspace package, the packages at once. The local gate runs T1 before witness replay and runs kit render alongside them using the
  finished web build. When machine admission supplies a core count, T1 leaves
  one core for the Vitest runner and uses the rest for forks, with at least one fork.
  The budget covers user and system CPU time inside Vitest workers. The summary also reports wall
  time for diagnosing runner slowdowns. A red case or an over-budget run blocks. A wrong or flaky
  case is retired forward: one commit, on a card naming
  its id, removes the id from `SENTENCES.md` and deletes the case; it is never skipped or retried.
- `vp test run <file> -t <pattern>` (Vitest's `--testNamePattern`) takes a regular expression:
  escape a case title's `+`, `(`, `[` and `.`, as in `-t 'PJ\+1:'`.
- The gate (`scripts/gate-changed.ts`) and CI's required jobs run the same stage table. T1, the
  sentence check, guard ledgers, the data-path ledger and the repository guards cover every diff.
  The gate keeps no receipt and reuses no stage's verdict; the tools keep their own incremental
  caches (tsgo, the lint cache, Go's build cache). Every stage runs for any diff except the web
  build, the server pack, release smoke, the lockfile policy and the resource monitor's checks,
  which run when the diff touches what they read. The runtime cycle ratchet and kit render run in
  CI only. Each stage's verdict and minutes go to `MATE_GATE_CHECKS_LOG` when it is set. A part built to land with others as one whole runs `--item`: the sentence
  check, its touched files, the owner map, typecheck of its packages and T1's cases of the units its
  diff reaches (`t1.ts units`); the whole's landing runs the rest and T1 whole. Before a board
  builder's gate, the runner runs `--fix` and commits what it wrote: lane-local ids for sentences a
  branch numbered itself with the base's `next:` line, the formatter on the touched files, and the
  owner map's raw-reads ledger and pruned baseline. Sentence text, new sentences, lint findings and
  grown counts stay the builder's. The web build takes the switches of the `prod` setup in `zerops.yml`, including
  the service worker and the design harness, and fails if they are missing. CI runs its stages against
  a clean checkout.
- A check is quiet when green and precise when red. The gate, a package's `typecheck` script
  (`scripts/typecheck.ts`) and a local Vitest run (`scripts/lib/check-reporter.ts`) print one line
  when green; when red they print each failing test with its assertion or each type error with its
  file and line, at most ten, then `+N more in <log>`. A red check's whole output goes to the
  printed log under the temporary directory, kept for a day; a green check removes its log. `--verbose` replays the gate's stage logs. CI runs each
  stage as `--stage <id>`, whose output goes whole to the job log; Vitest under the gate keeps its
  default report.
- When removing duplicate client exports or clones, shrink `scripts/owner-map-baseline.json`.
  `node scripts/check-owner-map.ts --print-baseline` lists the current findings; `--fix` writes the
  shrunk baseline and the raw-reads ledger. The gate refuses
  added allowances and allowances that no longer correspond to a duplicate.
  The clone check uses literal design state ids to distinguish rows in the kit's state manifests.
- `scripts/data-paths-ledger.json` lists each gesture's crossings (engineering rules §2) and
  `scripts/check-data-paths.ts` holds it: a line grows only with a decision id of its own, and a
  change that removes a crossing lowers its line. The gesture's T1 case (`case`) compares what the
  gesture sends with its lines.

- `apps/web/src/components/zerops/project/` and the project page's projection are units: their
  behaviour is held by T1 cases beside a `SENTENCES.md` (d_4e24f1a4).
- Unit files are `*.unit.test.ts` directly beside a `SENTENCES.md`. `scripts/check-sentences.ts`,
  always in the gate, holds the list's format, the mapping of ids to cases, witness lines and
  admission, and prints the list's delta against the base. A landing reads the delta from the branch
  and checks its lists before numbering them.
  `scripts/witness-replay.ts <file>` replays a file's witnesses. The gate and CI replay
  (`t1.ts replay <base>`) only the cases new or changed against the base and the witnesses whose
  mutated owner lines changed; the sentence check holds that every witness's `<old>` still occurs
  once in its owner.
  Replay allows each witness twice its file's unmutated CPU time and at least 0.5 CPU-s, adding
  user and system time from the runner and its Vitest workers. Wall time is diagnostic. After a
  file crosses its allowance, replay reports its outstanding cases as not witnessed.
- The server's engine cases that need the store run on `engineDatabase`
  (`apps/server/src/engine/testing/fixtures.ts`): the engine's migrated tables on an in-process
  SQLite, in memory, or on a temporary file when a case spans a restart (two lifetimes over one
  file). A failing write is forced by a SQLite trigger the case creates, never by a product hook.
- A list starts `next: <PREFIX><n>`, the next free number; its sentences are `- <ID> — <sentence>`
  and each case title is `"<ID>: <sentence>"`. A branch never writes a final id: it adds
  `- PJ+<k> — <sentence>` with the case `"PJ+<k>: <sentence>"`
  (k = 1, 2, … within the list), never touches `next:`, and starts a new unit's list
  `next: <PREFIX>+`, its prefix a proposal. `check-sentences.ts --base` (the gate's run) refuses a
  branch that changes a `next:` line, adds a numbered id or starts a list otherwise; CI applies it
  to pull requests. The landing first writes the gate's `--fix` on its branch's rebased tree, which
  turns such ids back into lane-local ones, and refuses `gate` only what that leaves broken.
  `SENTENCES.md merge=union` (`.gitattributes`) keeps the lines two branches append on rebase;
  lane-local ids identify their sentences by both id and text, so the same id with different text
  may occur twice in one list, but the same id and text may not.
- A pull request merged on `main` leaves its lane-local ids there. `scripts/land.ts`, the only
  giver of final ids, numbers all lane-local ids on the branch's tree rebased onto
  `origin/main` once that tree passes the branch rule (again after a rebase onto a `main` that
  moved while it queued): a new list gets its proposed prefix when no other list holds
  it, else the first free of the proposal with one letter appended (up to four letters), then with
  its last letter replaced; each `<PREFIX>+<k>`, in list order, becomes the next number in its list
  line and its case title, and `next:` moves above it. It amends this into the branch's last
  commit, whose body gains each `<unit>: <old> → <new>`, never a commit of its own. Its gate judges
  the numbered tip with `check-sentences.ts --base <base> --landing`, which applies the landing
  rule instead of the branch rule the numbering breaks: every id is final, a list keeps its
  prefix, the ids it adds run on from the base's `next:` without a gap (from 1 in a new list), and
  `next:` stands right past them. The landing delta treats base placeholders that were numbered as
  renamings, not additions by the branch. A landing that stops after numbering without
  landing resets the branch to its rebased commit before the numbers.
- HQ wire input a unit reads as its producer sent it comes from
  `recorded(<schema>, "<producer>/<name>")` (`packages/client-runtime/src/data/__fixtures__/recorded.ts`).
  It decodes a committed recording through the consumer's schema for the wire name in its header.
  `scripts/sync-recordings.ts` is the only writer of `__fixtures__/recordings/mate-hq/`. It copies
  files byte for byte from `zeropsio/mate-hq:recordings/answers/` at `.mate-hq-ref`. A landing that
  moves the pin or a copy is refused while a copy differs from mate-hq at the pin. See “Answers for the public
  repository” in `zeropsio/mate-hq:docs/architecture/testing.md` for how they are recorded.
  A recording that no longer decodes is recorded again there, never edited here. Copy a recording
  only in the card whose case reads it.
- `recordings/hq/` holds the frames a Mate sends HQ (`hello.json`, `overview.json`), as this build's link
  and overview feed send them for a Mate wired as on Zerops. Its one writer is the server's `hqLink` case that
  holds them: `vp test run src/zerops/hqLink/hqLink.unit.test.ts -u` in `apps/server` writes them again after a
  change of either frame, and any other run is red while a frame differs. `zeropsio/mate-hq` copies them byte for
  byte at the z3 commit it pins and decodes them in its own T1.
- Address units share `packages/client-runtime/src/zerops/__fixtures__/addressFacts.ts`. It keeps
  dated, anonymised reads of the Draft #10 supervisor, a classic dev service with two public ports,
  a pooled Draft, a Preview stage pair, and deployed Stage and Production services. It decodes the
  retained fields through the same schemas and readers the client uses. Keep port, host and
  checkout relationships intact when anonymising a new capture. Express a test's alternate state
  by changing the relevant field in that case. T1 reads the committed values in process.
- A web unit that says what a surface shows reads the surface's key state: its fixture through the
  decision the surface calls, or, where the sentence is about what is drawn from a record, the state's own element
  (`stateElement`, `apps/web/src/design/mount.tsx`) rendered in process. It asserts values the fixture holds and
  which presses are offered, so swapping data sources turns it red. A sentence about a state no flow has adds the
  state first.
- Model catalogue entries are configuration. Validate their schema; do not pin individual names,
  aliases, badges, version boundaries or profile assignments in tests. Test changes to catalogue
  semantics with synthetic providers and model names.
