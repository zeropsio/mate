# Shared runtime terms

Clients send typed WebSocket requests. The [conversation engine](zerops/engine.md) turns them into
commands, its pure decider decides what each one changes, provider evidence enters through its
bridge, and work outside the decider runs as effects. The project rows and the retired V1 thread
tables are read by the shell snapshot only; a project row is written directly, at startup. What an agent changed in a workspace is read from git itself:
the working tree and the branch's commits not yet on main. Nothing per turn is stored.

- **Server environment**: One running mate server and the machine, filesystem, provider credentials
  and state it owns. Distinct from an application's environment in the
  [domain glossary](zerops/primer.md).
- **Mate home**: The server's base data directory. Runtime state lives below its `userdata`
  directory; internal names keep `.t3` and `T3CODE_HOME`.

- **Project**: An environment-local workspace record rooted at a directory.
- **Workspace root**: A project’s root filesystem path.
- **Worktree**: An isolated Git working tree.
- **Thread**: A durable conversation and workspace history within a project.
- **Turn**: One user-to-agent work cycle within a thread.
- **Activity**: A non-message item in a thread’s history.
- **Orchestration**: The domain that turns commands and runtime evidence into durable state.
- **Command**: A typed request to change domain state.
- **Domain event**: A persisted fact that something happened.
- **Decider**: Pure logic that derives events from a command and current state.
- **Projection**: A read view derived from authoritative facts.
- **Read model**: A materialized view of domain state.
- **Receipt**: A typed record of an operation’s outcome or an async milestone.
- **Underway**: One piece of work an owner records as running on an object (an HQ operation, a Zerops
  process), in one closed set of display states every surface reads.
- **Quiesced**: All relevant follow-up work has settled.
- **Provider**: The agent runtime that performs work.
- **Session**: A live provider runtime attached to a thread.
- **Runtime mode**: The safety and access policy for a session.
- **Interaction mode**: The agent’s style of interaction.
- **Access ended**: A person's connection to the Mate closed for a reason of authority: their HQ
  session ended, their role on the Mate's project changed, or they are no longer open. Their next
  ticket admits them at the role they hold then.
- **Snapshot**: A point-in-time view of state.
- **Model manifest**: Provider-owned model catalogue metadata.

Application and platform terms live in the [domain glossary](zerops/primer.md).
