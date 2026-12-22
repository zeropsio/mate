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
    }).pipe(
      Effect.provide(
        ServerSecretStore.layer.pipe(
          Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "settings-old-" })),
          Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
        ),
      ),
    ),
);
