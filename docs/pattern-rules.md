# Pattern rules

Part of the [engineering rules](engineering-rules.md) (§2) for `zeropsio/mate`, `zeropsio/zcp` and
`zeropsio/mate-hq`. Each kind of problem is solved with the one established pattern named here, so
a reader knows the shape before reading the code. Read the entry before building one of its kind.
A problem that fits none gets its pattern named here, in the same change, before its code.

- **A thing with a lifecycle:** one explicit state machine (a closed set of states, the allowed
  transitions, one writer per transition), never a state implied by a mix of flags. Its transition
  function is proven over its whole state space (every state, event and crash point) by a table or
  an exhaustive test, never by sampled scenarios.
- **A role or access answer, or what a surface offers:** one pure decision function over its
  inputs, tested on a table of literals; surfaces render its answer.
- **An asynchronous flow:** events with typed receipts; a waiter waits on the receipt, never
  sleeps or polls.
- **A fact another part needs:** read from its one owner on one data path, which names its need
  (the sentence that reads it), that owner, the trigger that starts it and its bound, each
  gesture's crossings counted in the repository's data-path ledger; a link event never triggers a
  read, and no copy is kept in sync.
- **A read across a boundary:** three outcomes, the value, absent (the sender said none) and
  unreadable. Unreadable is refused where it enters, the last accepted value stays and the refusal
  is logged; it never becomes 0, null or "none".
- **Shared database capacity:** one pool per kind of waiter, chosen by the door that admits the
  work, with no pool choice at call sites.
- **A list across many owners that no owner's read answers at its scale:** one projection, a
  read-only index of the owners' keys, codes and times, built only from the owners' reads and
  replaced whole per scope at the owners' recorded version; readers take its text from the owners,
  and no decision reads it. A projection is not a second owner.
- **A message between systems:** a typed contract in its owning spec, tested on recordings
  ([seam rules](seam-rules.md)).
- **A screen:** a view of domain answers; no decision inside a component.
