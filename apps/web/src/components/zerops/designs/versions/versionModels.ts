/**
 * Which models the coding agent behind the composer can start a subagent on, by its driver: what a
 * version's choice offers. Claude's Agent tool takes `model: "sonnet" | "opus" | "haiku" | "fable"`
 * (claude-agent-sdk `sdk-tools.d.ts`); Codex's subagent call carries its own `model`
 * (`collabAgentToolCall.model` in its app-server schema), one of the models it lists. OpenCode
 * starts a configured agent, whose model is that agent's; Antigravity, Grok and Cursor name none.
 */

/** A model a version can be drawn on: what the ask names, and its name for the person. */
export interface SubagentModel {
  readonly id: string;
  readonly name: string;
}

const CLAUDE_SUBAGENT_MODELS: ReadonlyArray<SubagentModel> = [
  { id: "opus", name: "Opus" },
  { id: "sonnet", name: "Sonnet" },
  { id: "haiku", name: "Haiku" },
  { id: "fable", name: "Fable" },
];

/** null: the agent cannot pick a subagent's model, so no version offers one. */
export function subagentModelsOf(
  driver: string | null,
  listed: ReadonlyArray<{
    readonly slug: string;
    readonly name: string;
    readonly isLegacy?: boolean | undefined;
  }>,
): ReadonlyArray<SubagentModel> | null {
  if (driver === "claudeAgent") return CLAUDE_SUBAGENT_MODELS;
  if (driver === "codex") {
    const models = listed.filter((model) => model.isLegacy !== true);
    return models.length === 0
      ? null
      : models.map((model) => ({ id: model.slug, name: model.name }));
  }
  return null;
}
