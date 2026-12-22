import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import * as ServerConfig from "./config.ts";
import { layer as serverSettingsLayer, ServerSettingsService } from "./serverSettings.ts";

const written = JSON.stringify({
  providers: {
    claudeAgent: { homePath: "/legacy/claude", customModels: ["my-model"] },
    codex: { homePath: "/legacy/codex" },
    futurecode: { endpoint: "https://x.test" },
  },
  providerInstances: { codex: { driver: "codex", config: { homePath: "/work/codex" } } },
});

const mateFiles = ServerSecretStore.layer.pipe(
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "settings-old-" })),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

// witness: apps/server/src/serverSettings.ts | ProviderDriverKind.make(kind))] ??= { → ProviderDriverKind.make(kind))] = {
it.effect(
  "AW-OLDFILE: A settings file from before provider instances is moved at the Mate's start: each agent's old settings become its default instance, an instance already there is kept, and the file as it was stays beside it; breaks: the update that dropped the old shape loses a person's own model or agent home, with nothing to put it back from",
  () =>
    Effect.gen(function* () {
      const { settingsPath } = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(settingsPath, written);
      const { providerInstances } = yield* Effect.flatMap(
        ServerSettingsService,
        (settings) => settings.getSettings,
      ).pipe(Effect.provide(serverSettingsLayer));
      const moved = JSON.parse(yield* fs.readFileString(settingsPath)) as Record<string, unknown>;
      expect({
        instances: Object.fromEntries(
          Object.entries(providerInstances).map(([id, { config }]) => [id, config]),
        ),
        keys: Object.keys(moved),
        beside: yield* fs.readFileString(`${settingsPath}.before-provider-instances`),
      }).toEqual({
        instances: {
          codex: { homePath: "/work/codex" },
          claudeAgent: { homePath: "/legacy/claude", customModels: ["my-model"] },
        },
        keys: ["providerInstances"],
        beside: written,
      });
    }).pipe(Effect.provide(mateFiles)),
);

// witness: apps/server/src/serverSettings.ts | const raw = yield* readMovedConfig; → const raw = yield* readRawConfig;
it.effect(
  "AW-OLDREPAIR: A settings file from before provider instances that did not parse at the Mate's start is moved once its person repairs it, before the next change of a setting writes it; breaks: that change writes the file without the old shape and the person's own models are gone with no copy",
  () =>
    Effect.gen(function* () {
      const { settingsPath } = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.writeFileString(settingsPath, written.slice(0, -1));
      yield* Effect.gen(function* () {
        const settings = yield* ServerSettingsService;
        yield* settings.getSettings;
        yield* fs.writeFileString(settingsPath, written);
        yield* settings.updateSettings({ enableProviderUpdateChecks: false });
      }).pipe(Effect.provide(serverSettingsLayer));
      const { providerInstances } = JSON.parse(yield* fs.readFileString(settingsPath)) as {
        providerInstances: Record<string, { config?: unknown }>;
      };
      expect({
        claude: providerInstances["claudeAgent"]?.config,
        copied: yield* fs.exists(`${settingsPath}.before-provider-instances`),
      }).toEqual({
        claude: { homePath: "/legacy/claude", customModels: ["my-model"] },
        copied: true,
      });
    }).pipe(Effect.provide(mateFiles)),
);
