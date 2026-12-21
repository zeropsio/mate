/**
 * Where each agent Mate runs keeps its MCP config on this machine, resolved
 * the way its driver resolves its home (`spi/driverHomes.ts`) for each instance
 * the provider registry runs (`runningInstanceConfigs`): every Claude
 * home (`homePath`, else `CLAUDE_CONFIG_DIR`, else `~`), every Codex home
 * (`homePath`, else `CODEX_HOME`, else `~/.codex`; a login's shadow home links
 * to its shared one); Grok Build, Antigravity and OpenCode each keep one.
 *
 * @module mcpAgentPaths
 */
import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  type ProviderInstanceConfig,
  type ServerSettings,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

import {
  claudeHomePath,
  codexHomeLayout,
  providerInstanceEnvironment,
  runningInstanceConfigs,
} from "../../spi/driverHomes.ts";
import type { McpAgentPaths } from "./mcpAgents.ts";

const CLAUDE = ProviderDriverKind.make("claudeAgent");
const CODEX = ProviderDriverKind.make("codex");

type Env = Readonly<Record<string, string | undefined>>;

const configString = (config: unknown, field: string): string => {
  if (typeof config !== "object" || config === null) return "";
  const value = (config as Record<string, unknown>)[field];
  return typeof value === "string" ? value.trim() : "";
};

const trimSlash = (value: string): string => (value.length > 1 ? value.replace(/\/+$/, "") : value);

const unique = (values: ReadonlyArray<string>): string[] => [...new Set(values)];

/** The paths that need no home resolution, around the resolved ones. */
function mcpAgentPaths(input: {
  readonly homeDir: string;
  readonly cwd: string;
  readonly env: Env;
  readonly claudeConfigs: ReadonlyArray<string>;
  readonly codexConfigs: ReadonlyArray<string>;
}): McpAgentPaths {
  const { homeDir, env } = input;
  const grokHome = env["GROK_HOME"]?.trim() || `${homeDir}/.grok`;
  const configHome = env["XDG_CONFIG_HOME"]?.trim() || `${homeDir}/.config`;
  return {
    cwd: trimSlash(input.cwd),
    claudeConfigs: unique(input.claudeConfigs),
    codexConfigs: unique(input.codexConfigs),
    grokConfig: `${trimSlash(grokHome)}/config.toml`,
    antigravityConfig: `${homeDir}/.gemini/config/mcp_config.json`,
    openCodeConfig: `${trimSlash(configHome)}/opencode/opencode.json`,
  };
}

export const resolveMcpAgentPaths = Effect.fn("resolveMcpAgentPaths")(function* (input: {
  readonly homeDir: string;
  readonly cwd: string;
  readonly env: Env;
  readonly settings: Pick<ServerSettings, "providers" | "providerInstances">;
}) {
  // The homes the agents run in, as the provider registry derives them: an explicit default
  // instance replaces its legacy mirror, so a home no agent runs in is never listed or edited.
  const instances = runningInstanceConfigs(input.settings, [CLAUDE, CODEX]);
  const path = yield* Path.Path;
  const { homeDir } = input;
  const env = input.env as NodeJS.ProcessEnv;
  const instancesOf = (driver: string): ReadonlyArray<ProviderInstanceConfig> =>
    Object.values(instances).filter((instance) => instance.driver === driver);
  const instanceEnv = (instance: ProviderInstanceConfig) =>
    providerInstanceEnvironment(instance.environment, env);

  // Claude: `$CLAUDE_CONFIG_DIR/.claude.json` for a home, `~/.claude.json` without one.
  const claudeConfigs: string[] = [];
  for (const instance of instancesOf(CLAUDE)) {
    const configured =
      configString(instance.config, "homePath") ||
      instanceEnv(instance)["CLAUDE_CONFIG_DIR"]?.trim() ||
      "";
    claudeConfigs.push(
      configured.length === 0
        ? path.join(homeDir, ".claude.json")
        : path.join(yield* claudeHomePath({ homePath: configured }), ".claude.json"),
    );
  }

  // Codex: the shared home's `config.toml`, which a login's shadow home links to.
  const codexConfigs: string[] = [];
  for (const instance of instancesOf(CODEX)) {
    const homePath = configString(instance.config, "homePath");
    const layout = yield* codexHomeLayout({
      ...DEFAULT_SERVER_SETTINGS.providers.codex,
      // Without a home of its own Codex keeps `~/.codex`: this Mate's home, never the process's.
      homePath: homePath || path.join(homeDir, ".codex"),
      shadowHomePath: configString(instance.config, "shadowHomePath"),
    });
    const inherited = instanceEnv(instance)["CODEX_HOME"]?.trim() ?? "";
    // Without a home of its own the driver leaves CODEX_HOME as the server inherited it.
    const home =
      layout.mode === "direct" && homePath.length === 0 && inherited.length > 0
        ? path.resolve(inherited)
        : layout.sharedHomePath;
    codexConfigs.push(path.join(home, "config.toml"));
  }

  return mcpAgentPaths({
    homeDir,
    cwd: input.cwd,
    env: input.env,
    claudeConfigs,
    codexConfigs,
  });
});
