/** Holds, for whatever an agent's shell runs, the provider thread the agent works in. */
export const THREAD_VARIABLE = "MATE_THREAD";

/**
 * The conversation whose agent runs a program with this `env`: its thread's name without the
 * generation `providerThreadOf` (engine/pump/TurnPump.ts) ends it with. The agent's own session
 * where nothing names a thread.
 */
export const conversationIn = (
  env: Readonly<Record<string, string | undefined>>,
): string | undefined =>
  env[THREAD_VARIABLE]?.replace(/\/s\/\d+$/u, "") ??
  env["CLAUDE_CODE_SESSION_ID"] ??
  env["CODEX_THREAD_ID"];
