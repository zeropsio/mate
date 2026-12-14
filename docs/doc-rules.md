# Documentation rules

Part of the [engineering rules](engineering-rules.md) (§6) for `zeropsio/mate`, `zeropsio/zcp`,
`zeropsio/mate-loader` and `zeropsio/mate-hq`. Read this file before adding or editing a document, a spec, an `AGENTS.md` or
another instruction file.

- **A line is written outside code only when code and tests cannot say it and a named reader acts
  on it:** a contract between separately released parts; which system owns a fact or a decision,
  and why; a trust boundary; a term; a fact about a platform we do not own; steps a person
  performs; a rule that binds changes not yet written; a limit the system deliberately keeps; a
  flow's data paths, in a ledger that only shrinks. Never what one function, module or screen
  does (that is the code, or a test's sentence), and never a list the code or tests already hold.
- **A document states what holds now.** No status, landing date, superseded row, former name,
  pinned revision as evidence, review reply, plan, research note or scratch file: history is git,
  plans are never committed, and there is no archive.
- **Rule text carries its reason and its scope,** never a decision id, a date or a person's name:
  the reason lets a reader apply the rule to a case it does not name, and who decided it when is
  history, which is git.
- **A document points to another repository's document, never to its code;** to its own code only
  by a path a check holds.
- **References work from any checkout.** Never a path that leaves the repository, a home directory
  or one machine's layout.
- **A spec** holds one seam's contract and nothing else; the [seam rules](seam-rules.md) say what
  that is.
- **Repository instructions state procedures:** how to run, test, land and release. No warnings,
  retries or hand-holding prose.
- **An instruction file is read by every agent on every task,** so each of its lines costs every
  change. `AGENTS.md` and the engineering rules hold only what applies to every change and cannot
  be read from the code: commands, the map of homes, the rules and traps of the whole repository.
  A rule for one kind of change lives in its own document, and the always-read file names it in
  one line that says when to read it. What a person does once (setup, an account, a release)
  lives in the README, the contributing guide or a runbook.
