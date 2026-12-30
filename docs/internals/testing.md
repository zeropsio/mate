# Testing in this repository

The shared [testing rules](../testing-rules.md) say what may become a test; this file maps them to
this repository's checks, inputs and suites. Suites other than T1 run only when a maintainer asks
(`AGENTS.md`).

- T1 is `node scripts/t1.ts`, which runs every unit's cases in CI's `T1` job on every push to
  `main` and pull request, never in the gate, one Vitest run per workspace package, the packages at once,
  sharing the host's cores but one by their file counts.
  The summary reports the Vitest workers' user and system CPU time and the wall time; neither
  blocks, since on a shared runner both measure the runner (the same cases took 42 to 100 CPU-s
  on CI). A red case blocks. A wrong or flaky
  case is retired forward: one commit naming its id deletes the case; it is never skipped or retried.
- `vp test run <file> -t <pattern>` (Vitest's `--testNamePattern`) takes a regular expression:
  escape a case title's `(`, `[` and `.`, or give only its id, as in `-t 'GA-WORDED-IDS:'`.
- The gate (`scripts/gate-changed.ts`) and CI's required jobs run the same stage table. The gate
  runs only the cheap checks scoped to its diff that catch what CI would otherwise turn red
  for everyone: the sentence check, the touched files, the owner map, guard ledgers,
  the repository's static guards, typecheck of the touched packages and their dependents,
  the openings count for a diff that changes the web, and the replay of new or changed witnesses. T1, the runtime cycle ratchet, the data-path ledger, the web build, the server pack,
  kit render, the lockfile policy and the resource monitor's checks run only in CI, on every pull request and push to `main` (the
  resource monitor's tests on a manual dispatch), and the change that broke one fixes it
  forward. On a push to `main` the runtime cycles and the data-path ledger compare with the push before and
  with the newest commit whose CI was green (`ratchetBases`), so growth stays red until it is gone.
  The gate keeps no receipt for a tree and reuses no stage's verdict. Each stage records its verdict,
  minutes and CPU seconds in `MATE_GATE_CHECKS_LOG` when it is set. Parts assembled into one tree
  are checked once by `--join`: the ship's stages, then T1's cases of the units the whole diff
  reaches. A part checked alone, before it is assembled, runs `--item`: the sentence
  check, its touched files, the owner map, typecheck of its packages and T1's cases of the units its
  diff reaches (`t1.ts units`); the whole's gate and CI run the rest. On a builder's machine those
  leave out each unit file that already passed there, in any checkout, on the same content: T1's
  workers report every path a unit read and Vitest names what it loaded, and
  `scripts/lib/unit-memory.ts` keeps the answer against the state of all of them, the config, the
  setup, the installed lockfile, Node and the variables its sources name. A unit that started a
  program, read a file outside the repository or skipped a case runs every time.
  `MATE_CHECK_MEMORY=off` runs them all; CI keeps no memory. A red `--item` or `--join` stage stops none
  of the others, so one run names every red; a unit file the sentence check refuses for its
  imports or calls does not run until that is fixed; the gate stops at a red sentence check or
  touched-files check. Sentences, lint findings and grown counts stay the builder's. The web build takes the switches of the `prod` setup in `zerops.yml`, including
  the service worker and the design harness, and fails if they are missing. CI runs its stages against
  a clean checkout.
- `apps/server/scripts/tryAgents.ts` tries Claude Code and Codex the way a Mate runs them: the
  adapters and the crew's policy of this code, the real program, and a scripted model on loopback.
  It tries the version `model-manifest.json` names and npm's newest, so a red says whose change it
  is. `.github/workflows/try-agents.yml` runs it every night and keeps one issue open while it is
  red; it stops no release. A version npm does not give in three tries is a warning, and the issue
  stays as it is. By hand: `node apps/server/scripts/tryAgents.ts --claude 2.1.354 --codex 0.177.1`,
  on an account whose shell is zsh. A question stands there only for a loss a person would feel.
- `apps/server/scripts/stopAnywhere.ts` stops a Mate hard at every change a design's put-in, take,
  save, new page, removal, left copy's sweep and start make to the disk or to git (before it, after
  it with its answer lost, a write cut halfway), starts it again on that disk and checks that no
  text an agent or a person wrote is lost and nothing stays set aside. By hand, before a release
  that touches any of those: `node apps/server/scripts/stopAnywhere.ts --at-once 8` (`--only` names
  sequences); it is too slow for T1.
- A check is quiet when green and precise when red. The gate, a package's `typecheck` script
  (`scripts/typecheck.ts`) and a local Vitest run (`scripts/lib/check-reporter.ts`) print one line
  when green; when red they print each failing test with its assertion or each type error with its
  file and line, at most ten, then `+N more in <log>`. A red check's whole output goes to the
  printed log under the temporary directory, kept for a day; a green check removes its log. `--verbose` replays the gate's stage logs. CI runs each
  stage as `--stage <id>`, whose output goes whole to the job log; Vitest under the gate keeps its
  default report.
- The owner map check counts duplicate client exports, clones and raw reads at HEAD and at the
  merge base, by HEAD's own rules, and refuses a count above the base's. On a builder's machine it
  keeps what it found in a tree, not the verdict, in `~/.cache/mate-checks/owner-map`. The key is a
  digest of the tree's sources, the rules, the checker, the installed lockfile and Node, so
  branches with one base read that base once. CI and `MATE_CHECK_MEMORY=off` read both trees every time.
  The check counts each path HQ's client reads beside HQ's stream
  the same way, so a part of a page that asks HQ by itself is refused.
  The clone check uses literal design state ids to distinguish rows in the kit's state manifests,
  and the names of a long list to tell one register from another.
- `scripts/data-paths-ledger.json` lists each gesture's crossings (engineering rules §2) and
  `scripts/check-data-paths.ts` holds it: a line grows only with a decision id of its own, and a
  change that removes a crossing lowers its line. The gesture's T1 case (`case`) compares what the
  gesture sends with its lines.
- `scripts/openings-ledger.json` holds what each opening may ask of HQ, Zerops and a Mate, and the
  files and elements it may take. `scripts/opening-count.ts` opens the built app in CI (Check Openings), on
  recorded answers, in a made-up organization once and ten times as large. A count above its ceiling
  is red and holds back the web's release, and so is an opening that does not tell HQ its line.
  A ship whose diff changes the web, a package it is made of or a dependency's version runs the
  same count before it lands. `node scripts/opening-count.ts --build` builds the web and counts, and `--write`
  lowers the ceilings; `OPENING_SHOT=<path>` keeps a picture of each opening. `scripts/check-openings-ledger.ts`
  refuses a ceiling that rises without a `decision` of its own.
  The page's clock moves only once the page rests, and answers come one at a time by that clock, so
  a count is the same on every machine and one count is a proof. Which answer comes first decides
  what a page asks, so each opening is counted under two orders (`scripts/opening-count/order.ts`)
  and the larger count is held.
  When a page asks a question the recording has no answer to, record again as the head of
  `scripts/opening-count/record.ts` says: the web built here opens against production's answers,
  and the recording keeps nine applications, so a real organization's growth moves no count.

- `apps/web/src/components/zerops/project/` and the project page's projection are units: their
  behaviour is held by T1 cases.
- A unit is a directory holding `*.unit.test.ts` files. Its sentence list is its cases' titles, and
  no file holds it: `node scripts/check-sentences.ts list [<unit>]` prints it. The sentence check,
  always in the gate, holds the titles' form, one case per id, witness lines and admission, and
  prints each list's delta against the base, read from the base's own cases.
  `scripts/witness-replay.ts <file>` replays a file's witnesses. The gate and CI replay
  (`t1.ts replay <base>`) only the cases new or changed against the base and the witnesses whose
  mutated owner lines changed; the sentence check holds that every witness's `<old>` still occurs
  once in its owner.
  Replay judges a witness by its case's outcomes: a case whose awaited work its mutant stalls
  fails at Vitest's case timeout without an assertion, so it is not witnessed. A mutant that blocks
  a fork's event loop never reaches that timeout: the replay times each file's unmutated run and
  ends a mutated run past five times that plus ten seconds (`hungBoundMs`), by a forced cancel
  that kills its forks. Its cases are not witnessed, since a hang is no assertion, and their line
  names the hang and its bound. Replay prints the user and system CPU of the runner and its Vitest workers (a
  killed fork's CPU is missing) and the wall time; neither blocks.
- The server's engine cases that need the store run on `engineDatabase`
  (`apps/server/src/engine/testing/fixtures.ts`): the engine's migrated tables on an in-process
  SQLite, in memory, or on a temporary file when a case spans a restart (two lifetimes over one
  file). A failing write is forced by a SQLite trigger the case creates, never by a product hook.
- Each case title is `"<ID>: <sentence>"` on one line. An id is the unit's prefix and a word its
  author chooses, `<PREFIX>-<WORD>` starting with a letter; ids written before words are numbers
  (`GA41`) and keep them. A unit's ids share one prefix no other unit holds, and each stands once.
  `check-sentences.ts --base` (the gate's run, and CI's on pull requests) refuses an added id that
  is a number, so two branches never claim one next number and a landing never renames an id.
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
- `refusals.json` is mate-hq's closed set of refusals, read from its code. The zerops unit's case
  holds every pinned code and reason to words in `hq/refusals.ts` (`knownRefusalWords`), save the
  pairs `refusalWords.unworded.json` beside it lists. That list is the `refusal-words` migration's
  ledger and only shrinks (`scripts/check-refusal-words.ts` against the base): a pair given words, or
  one HQ no longer sends, leaves it in the same change, and a pin that brings a new reason gives it
  words in the same change.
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
