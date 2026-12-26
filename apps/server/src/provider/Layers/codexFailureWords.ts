import type * as EffectCodexSchema from "effect-codex-app-server/schema";

type CodexTurnError = Pick<
  EffectCodexSchema.V2ErrorNotification["error"],
  "message" | "codexErrorInfo"
>;

/**
 * Codex's failure for the person, in its own words but for `serverOverloaded`:
 * "Selected model is at capacity. Please try a different model." left a person
 * asking "What?" (2026-10-28). While Codex still retries by itself, the words
 * ask nobody to act.
 */
export const codexFailureWords = (
  error: CodexTurnError | null | undefined,
  willRetry: boolean,
): string | undefined => {
  if (error?.codexErrorInfo !== "serverOverloaded") return error?.message;
  return willRetry
    ? "Codex is at capacity right now. It keeps trying by itself; you don't have to do anything."
    : "Codex is at capacity right now. Try again in a minute: send a message to pick up where it left off.";
};
