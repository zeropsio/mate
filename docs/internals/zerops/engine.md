# Conversation engine terms and rules

The engine owns a Mate's conversation record and work. Product-wide meanings of Mate, crew and
login live in the [primer](primer.md); runtime vocabulary lives in the [glossary](../glossary.md).

## Terms

- A **conversation** is an agent's durable record, including messages waiting to run.
- A **session** is that agent's context inside one provider. A conversation can span sessions.
- A **brief** is what an agent taking a started conversation over is told of its record before
  its first message there. It carries conversation text and tool names. The previous agent's
  session and tool arguments stay with the previous agent's record.
- A **run** is one unit of work, with a trigger, a principal and an evidence-backed outcome.
  A continuation can join an earlier run. Unresponsiveness is a mark, not an outcome.
- An **item** is a typed entry in the conversation record.
- A **request** is an approval, question or other answer owed by a person.
- An **effect** is recorded work outside the pure engine: a send, interruption, session change,
  admission or crew step.
- A **wake** is scheduled work with an owner and an admission guard.
- An **owner** writes one stream of the log: a conversation, or a Mate's crew (`crew/main`). Every
  kind has the same machinery: one writer, the receipt, the outbox, wakes, boot recovery. The crew
  reaches a conversation only by command and reads it only through its gapless log.

## Rules

One writer orders each conversation's inputs. Independent conversations must not wait on one
another's provider. Commit receipts, events, projections and queued effects together. Record an
outside action before executing it; reconcile uncertain work by its identity rather than blindly
repeating it. A receipt lives as long as its sender can tell its command again: the boot deletes
the receipts of commands that only a sender living in the previous process could tell.

Every run names its principal. A run whose principal is the crew, or any run in a crewmate's
conversation, is the crew's to carry on: the engine arms no continuation, usage resume or
lost-work turn for it. Server sequences order the record; client clocks are for display.
Only evidence ends work. A timer may schedule observation or mark unresponsiveness, but cannot
settle an outcome. Store the context given to the agent without storing vault secrets.

The inventory sent to HQ takes its live writers from the engine's runs and the crew's copy and task observations.

- The conversation owns its set of bound leases and records which task acquired each one. The
  `where` preface for each eligible run sends zcp every bound alias. Archiving asks zcp to release
  each exact holding by alias and acquisition timestamp. Refusals and failures keep that holding
  bound. A continuation carries the task into its next run. HQ owns the link between a task and its
  Draft based on the task zcp sends in the open.

The provider bridge translates runtime evidence into engine terms. Missing provider evidence
stays unknown. New wire members require forward-compatible readers and an explicit protocol
compatibility boundary.

The crew owns the record of what its lead landed. Its end receipt names one Draft per integration
host once each branch head contains the piece's landings on that host. The Mate's conversation
uses those hosts, branches and heads to describe the Drafts through zcp. HQ owns each Draft's
standing and the author's Accept.
