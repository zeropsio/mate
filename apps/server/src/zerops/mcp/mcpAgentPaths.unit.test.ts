import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ServerSettings } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { resolveMcpAgentPaths } from "./mcpAgentPaths.ts";

const decodeSettings = Schema.decodeUnknownSync(ServerSettings);

const pathsOf = (settings: unknown) =>
  resolveMcpAgentPaths({
    homeDir: "/home/mate",
    cwd: "/work",
    env: {},
    settings: decodeSettings(settings),
  }).pipe(Effect.provide(NodeServices.layer));

// witness: apps/server/src/provider/Layers/ProviderInstanceRegistryHydration.ts | { ...settings.providerInstances } → {}
it.effect(
  "MCPP-HOMES: MCP lists and edits the servers of the homes the agents run in, as the provider registry derives them: every configured instance's home, and each driver's own home while nobody changed its default instance; breaks: with a custom default home the old home's same-named server shows first and Remove edits a home no agent runs in",
  () =>
    Effect.gen(function* () {
      const configured = yield* pathsOf({
        providerInstances: {
          claudeAgent: { driver: "claudeAgent", config: { homePath: "/work/claude" } },
          claude_two: { driver: "claudeAgent", config: { homePath: "/two/claude" } },
          codex: { driver: "codex", config: { homePath: "/work/codex" } },
        },
      });
      const untouched = yield* pathsOf({});
      expect({
        configured: [configured.claudeConfigs, configured.codexConfigs],
        untouched: [untouched.claudeConfigs, untouched.codexConfigs],
      }).toEqual({
        configured: [
          ["/work/claude/.claude.json", "/two/claude/.claude.json"],
          ["/work/codex/config.toml"],
        ],
        untouched: [["/home/mate/.claude.json"], ["/home/mate/.codex/config.toml"]],
      });
    }),
);
