/**
 * agentProjectToken: whether an agent this server starts runs on the project's own token, read from
 * the environment its process is handed. The platform's flag (`ZCP_AGENT_TOKEN_<SUFFIX>`) says only
 * that somebody set a token: it can stay when the token is gone, empty, or changed after this
 * server started, and the CLI then runs on the person's credential file instead.
 *
 * @module agentProjectToken
 */
import type { ZeropsAgentId } from "@t3tools/contracts";

/**
 * What Claude Code signs in with before it opens its credential file. It skips a blank one, and
 * never falls back to the file where the service refuses a set one (checked on 2.1.354).
 */
const CLAUDE_TOKEN_VARIABLES = [
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_API_KEY",
] as const;

/**
 * Codex's app-server reads only its own sign-in (checked: an `OPENAI_API_KEY` in its environment
 * leaves it signed out), as do Antigravity and Grok Build: no variable gives them a token.
 */
export const runsOnProjectToken = (
  agentId: ZeropsAgentId,
  environment: Readonly<Record<string, string | undefined>>,
): boolean =>
  agentId === "claude-code" &&
  CLAUDE_TOKEN_VARIABLES.some((name) => (environment[name] ?? "").trim() !== "");
