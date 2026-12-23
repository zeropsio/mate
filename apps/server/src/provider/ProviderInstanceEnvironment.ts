import type { ProviderInstanceEnvironment } from "@t3tools/contracts";

import { expandHomePath } from "../pathExpansion.ts";

export function mergeProviderInstanceEnvironment(
  environment: ProviderInstanceEnvironment | undefined,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  if (!environment || environment.length === 0) {
    return baseEnv;
  }

  const next: NodeJS.ProcessEnv = { ...baseEnv };
  for (const variable of environment) {
    // Child processes do not apply shell expansion to environment values.
    next[variable.name] =
      variable.name === "CODEX_HOME" || variable.name === "CLAUDE_CONFIG_DIR"
        ? expandHomePath(variable.value)
        : variable.value;
  }
  return next;
}

/**
 * What Claude Code signs in with before it opens its credential file. It skips a blank one, and
 * never falls back to the file where the service refuses a set one (checked on 2.1.354).
 */
export const CLAUDE_TOKEN_VARIABLES = [
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_API_KEY",
] as const;

/** Laid over a base environment, it leaves Claude Code no inherited token: only its home's sign-in. */
export const NO_CLAUDE_TOKEN: Readonly<Record<string, string>> = Object.fromEntries(
  CLAUDE_TOKEN_VARIABLES.map((name) => [name, ""]),
);

/** A Claude login beyond the default one, by its id (`zeropsLoginIds.ts` makes and reads them). */
const OWN_CLAUDE_LOGIN = /^claudeAgent-/;

/**
 * The environment an instance's process is started with, and so the one its token is read from: the
 * server's own with the instance's Settings rows laid over it, a blank row included. A Claude login
 * beyond the default is admitted on its own sign-in or key, so it inherits no token of the project's.
 */
export const instanceProcessEnvironment = (
  instanceId: string,
  rows: ProviderInstanceEnvironment | undefined,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv =>
  mergeProviderInstanceEnvironment(
    rows,
    OWN_CLAUDE_LOGIN.test(instanceId) ? { ...baseEnv, ...NO_CLAUDE_TOKEN } : baseEnv,
  );
