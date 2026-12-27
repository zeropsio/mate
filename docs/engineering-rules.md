# Engineering rules

Zerops Mate is built in four repositories: `zeropsio/mate` (this one: the Mate server and the web
client), `zeropsio/zcp` (the container side), `zeropsio/mate-loader` (the release loader, which
decides the versions a container runs) and the private `zeropsio/mate-hq` (HQ, the control plane). These rules bind every change to any of them, by a person or by an agent, and this file is
their only home: each repository's `AGENTS.md` adds its own map, commands and traps. When a rule
fights the task, state the conflict and get a maintainer's word before breaking it.

`zeropsio/<repo>:<path>` names another repository's file: read it from your checkout of that
repository or from GitHub. Tests, seams, patterns, documents and pipelines have rules of their own
beside this file, in `zeropsio/mate:docs/`; the line below that names each says when to read it,
whole.

## 1. Architecture has one owner

- `zeropsio/mate-hq:docs/architecture/` is the conceptual architecture: which concepts exist and
  what they are called, which system owns each stored fact and each decision, where the trust
  boundaries run. `zeropsio/mate-hq:spec/protocol.md` is HQ's wire;
  `zeropsio/zcp:docs/mate-contract.md` is the zcp↔Mate contract. Code follows these documents: a
  change that needs one to say something else changes it first, in the same landing.
- Read the owning page before adding or altering a domain concept, a stored fact (table, column,
  file, cache), a decision (who owns, who may act, role, membership, access), a credential or a
  message between two systems. Without access to `zeropsio/mate-hq`, add none of those: say what
  the change needs and ask a maintainer.
- Before changing what two separately released parts exchange (a message, a wire type, an
  endpoint, a launch argument), read the [seam rules](seam-rules.md): the owning spec changes
  first, then the change is released as expand, move, cut.

## 2. One name, one owner, one source

**Correct by construction.** Build so that an invalid state of our own cannot happen, rather than
detecting it or coping with it: a check or a coping caller covers the cases someone thought of, a
construction covers all of them. What comes from outside (a request, a provider's answer, a
person's data) is validated where it enters, and a failure no construction prevents (a network, a
platform outage) is handled as its contract says.

- Start from the invariants, the facts that must always hold, and hold each by one mechanism that
  makes breaking it impossible: a type or closed state set that cannot express the bad state, a
  database constraint, one writer, one transaction, an atomic rename, an idempotent step a crash
  can repeat.
- Design concurrency and crashes out, never arbitrate them case by case: one writer per fact,
  requests serialised at their owner, every persisted state one the work resumes from. Across
  several instances the database enforces the one writer (a constraint, a row lock in one
  transaction), never an in-process lock
  (`zeropsio/mate-hq:docs/architecture/multiple-instances.md`).
- A patch for an edge case usually shows the construction is wrong. Ask what the case exposes: a
  missing invariant (fix the construction and delete the patch), a legitimate exception (handle it
  where it enters and say why) or a defect outside our code (handle it at the boundary and report it).
- Every part, layer, dependency, process, state and mechanism is a place to fail: one the problem
  does not need is a defect, and fewer parts beat more guards.
- **One name and one type per concept**, used by code, tests and docs, defined where its owner
  lives and in the vocabulary: `zeropsio/mate-hq:docs/architecture/vocabulary.md` for the system's
  concepts, the [domain terms](internals/zerops/primer.md) and
  [runtime terms](internals/glossary.md) for the words of this repository's public contracts.
  Where both define a term, the HQ vocabulary decides and the other is corrected in the same
  change. A new concept lands with its vocabulary line, and only on evidence in the task or the
  existing code.
- **One owner per fact.** Before storing anything, find who already owns that fact. A second
  table, column, file or cache for an owned fact is a defect, in whichever system it sits, because
  two copies drift; readers go through the owner. The exception is a derived copy the owner's
  changes invalidate, kept for a cost the change measures (§3). A fact lives on the object whose lifetime equals its own: one that must be
  copied out to survive has the wrong owner.
- **Nothing derivable is committed.** What a check can compute from the tree or its merge base (a
  number, a count, a copy, a list) it computes at both commits and compares; it stores only a
  person's decision, with its reason.
- **One question, one finished answer.** Before you change what a state or a value means, say the
  question in one sentence ("how did this deploy end?") and find the one file that answers it. Where
  there is none, or it answers half, finish it there first. The file reads its own inputs, or takes
  the source's whole record where several callers bring it, never a flag they worked out; a reader
  asks it and draws what it says. An answer is finished when:
  1. only its file can make one: private fields in a small Go package, whose zero value (any package
     can write one) reads as "not known"; in TypeScript a type whose mark is not exported and repeats
     the answer's word. Past that file nobody reads the raw value (a status word, a nullable field, a
     flag). Where the compiler cannot close it (SQL, JSON, a browser
     call), a check on the code's shape does; a sentence or a list of names does not hold;
  2. it is whole where it is read: which one, what, by whom and why, since when, what comes next.
     "Not known" is a word of its own, never 0, null, "none" or a failure. A part you miss is added
     there, never beside it;
  3. states that meet stand in one table with every cell filled, an act still owed is one of them,
     and one test walks all cells. A lifecycle's table is its states by its events and crash points,
     with one writer per move;
  4. a press or an edit carries what was on screen and only what it changed, and the owner refuses
     what changed meanwhile;
  5. the old way goes in the same change; across products it is expand, move, cut, all the same
     day. A field an installed older version cannot decode without stays, written from the answer and
     read by nothing new, until no such version runs.

  A role, an access, what a surface offers, a lifecycle and a value read across a border are such
  answers; a way of doing a thing (copy to the clipboard, word a time) is owned the same way. An
  answer crosses a border whole, in its own JSON, tested there and back. The compiler does not see SQL
  names, JSON keys and the texts agents read: search them. To copy: `internal/deployend` in
  zeropsio/zcp, `packages/client-runtime/src/zerops/model/deployEnd.ts` here.

- **One responsibility.** A function, action or component answers for what it does and nothing
  outside it. It never prepares for, guards against or recovers from what another part's action or
  a person's own choice leads to (a reload, a deploy, a restart, a press): what must hold
  afterwards is guaranteed once, by the owner of that action or fact, or left to the person whose
  choice it is.
- **One interface per replaceable source.** A domain decision sits behind one interface in the
  domain's own terms, in one module; what answers it (an HQ record, the Zerops API, a Mate's own list) is one
  implementation chosen in one wiring place. So does every part we do not own or may replace: the
  Zerops API, object storage, Git, a provider, the clock. No consumer imports a source directly,
  and nothing gets an interface where nothing is swapped or faked.
- **One pattern per kind of problem.** Before building one of these, read its full definition in
  the [pattern rules](pattern-rules.md); a problem that fits none gets its pattern named there
  first, in the same change.
  - An asynchronous flow: events with typed receipts; a waiter waits on a trustworthy completion
    event. Where the other side offers none, it polls with a bound, a cancel and an explicit
    timeout outcome.
  - A fact another part needs: one data path from its one owner, in the data-path ledger; no copy
    is kept in sync.
  - Shared database capacity: one pool per kind of waiter, chosen by the door that admits the
    work.
  - A list across many owners: one projection of their keys, codes and times; no decision reads
    it.
  - A message between systems: a typed contract in its owning spec, tested on recordings.
  - A screen: drawn from one snapshot of domain answers, with no decision inside a component.

## 3. The change itself

- **Question the requirement first** (first-principles reasoning). Every design, audit and review
  asks of each part, before any fix: why it exists (the need, and where that need is stated),
  whether it is needed, whether its shape, owner and layer are right, and whether the area's
  design is. Then, in this order: delete what no need holds, simplify, and only then make it
  faster. A fix that tunes a wrong design is no fix.
- **Fix the cost, not its timing** (treating symptoms, masking). When work is too slow or too
  heavy, ask which data exists for which need and why each step exists, delete what no need reads,
  and make the work cost what the need costs. Spreading it in time, jitter, pacing, caps, retries,
  bigger or partitioned pools and caches hide the cost and are no fix: they belong only where the
  work already costs what the need costs and the load is truly bursty, and the change says why. A
  call to a service we do not own (Zerops, GitHub, npm, a model provider) is the other place: such
  a service fails now and then, so every wait on it is bounded, it is retried at 10 s, 1 min and
  5 min, a failure names the service's own id, and the step stays repeatable. A
  resend or diff mechanism exists only where data must live on both sides. Size every design for
  the target scale by a back-of-the-envelope estimate written in the change: the cost per unit
  times the target (10,000 Mates and their people).
- **Root cause first.** Name the cause, the invariant it broke and the single place that owns the
  fix; repair that owner and remove the patches callers grew around it. A UI defect is fixed in
  the owner that let it happen: a wrong fact in its model, a rendering defect (an overflow, a
  clipped label) in the component that owns the layout.
- **A design that cannot work by its nature stops.** When a source or credential the behaviour
  needs does not exist, say so and let a maintainer choose: provide it, solve it another way or
  drop the case. Never ship a mechanism that is right only sometimes, and never move the duty
  onto a part, credential or person whose primary job it is not (any member's token proving a
  fact for an operation nobody started): like a cache or a polling loop, a borrowed duty is at
  most a last resort a maintainer is told about, never a proposal.
- **Refuse at the door.** A state the product does not support is refused or normalised where it
  enters (it counts as absent, or the action is refused); accepted, it breeds edge cases in every
  part that meets it.
- **The smallest thing that is correct.** Add a mechanism (abstraction, flag, cache, timer, retry
  layer) only for a current, concrete constraint, named in one line of the commit message. A fix
  uses the events and parts that already exist; a new part (a route, secret, trigger or deploy
  change, and in the product new stored state, a refusal, a guard or a lock) names its
  consequences and waits for a maintainer's yes. Remove shallow wrappers that
  add caller knowledge. Leave room for a shape the near future needs (storage, a private API)
  without building it.
- **Delete, don't disable.** No commented-out code, "just in case" flag or shim. A replacement
  deletes what it replaces in the same change, so two ways never coexist. Removing or changing
  something cleans up every reference (variables, parameters, view data, imports, config keys) in
  that change: nothing written but never read, no uncalled function, no component without a live
  consumer. Stale code, docs and rules are deleted, never shortened, marked superseded or kept
  for reference: history is git.
- **A refactoring has a plan and ends whole.** Only replacing a wrong concept may touch the
  components that grew around it, and it starts from a written plan: the model that replaces them,
  every place on the old way found by search, the steps in order, each shipping complete with the
  product working, and what each step deletes. It ends when the search finds no place on the old
  way. Any other change touches only its own part.
- **An expansion lands with its cut.** A second way (a wire member, a generation, a harness, a
  ledger) enters only with the search that finds the old way and the change that deletes it,
  landed with it or, across a seam, named as the cut after the move. A ledger is the countdown of
  one refactoring, never a rule.
- **No compatibility code for our own data and deployments.** No branch for old rows or old state,
  no backfill job, no code for old and new instances side by side. When a change gives existing
  data a shape the new code does not accept, its description lists that data and the new shape,
  and maintainers bring the data over by hand when it goes live, stopping the service if they
  must. Inside a Mate's container nobody brings data over by hand: there the release that changes
  a store's shape migrates it, in the normal update. Releases move forward only: a bad one is
  repaired by the next, never rolled back over what people wrote since.
- **Stated levels.** Each repository's `AGENTS.md` states its levels and imports go only down: a
  read goes straight to the owner, an effect goes up as an event. A boundary is a package or an
  `exports` list, and wiring is constructors with required parameters. A very long file is split
  along its responsibilities.
- **Atomic commits.** Each compiles, runs and makes sense on its own. English, a conventional
  plain-language title, reasons and reversals in the body, no `Co-Authored-By` trailer.

## 4. Tests

Before adding, changing, removing or running a test, a recording or test machinery, read the
[testing rules](testing-rules.md). Which suites run, and when, each repository's `AGENTS.md`
says. A test earns its place by catching a break of our own code, never the behaviour of a
technology we use, at the cheapest level that can see it: unit cases on recorded real facts hold a
change, live journeys run after a release and hold nothing, and no new blocking suite is added.

## 5. Verify and deliver

- **Exercise the changed behaviour once** when the work is finished and write what you saw. The
  repository's gate (its `AGENTS.md` names it and where it runs) then holds the whole change
  before it reaches `main`. `main` feeds production, so a red gate is never passed by `--no-verify`,
  `--force`, or a skipped or disabled check.
- **A refusal is not routed around.** Use the identity, credential, organisation, infrastructure
  and target authorised for the task; when one refuses, stop the dependent step and ask.
- **A failing account, API, credential, infrastructure or tool** is classified by evidence. Yours
  (something you started, a wrong path, id or variable): fix it and continue. Refused (401, 403,
  404, 409, 422, a missing credential): read the full error body and confirm account, credential
  and target with one read-only call; fix a setup that is yours. Unknown: at most three
  hypotheses, each tested once by the cheapest read-only probe. Anything else, a blocking
  transient failure (timeout, 5xx, 429) included, is parked: stop the dependent steps, finish the
  independent work and report the step, the exact error, what you tried and the one question you
  need answered.
- Before changing CI, a Zerops build (`zerops.yml`), a gate, a landing or a release, read the
  [pipeline rules](pipeline-rules.md).

## 6. Knowledge and secrets

- **Knowledge has one home.** Each `AGENTS.md` is its repository's one map of homes. State each
  fact once, in the fewest words that make it clear, and update its home in the same commit, with
  reasons and reversals in the commit message. Before adding or editing a document, a spec or an
  instruction file, read the [documentation rules](doc-rules.md).
- **Platform facts** come from the Zerops documentation or a live check, never from memory.
- **English** in code, comments, docs and commit messages.
- **The public repositories** (`mate`, `zcp`, `mate-loader`) never name a customer, organisation, project or
  person, an internal host or id, or a private repository's internals beyond a pointer to its
  documentation.
- **Credentials** are never printed, echoed, committed or pasted, and never read out of a file by a
  shell command. A process environment holds them too: list its variable names, never its values
  (`env`, `printenv`, `/proc/<pid>/environ`).
