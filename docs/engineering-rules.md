# Engineering rules

Zerops Mate is built in three repositories: `zeropsio/mate` (this one: the Mate server and the web
client), `zeropsio/zcp` (the container side) and the private `zeropsio/mate-hq` (HQ, the control
plane). These rules bind every change to any of them, by a person or by an agent. This file is
their only home: each repository's `AGENTS.md` points here and adds only its own map, commands and
traps. When a rule here or there fights the task, state the conflict and get a maintainer's word
before breaking it.

Another repository's file is written `zeropsio/<repo>:<path>`. Read it from your own checkout of
that repository, or from GitHub.

## 1. Architecture has one owner

- The conceptual architecture is `zeropsio/mate-hq:docs/architecture/`: which concepts exist and
  what they are called, which system owns each stored fact and each decision, where the trust
  boundaries run. HQ's wire is `zeropsio/mate-hq:spec/protocol.md`. The zcp↔Mate seam is
  `zeropsio/zcp:docs/spec-mate.md`; its §2.8 is the contract. Code follows these documents. A change
  that needs one of them to say something else changes the document first, in the same landing.
- Read the owning page before a change that adds or alters a domain concept, a stored fact (table,
  column, file, cache), a decision (who owns, who may act, role, membership, access), a credential,
  or a message between two systems.
- Without access to `zeropsio/mate-hq`, add none of those: say what the change needs and ask a
  maintainer. The public contracts in this repository and in the zcp spec cover everything else.
- A change that crosses a seam changes every repository on it: the owning spec first, then each
  side. A seam change that leaves one side on the old contract is unfinished.
  Land and release each step as a complete change on its own, starting with expand (the owner
  accepts the old and new contracts), then moving each consumer to the new contract, and ending
  with cut (the owner removes the old contract), with no release waiting on another repository's
  unreleased change.

## 2. One name, one owner, one source

**Correct by construction.** HQ, the Mate server and the web's logic are built so that an error
cannot happen, never so that it is detected or coped with: a check or a coping caller covers the
cases someone thought of, a construction covers all of them. Every rule in this section is a
pattern of this principle.

- A design starts from its invariants, the facts that must always hold. Each is held by one
  mechanism that makes breaking it impossible: a type or closed state set that cannot express the
  bad state, a database constraint, one writer, one transaction, an atomic rename, an idempotent
  step a crash can repeat.
- Concurrency and crashes are designed out, not arbitrated case by case: one writer per fact,
  requests serialised at their owner, every persisted state one the work resumes from. Where
  several instances run, one writer is an owner the database enforces (a constraint, a row lock in
  one transaction), never an in-process lock (`zeropsio/mate-hq:docs/architecture/multiple-instances.md`).
- A lifecycle's transition function is proven over its whole state space (every state, event and
  crash point) by a table or an exhaustive test, never by sampled scenarios.
- A patch for an edge case shows the construction is wrong: fix the construction and delete the
  patch.

**As simple as possible, but no simpler.** Every part, layer, dependency, process, state and
mechanism is a place where the system can fail. A design holds only what the problem needs to work
and be correct, each part as reliable as it can be: a part the problem does not need is a defect,
and a construction with fewer parts beats a guarded one with many. Correct by construction is
reached by removing what can fail, never by adding guards. The limits below on concepts and
interfaces and [the smallest thing that is correct](#3-the-change-itself) are this principle.

- **One name and one type per concept**, defined where its owner lives and in the vocabulary:
  `zeropsio/mate-hq:docs/architecture/vocabulary.md` for the system's concepts, this repository's
  [domain terms](internals/zerops/primer.md) and [runtime terms](internals/glossary.md) for the
  words its public contracts use. Where the HQ vocabulary and the domain terms both define a term,
  the HQ vocabulary decides and the domain term is corrected in the same change. Code, tests and
  docs use that name. A new concept lands with its vocabulary line in the same change. Add no
  concept that neither the task nor the existing code has; every new distinction needs evidence in
  a source.
- **One owner per fact.** Before storing anything, find who already owns that fact. A second table,
  column, file or cache for a fact that has an owner is a defect, in whichever system it sits.
  Readers go through the owner. A projection (below) is not a second owner: it holds keys, codes and times only.
- **One derivation per verdict.** A domain answer (an owner, a role, an access decision, the state
  of a change) is computed in one place; consumers read that answer and never recompute it. Its
  owner is the one function that answers it from the object's key and reads its own inputs; a
  formula that a caller feeds with inputs the caller picked is not an owner. Every fact a screen
  shows has such an owner; every surface reads it, and a check refuses a second derivation
  (d_5b9a9a4c).
- **One responsibility, nothing beyond it.** A function, action or component answers for what it
  does and for nothing outside it. What another part's action or a person's own choice leads to (a
  reload, a deploy, a restart, a press) is never prepared for, guarded against or recovered from in
  the parts it passes through. What must be true afterwards is guaranteed once, by the part that
  owns the action or the fact, or it is left to the person whose choice it is.
- **One pattern per kind of problem.** Each kind of problem is solved with the one established
  pattern named here, so a reader knows the shape before reading the code:
  - a thing with a lifecycle: one explicit state machine (a closed set of states, the allowed
    transitions, one writer per transition, proven whole as above), never a state implied by a
    mix of flags;
  - a role or access answer, or what a surface offers: one pure decision function over its
    inputs, tested on a table of literals; surfaces render its answer;
  - an asynchronous flow: events with typed receipts; a waiter waits on the receipt, never sleeps
    or polls;
  - a fact another part needs: read from its one owner on one data path, which names its need (the sentence that reads it), that owner, the trigger that starts it and its bound, each gesture's crossings counted in the repository's data-path ledger; a link event never triggers a read, and no copy is kept in sync;
  - shared database capacity: one pool per kind of waiter, chosen by the door that admits the work, with no pool choice at call sites;
  - a list across many owners that no owner's read answers at its scale: one projection, a read-only index of the owners' keys, codes and times, built only from the owners' reads and replaced whole per scope at the owners' recorded version; readers take its text from the owners, and no decision reads it;
  - a message between systems: a typed contract in its owning spec, tested on recordings;
  - a screen: a view of domain answers; no decision inside a component.
    A problem that fits none gets its pattern named here, in the same change, before its code.
- **One interface per replaceable source.** Every domain decision sits behind one interface in the
  domain's own terms, in one module; what answers it (an HQ record, the Zerops API, a Mate's own
  list) is one implementation chosen in one wiring place. The same holds for every part we do not
  own or may replace: the Zerops API, object storage, Git, a provider, the clock. No consumer
  imports a source directly. No interface where nothing is swapped or faked.

## 3. The change itself

- **Root cause first.** Name the cause, the invariant it broke and the single place that owns the
  fix; repair that owner and remove the patches callers grew around it. A UI defect is traced to
  the model or owner that let it happen and fixed there, never patched where it shows
  (d_5c7dbfb8).
- **A load, data or speed problem starts from need.** Ask which data exists for which need and
  why each step exists, delete the data and steps no need reads, and fix the cost where it
  arises. Spreading, batching or caching on top is no fix; a resend or diff mechanism exists only
  where data must live on both sides (d_3c67bc97, d_b94428da).
- **A design that cannot work by its nature stops.** When a source or credential the behaviour
  needs does not exist, say so and let a maintainer choose: provide what is missing, solve it
  another way, or drop the case. Never ship a mechanism that is right only sometimes.
- **Refuse at the door.** A state the product does not support is refused or normalised where it
  enters (it counts as absent, or the action is refused), never accepted and then handled
  downstream: each accepted unsupported state breeds edge cases in every part that meets it.
- **No borrowed duties.** A duty never moves onto a part, credential or person whose primary job
  it is not (for example any member's token proving a fact for an operation nobody started). Like a
  cache or a polling loop it is never automatic and never proposed as a solution; at most a
  maintainer is told it exists as a conscious last-resort hack. Where the source a behaviour needs
  is missing, it is a gap: the rule above.
- **The smallest thing that is correct.** Add a mechanism (abstraction, flag, cache, timer, retry layer) only for a current,
  concrete constraint and name it in one line of the commit message. Remove shallow wrappers
  that add caller knowledge. A fix uses the events and parts that already exist; a new part (a
  route, secret, trigger or deploy change) names its consequences and waits for a maintainer's
  yes (d_52e78132).
- **Delete, don't disable.** No commented-out code, no "just in case" flag, no shim. Stale code,
  docs and rules are deleted, never shortened, marked superseded or kept for reference: history is
  git.
- **Follow the chain, leave no orphans.** Removing or changing something cleans up every reference
  (variables, parameters, view data, imports, config keys) in the same change. Nothing written but
  never read, no uncalled function, no component without a live consumer: delete them in the same
  change, never polish them.
- **A refactoring has a plan and ends whole.** Replacing a wrong concept is the one change that may
  touch the components that grew around it. It starts from a written plan: the model that replaces
  them, every place on the old way found by search, the order of steps, each shipping complete with
  the product working, and what each step deletes. It ends when the search finds no place on the old
  way; a refactoring left half done is a defect. A change with no such plan touches only its own
  part.
- **No compatibility code for our own data and deployments.** No branch for old rows or old state,
  no backfill job, no code for old and new instances running side by side. When a change gives
  existing data a shape the new code does not accept, its description lists that data and the new
  shape; maintainers bring the data over by hand when the change goes live, stopping the service
  if they must. A seam between independently released parts keeps exactly the version rules its
  owning spec states, and no others.
- **Short, clear code in modules.** Code is split into modules with defined interfaces, so parallel
  changes do not collide; a very long file is split along its responsibilities. A shape the near future
  needs (storage, a private API) is left room for in the design, not built before it is needed.
- **Atomic commits.** Each compiles, runs and makes sense on its own. English, a conventional
  plain-language title, reasons and reversals in the body, no `Co-Authored-By` trailer.

## 4. Tests

Which suites run, and when, is each repository's own decision; its `AGENTS.md` says. What may
become a test, where it lives and how it is witnessed and removed is the same everywhere:
[testing rules](testing-rules.md), read before adding, changing, removing or running a test.
Every test, end-to-end journeys included, is fast and earns its place by catching a break of our
own code, never the behaviour of a technology we use; the suites together form one pipeline in which
each break is caught once, at the cheapest level that can see it. Catching breaks never slows the
pipeline: unit cases on recorded real facts, run in milliseconds, hold a change; live journeys run
after a release and hold nothing; no new blocking suite is added (d_49d930af).

## 5. Verify and deliver

- **Run the repository's gate** (its `AGENTS.md` names it) once, to the end, before pushing. The
  gate runs every check its required CI jobs run for the files the change touches, from one list of
  checks. `main` feeds production: a red gate is never passed by `--no-verify`, `--force`, or a
  skipped or disabled check.
- **Three layers of verification.** The author exercises the changed behaviour once at the end of
  the work and writes what was seen. The gate holds the whole change. Live journeys run after a
  release and nightly; their result holds nothing.
- **A refusal is not routed around.** Use the identity, credential, organisation, infrastructure
  and target authorised for the task. Stop the dependent step and ask.
- **Account, API, credential, infrastructure or tool failure.** Classify by evidence.
  - **A — yours** (something you started, or a wrong path, ID or variable): fix and continue.
  - **B — transient** (timeout, 5xx, 429, "at capacity", connection reset, DNS SERVFAIL): report
    a blocking failure as D.
  - **C — refused** (401/403, 404, 409, 422, "not found", "permission denied", missing credential):
    use the full error body and one read-only call to confirm the account, credential and target.
    If the setup is yours to fix use A, otherwise D.
  - **Unknown:** at most three distinct hypotheses, each tested once by the cheapest read-only probe.
  - **D — park:** stop the dependent steps, finish independent work and report
    `BLOCKED: <step> — <exact error> — <class> — tried: <hypotheses> — need: <one concrete
    question>`.

## 6. Knowledge and secrets

- **Knowledge has one home.** Each `AGENTS.md` is the repository's one map of homes. State each
  fact once in the fewest words that make it clear. Update its home in the same commit, with
  reasons and reversals in the commit message.
- **Repository instructions state procedures:** how to run, test, land and release. No warnings,
  retries or hand-holding prose (d_fea184d9).
- **A line is written outside code only when code and tests cannot say it and a named reader acts
  on it:** a contract between separately released parts; which system owns a fact or a decision,
  and why; a trust boundary; a term; a fact about a platform we do not own; steps a person
  performs; a rule that binds changes not yet written; a limit the system deliberately keeps; a
  flow's data paths, in a ledger that only shrinks. Never what one function, module or screen
  does (that is the code, or a test's sentence), and never a list the code or tests already hold.
- **A spec is the contract of one seam** between separately released parts, in the repository of
  the side that owns it. It holds only what the other side is built against: messages, values,
  refusals, version rules. It changes first, the sides follow, and recordings hold it. Behaviour
  of one side is that side's test sentences, never a spec line. A repository that owns no seam has
  no spec.
- **A document states what holds now.** No status, landing date, superseded row, former name,
  pinned revision as evidence, review reply, plan, research note or scratch file: history is git,
  plans are never committed, and there is no archive.
- **A document points to another repository's document, never to its code;** to its own code only
  by a path a check holds.
- **Platform facts** come from the Zerops documentation or a live check, never from memory.
- **English** in code, comments, docs and commit messages.
- **References work from any checkout.** Never a path that leaves the repository, a home directory
  or one machine's layout.
- **The public repositories** (`mate`, `zcp`) never name a customer, organisation, project or
  person, an internal host or id, or a private repository's internals beyond a pointer to its
  documentation.
- **Credentials** are never printed, echoed, committed or pasted, and never read out of a file by a
  shell command.

## 7. Pipelines work for everyone

Several people build Mate, each with their own workflow, and a Mate develops Mate inside Mate. A
repository's CI on GitHub, its Zerops build (`zerops.yml`), its landing and its release run the
same for every contributor: a person, an agent on a laptop, the board, or a Mate in its container.

- **No step assumes its runner.** No step needs a particular machine, path, secret store, tool,
  branch name or the board. A host's extra (a queue, a build pool, a RAM disk) is optional: without
  it the step runs the same.
- **What a contributor provides is written down.** Every environment variable, checkout, tool,
  repository secret or variable a step needs is named in the repository's docs at that step.
- **A build change is proven on every builder.** A change to a build or its settings passes in CI,
  on a laptop and on the hosted Zerops builder (a `zcli push` of an affected setup to a service of
  your own) before it lands.
