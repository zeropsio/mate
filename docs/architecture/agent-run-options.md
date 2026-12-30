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
- **Mate's instructions** are the system prompt a Claude process starts with. A resumed session
  keeps the prompt it began with until it compacts, which composes it again from the running
  process's instructions. A session that holds other instructions than the current ones (a release
  changed them, a persona switched) gets the current ones once, leading its next message
  (`apps/server/src/resumedInstructions.ts`). Each resend therefore means the current text differs
  from what the session holds.
- **What an agent hears in every request is said in one place.** Zerops and the code are zcp's to
  tell, in the rules file it writes into the project. The person and the app are Mate's
  (`PERSON_INSTRUCTIONS` in `apps/server/src/provider/RuntimeInstructions.ts`), after how the
  agent writes, which a crewmate hears too. A rule about one tool stands in that tool's description.
- **A crew's rules are not in that text.** `crew_card`, in every request, answers with the form of
  the card that proposes a crew or its next run, by how the Mate's crews stand at that call, and
  with what a start would be refused for now, as the press would judge it. How a Mate steers a crew stands in the crew's tools, which the conversation gets with the Mate's first
  crew; what it may do in a crewmate's copy stands in the message that brings the crewmate's ask.
  So a crew that begins changes no instructions: the prompt cache holds, and the running Claude
  session is closed once, at rest, to take the tools.

## Context size and compaction

- **What a long context costs.** A warm request's time does not grow with its context: on Opus
  and Haiku, the median time to the first answer block stayed at 1.4 to 1.6 s from 25,000 to
  400,000 tokens, and a cold prompt cache added about 0.5 s, once. What grows is price and plan
  usage: every request reads the whole context, cached at a tenth of the input price or less, and
  the first request after the cache expired writes it again at twice the input price (Claude Code
  in a Mate writes the one-hour cache; the cached share of input stayed at 98 % for gaps up to 60
  minutes and fell to a third after 70). Compacting itself costs about 120,000 input-equivalent
  tokens (a summary of about 16,000 output tokens and the new context written), so on a cold
  200,000-token context it pays back only after seven or more further requests. Compaction is a
  cost and focus decision, never a speed one.
- **The compaction point has one owner: the Mate's setting.** It is the Claude setting
  `autoCompactWindow` ("Auto-compact after" in Settings → Coding agents; empty is 400,000), held in
  the Mate's `settings.json` and so shared by everyone on that Mate, crewmates included; a crew that
  names a `context` for a member in `crew.yaml` sets that member's instead. Either is capped by the chosen model window in `resolveClaudeRunWindows`. Claude Code
  compacts at that window less 33,000 tokens; the adapter sends that point as
  `autoCompactThreshold` with every Claude usage reading (`claudeAutoCompactThreshold`).
- **Near the point** means at least three quarters of it (`nearCompactionPoint` in
  `packages/shared/src/contextCompaction.ts`; 275,250 tokens at the default). The engine's
  compaction between turns and the offer below both read that rule and hold no number of their
  own; a reading without a point is never near, and Claude compacts by itself.
- **The engine compacts between turns** when a Claude turn ends near the point: one maintenance
  `/compact` run goes before the next ask. A crewmate's conversation is left to its crew, which
  rotates it after a number of compactions, and to Claude's own compaction at the point.
- **The offer to summarise a resumed conversation** is made only when compaction is near anyway
  and cheapest now: the cache has expired (the latest reading is more than 70 minutes old) and the
  reading is near the point. It is the Context pie's dot and the Summarise action in its popover,
  and its words name cost and loss (the next message reads every token again at full price; a
  summary costs less from there on but may drop details), never speed.
- **One mechanism.** Claude Code's own `resume_return` dialog is not declared in
  `supportedDialogKinds`: the web offer is the only one.
- **The meter** shows where compaction happens ("Mate compacts from" three quarters of the point,
  "Claude compacts at" the point; a crewmate's conversation shows only the point) and, for a
  Claude conversation, opens the provider's settings to change it; a crew conversation names
  `crew.yaml` instead. A compaction whose size the adapter could not read leaves no reading: the
  run ends with `context: null` and the meter waits for the next one rather than showing the size
  before the compaction.

## Claude Code facts this relies on (CLI 2.1.346, SDK 0.3.276)

- Auto-compaction fires at `autoCompactWindow` less 33,000 tokens (200,000 → 167,000, 400,000 →
  367,000, read from `getContextUsage().autoCompactThreshold`), whatever window the model id names.
- `applyFlagSettings({ autoCompactWindow })` does not change a running session's threshold.
- `getContextUsage({ detail: "summary" })` answers in milliseconds without a model request; right
  after a manual compaction of a Haiku session it said 18,018 tokens where `post_tokens` said
  5,363 and the next request carried 20,614; right after an automatic compaction in the middle of a
  turn it said 17,855 where the next request carried 19,754 (Haiku, window 100,000).
- A resumed session keeps the system prompt it started with, even when resumed with another.
