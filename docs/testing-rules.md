# Testing rules

Part of the [engineering rules](engineering-rules.md) (§4) for `zeropsio/mate`, `zeropsio/zcp`,
`zeropsio/mate-loader` and `zeropsio/mate-hq`. Each repository's testing guide maps these rules to its fixtures, checks
and live program. Read this file before adding, changing, removing or running a test, a recording
or test machinery.

- **A test is a sentence.** A case's title is `"<id>: <sentence>"`: a product sentence, or a
  wire, persistence or security invariant. A unit's sentence list is printed from its cases'
  titles, never committed. One test per id,
  and a new test is a new sentence a maintainer can refuse. A suite that is not a
  unit gets no new case unless a maintainer asks for it; an area becomes units only on a
  maintainer's word. An id is the unit's own prefix and a word its author chooses (`<PREFIX>-<WORD>`),
  so no shared counter makes two branches claim one id; two branches that choose the same word
  are refused at the second landing and its author renames; an older numbered id keeps its number. A case whose
  title is no sentence fails the static check.
- **One witness per case.** Above the case stands `witness: <product file> | <old> → <new>`: a
  one-line change of product code that turns the case red on an assertion, never on a compile
  error. The commit that adds the case shows that red once in its body. Witnesses are replayed on
  every arrival; no case is admitted on a green run alone.
- **A case earns its place** by catching a plausible bug that would hurt a person or another part
  of the system: a flipped condition, a dropped field, a wrong order or bound. Its sentence names
  that break. Sabotage (returning nothing, panicking) is no witness. When an existing case already
  fails on the witness, the new case is a duplicate and is not added.
- **Nothing in product code exists for a test.** No branch, parameter, export or flag whose only
  reader is a test or its witness. A behaviour that can be tested only end to end is a design
  defect: move the decision into a function the product itself calls.
- **Inputs and expectations.** Literals or recordings go in; expected values come from the spec or
  the task, not from running the code, which would only restate what it does. Avoid incidental
  wording and implementation call counts; assert contractual text (a legal or consent line) and
  how many times an effect happens (one email sent). Pixels, class names, harness glue and the
  behaviour of a library or the platform change without a bug of ours, so no case asserts them.
- **Where a test lives follows the code:** a decision is tested on literals, a decision over
  closed sets on one table over their product, where a bug adds a row; our own store on the
  repository's one store fixture; a seam to something we do not own on recordings of the real
  thing, written by a live contract; the composed system by a short, capped list of live journeys.
  A journey is kept and reused by every later check; one whose failure would hurt nobody is
  deleted. A library's or the platform's own behaviour is a verified platform fact or a recording, never a
  case.
- **A unit's tests stay inside the process,** in the unit's package: literals, temporary files, an
  injected clock, an in-process handler call, the repository's one store fixture and committed
  recordings; no started process, listener, network call, external tool, sleep or wall-clock read.
  Concurrency is forced by a held lock or a receipt.
- **Recordings** are written only against the real system, carry the steps that reproduce them and
  are decoded through the consumer's real schema. One that no longer decodes is recorded again,
  never edited.
- **Where checks run.** The repository's gate runs the cheap checks scoped to its diff that catch
  what CI would otherwise turn red for everyone (sentences, touched files, ownership and guard
  ledgers, typecheck of the touched packages and their dependents, replay of new or changed
  witnesses). A cheap local check that catches bugs stays even
  when CI repeats it; per-repo placement lives in that repo's testing contract (its `AGENTS.md`
  and testing guide). The whole suite, the builds, whole-tree static analysis, the lockfile policy
  and release smoke run in CI, fixed forward by whoever broke them. A whole-tree ratchet runs in
  the gate too, only when the diff can grow what it counts (the runtime cycle ratchet: a new
  runtime import, a removed source file or a changed manifest), because a red main blocks every
  release. While developing, run
  the cases of the units the change reaches, not the whole suite, whose cost belongs to CI.
- **A bug** first fixes the missing or wrong sentence. Replace a wrong test; add a distinct missing
  behaviour as its own case.
- **A removed test is named** in a commit trailer: `Drops-test-file: <path>` for a whole file, or
  `Drops-test: <title> — <class>` with the class one of `copy`, `duplicate`, `fake-input`, `mock`,
  `dead`, `library`, `trivia`, `harness` or `reworded`; `reworded` also needs a replacement case
  carrying the same witness. Where a repository's check prints each unit's list's delta against the
  base (`zeropsio/mate`), that delta is the record of a retired or changed sentence, and no trailer
  is written for it.
- **No new test machinery** (harness, fixture server, check) without a maintainer's word.
