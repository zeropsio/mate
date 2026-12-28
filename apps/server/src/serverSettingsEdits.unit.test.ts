import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProviderDriverKind, ProviderInstanceEdit, ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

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

// witness: apps/server/src/serverSettings.ts | if (!nextSecretKeys.has(removal.secretName)) changes.push(removal); → changes.push(removal);
it.effect(
  "AW-SAMENAME: A saved key survives a plain or empty variable of the same name in either order. Clearing, removing or making the last secret plain deletes its stored value.",
  () =>
    Effect.gen(function* () {
      const settings = yield* ServerSettingsService;
      const { secretsDir } = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const instanceId = ProviderInstanceId.make("claude_work");
      const decodeEdit = Schema.decodeUnknownEffect(ProviderInstanceEdit);
      const save = (edit: ProviderInstanceEdit) =>
        settings.updateSettingsFrom(() =>
          Effect.map(
            decodeEdit(edit),
            (providerInstance) => [{ providerInstance }, undefined] as const,
          ),
        );
      const plain = { name: "API_KEY", value: "public", sensitive: false };
      const empty = { name: "API_TOKEN", value: "", sensitive: true };
      const environment = [
        plain,
        { name: "API_KEY", value: "sk-one", sensitive: true },
        { name: "BACKUP_KEY", value: "sk-two", sensitive: true },
        { ...plain, name: "BACKUP_KEY" },
        { name: "API_TOKEN", value: "sk-three", sensitive: true },
        empty,
        { ...empty, name: "BACKUP_TOKEN" },
        { name: "BACKUP_TOKEN", value: "sk-four", sensitive: true },
      ];
      yield* save({ kind: "add", instanceId, instance: { driver: CLAUDE, environment } });
      yield* settings.updateSettings({ enableProviderUpdateChecks: false });
      const { providerInstances } = yield* settings.getSettings;
      expect(providerInstances[instanceId]?.environment).toMatchObject(environment);

      yield* save({
        kind: "change",
        instanceId,
        driver: CLAUDE,
        change: {
          environment: [
            { ...plain, replaces: true },
            { name: "BACKUP_KEY", remove: true, replaces: true },
            { ...empty, replaces: true },
            { name: "BACKUP_TOKEN", remove: true, replaces: true },
          ],
          environmentKept: [],
        },
      });
      expect(yield* fs.readDirectory(secretsDir)).toEqual([]);
    }).pipe(Effect.provide(serverSettingsLayer.pipe(Layer.provideMerge(mateFiles)))),
);
