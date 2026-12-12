# Agent run options

What a person picks in the composer for a Mate's agent (model, effort, context window) is what the
agent runs with, and the context meter is drawn from the same answer. This page says who owns
each option on its way to the agent, and the Claude Code facts that path relies on.

## Owners

- **Model, effort and window** are the conversation's `ModelSelection`. A change of model or of
  any option a driver does not take in session opens a new session (`misfit` in
  `apps/server/src/engine/domain/decide.sessions.ts`); Claude takes only `effort` in session,
  through `applyFlagSettings`, Codex takes reasoning effort, service tier and fast mode.
- **A Claude run's windows** have one owner, `resolveClaudeRunWindows`
  (`apps/server/src/provider/ClaudeModelCatalog.ts`): the chosen window from the catalog
  (`contextWindowTokens`, which also picks the model id's suffix) and the compaction window, the
  Claude setting `autoCompactWindow` (400,000 when empty) but never above the chosen window. The
  session's `settings.autoCompactWindow` and the meter's `maxTokens` and `autoCompactWindow` all
  read it, so the meter's 100% is never short of where the agent compacts. A crewmate's compaction
  window is its profile's `contextWindow`.
- **Codex** receives the chosen window as `model_context_window` and compacts by its own rule; a
  crewmate's profile sets `model_auto_compact_token_limit`.
- **The meter's numerator** is the input of the latest request. Right after a Claude compaction it
  is the count Claude Code holds (`getContextUsage`, detail `summary`), because `post_tokens`
  leaves out the system prompt and tools the next request carries.
- **Mate's instructions** are the system prompt a Claude session starts with. A session that holds
  other instructions than the current ones (a release changed them, a persona switched, or a
  compaction folded away the copy its earlier message carried) gets the current ones once, leading
  its next message (`apps/server/src/resumedInstructions.ts`). Each resend therefore means the
  current text differs from the session's system prompt.

## Claude Code facts this relies on (CLI 2.1.346, SDK 0.3.276)

- Auto-compaction fires at `autoCompactWindow` less 33,000 tokens (200,000 → 167,000, 400,000 →
  367,000, read from `getContextUsage().autoCompactThreshold`), whatever window the model id names.
- `applyFlagSettings({ autoCompactWindow })` does not change a running session's threshold.
- `getContextUsage({ detail: "summary" })` answers in milliseconds without a model request; right
  after a manual compaction of a Haiku session it said 18,018 tokens where `post_tokens` said
  5,363 and the next request carried 20,614; right after an automatic compaction in the middle of a
  turn it said 17,855 where the next request carried 19,754 (Haiku, window 100,000).
- A resumed session keeps the system prompt it started with, even when resumed with another.
