import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import * as ServerConfig from "./config.ts";
import { layer as serverSettingsLayer, ServerSettingsService } from "./serverSettings.ts";

const mateFiles = ServerSecretStore.layer.pipe(
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "settings-edits-" })),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

const CLAUDE = ProviderDriverKind.make("claudeAgent");

// witness: apps/server/src/serverSettings.ts | const [write, answer] = yield* decide(held); → const [write, answer] = yield* decide(Effect.succeed(DEFAULT_SERVER_SETTINGS));
it.effect(
  "AW-KEYS: Agents added at the same moment all stand with their keys, and a later change of one's name keeps its key and theirs, none of them in the settings file; breaks: adding an agent while another signs in drops that one's login and key",
  () =>
    Effect.gen(function* () {
      const { settingsPath } = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const { providerInstances } = yield* Effect.gen(function* () {
        const settings = yield* ServerSettingsService;
        // Each takes the next free ID, as a sign-in does.
        const add = (key: string) =>
          settings.updateSettingsFrom((held) =>
            Effect.map(held, (current) => {
              const taken = Object.keys(current.providerInstances).length;
              const instanceId = ProviderInstanceId.make(`claude_${taken}`);
              const environment = [{ name: "ANTHROPIC_API_KEY", value: key, sensitive: true }];
              const instance = { driver: CLAUDE, environment };
              return [
                { providerInstance: { kind: "add" as const, instanceId, instance } },
                instanceId,
              ] as const;
            }),
          );
        const adds = Effect.all([add("sk-one"), add("sk-two"), add("sk-three")], {
          concurrency: "unbounded",
        });
        expect((yield* Effect.exit(adds))._tag).toBe("Success");
        yield* settings.updateSettingsFrom(() =>
          Effect.succeed([
            {
              providerInstance: {
                kind: "change",
                instanceId: ProviderInstanceId.make("claude_1"),
                driver: CLAUDE,
                change: { displayName: "Work" },
              },
            },
            undefined,
          ]),
        );
        return yield* settings.getSettings;
      }).pipe(Effect.provide(serverSettingsLayer));
      const kept = Object.values(providerInstances);
      expect(kept.map(({ environment }) => environment?.[0]?.value).sort()).toEqual([
        "sk-one",
        "sk-three",
        "sk-two",
      ]);
      expect(kept.map(({ displayName }) => displayName)).toEqual([undefined, "Work", undefined]);
      expect(yield* fs.readFileString(settingsPath)).not.toContain("sk-");
    }).pipe(Effect.provide(mateFiles)),
);
