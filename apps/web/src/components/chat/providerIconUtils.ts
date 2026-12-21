import { PROVIDER_DISPLAY_NAMES, ProviderDriverKind } from "@t3tools/contracts";
import { AntigravityIcon, ClaudeAI, GrokIcon, Icon, OpenAI, OpenCodeIcon } from "../Icons";

export const PROVIDER_ICON_BY_PROVIDER: Partial<Record<ProviderDriverKind, Icon>> = {
  [ProviderDriverKind.make("codex")]: OpenAI,
  [ProviderDriverKind.make("claudeAgent")]: ClaudeAI,
  [ProviderDriverKind.make("opencode")]: OpenCodeIcon,
  [ProviderDriverKind.make("grok")]: GrokIcon,
  [ProviderDriverKind.make("antigravity")]: AntigravityIcon,
};

export type ModelEsque = {
  slug: string;
  name: string;
  shortName?: string | undefined;
  description?: string | undefined;
  subProvider?: string | undefined;
  aliases?: ReadonlyArray<string> | undefined;
  isDefault?: boolean | undefined;
  badge?: "new" | undefined;
  isLegacy?: boolean | undefined;
  isUnavailable?: boolean | undefined;
  textOnly?: boolean | undefined;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripLeadingQualifier(value: string, qualifier: string | null | undefined): string {
  const trimmedQualifier = qualifier?.trim();
  if (!trimmedQualifier) {
    return value;
  }

  const pattern = new RegExp(`^${escapeRegExp(trimmedQualifier)}(?:\\s*[.:/-]\\s*|\\s+)`, "iu");
  return value.replace(pattern, "").trim() || value;
}

export function getDisplayModelName(
  model: ModelEsque,
  options?: { preferShortName?: boolean },
): string {
  const name = options?.preferShortName && model.shortName ? model.shortName : model.name;
  return stripLeadingQualifier(name, model.subProvider);
}

export function getTriggerDisplayModelName(model: ModelEsque): string {
  return getDisplayModelName(model, { preferShortName: true });
}

export function getTriggerDisplayModelLabel(model: ModelEsque): string {
  return getTriggerDisplayModelName(model);
}

/**
 * "Claude Sonnet 5" beside Claude's mark reads "Sonnet 5": what remains is a model's own name and
 * its version. A name the agent's word is all of, whose rest is only a version ("Grok 4"), or
 * whose rest has no version ("Grok Build", the agent's own product) stays whole: a bare number
 * names no model, and "Build" alone names nothing.
 */
export function withoutAgentName(modelName: string, provider: ProviderDriverKind): string {
  const agent = PROVIDER_DISPLAY_NAMES[provider];
  if (agent === undefined) return modelName;
  const prefix = `${agent} `;
  if (!modelName.toLowerCase().startsWith(prefix.toLowerCase())) return modelName;
  const rest = modelName.slice(prefix.length).trim();
  return /\s\d/u.test(rest) ? rest : modelName;
}
