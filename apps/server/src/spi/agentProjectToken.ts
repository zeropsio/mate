/**
 * agentProjectToken: whether an agent this server starts runs on the project's own token, read from
 * the environment its process is handed. The platform's flag (`ZCP_AGENT_TOKEN_<SUFFIX>`) says only
 * that somebody set a token: it can stay when the token is gone, empty, or changed after this
 * server started, and the CLI then runs on the person's credential file instead.
 *
 * @module agentProjectToken
 */
import type { ZeropsAgentId } from "@t3tools/contracts";

import { CLAUDE_TOKEN_VARIABLES } from "../provider/ProviderInstanceEnvironment.ts";

export {
  CLAUDE_TOKEN_VARIABLES,
  instanceProcessEnvironment,
  NO_CLAUDE_TOKEN,
} from "../provider/ProviderInstanceEnvironment.ts";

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
