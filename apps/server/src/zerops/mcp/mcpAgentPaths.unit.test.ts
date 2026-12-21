import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ServerSettings } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { foldLegacyProviderSettings } from "../../serverSettings.ts";
import { resolveMcpAgentPaths } from "./mcpAgentPaths.ts";

const decodeSettings = Schema.decodeUnknownSync(ServerSettings);

const pathsOf = (settings: unknown) =>
  resolveMcpAgentPaths({
    homeDir: "/home/mate",
    cwd: "/work",
    env: {},
    settings: decodeSettings(settings),
  }).pipe(Effect.provide(NodeServices.layer));

// witness: apps/server/src/provider/Layers/ProviderInstanceRegistryHydration.ts | if (instanceId in merged) { → if (false) {
it.effect(
  "MCPP-HOMES: MCP lists and edits the servers of the homes the agents run in, as the provider registry derives them: a default instance in its slot replaces the legacy home, which counts only where no instance holds the slot, and every other instance's home follows; breaks: with a custom default home the old home's same-named server shows first and Remove edits a home no agent runs in",
  () =>
    Effect.gen(function* () {
      const legacy = {
        claudeAgent: { homePath: "/legacy/claude" },
        codex: { homePath: "/legacy/codex" },
      };
      const configured = yield* pathsOf({
        providers: legacy,
        providerInstances: {
          claudeAgent: { driver: "claudeAgent", config: { homePath: "/work/claude" } },
          claude_two: { driver: "claudeAgent", config: { homePath: "/two/claude" } },
          codex: { driver: "codex", config: { homePath: "/work/codex" } },
        },
      });
      const legacyOnly = yield* pathsOf({ providers: legacy });
      expect({
        configured: [configured.claudeConfigs, configured.codexConfigs],
        legacyOnly: [legacyOnly.claudeConfigs, legacyOnly.codexConfigs],
      }).toEqual({
        configured: [
          ["/work/claude/.claude.json", "/two/claude/.claude.json"],
          ["/work/codex/config.toml"],
        ],
        legacyOnly: [["/legacy/claude/.claude.json"], ["/legacy/codex/config.toml"]],
      });
    }),
);

// witness: apps/server/src/serverSettings.ts | if (providerInstances[slot] === undefined) → if (true)
it("MCPP-LEGACYFOLD: A driver's changed legacy settings become its default instance where none holds the slot and return to their default, an instance already in the slot is kept as it is, and legacy settings at their default stay; breaks: a Mate's old settings file keeps two owners of one agent's home, or folding them overwrites the instance the person configured", () => {
  const folded = foldLegacyProviderSettings(
    decodeSettings({
      providers: {
        claudeAgent: { homePath: "/legacy/claude" },
        codex: { homePath: "/legacy/codex" },
      },
      providerInstances: { codex: { driver: "codex", config: { homePath: "/work/codex" } } },
    }),
  );
  const untouched = decodeSettings({});
  expect({
    providers: [folded.providers.claudeAgent.homePath, folded.providers.codex.homePath],
    instances: Object.fromEntries(
      Object.entries(folded.providerInstances).map(([id, instance]) => [
        id,
        (instance.config as { readonly homePath?: string }).homePath,
      ]),
    ),
    untouched: foldLegacyProviderSettings(untouched) === untouched,
  }).toEqual({
    providers: ["", ""],
    instances: { codex: "/work/codex", claudeAgent: "/legacy/claude" },
    untouched: true,
  });
});
