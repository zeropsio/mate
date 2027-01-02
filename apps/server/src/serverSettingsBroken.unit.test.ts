import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import * as ServerConfig from "./config.ts";
import { layer as serverSettingsLayer, ServerSettingsService } from "./serverSettings.ts";

const mateFiles = ServerSecretStore.layer.pipe(
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "settings-broken-" })),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

// witness: apps/server/src/serverSettings.ts | if (lastParsed !== undefined) return → if (false) return
it.effect(
  "AW-BROKENFILE: While the settings file does not parse, the Mate goes by what it said last, and takes the file again once it is repaired; breaks: one missing comma takes every extra login away and closes its running agents",
  () =>
    Effect.gen(function* () {
      const { settingsPath } = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const holding = (...logins: ReadonlyArray<string>) =>
        JSON.stringify({
          providerInstances: Object.fromEntries(
            logins.map((login) => [login, { driver: "codex", config: {} }]),
          ),
        });
      yield* fs.writeFileString(settingsPath, holding("codex_work"));
      yield* Effect.gen(function* () {
        const settings = yield* ServerSettingsService;
        const logins = settings.getSettings.pipe(
          Effect.map(({ providerInstances }) => Object.keys(providerInstances)),
        );
        // A change of a setting reads the file again, and refuses to write over a broken one.
        const reread = settings
          .updateSettings({ enableProviderUpdateChecks: false })
          .pipe(Effect.match({ onFailure: () => "refused", onSuccess: () => "written" }));
        const before = yield* logins;
        yield* fs.writeFileString(settingsPath, holding("codex_work").slice(0, -1));
        const broken = [yield* reread, yield* logins];
        yield* fs.writeFileString(settingsPath, holding("codex_work", "codex_home"));
        const repaired = [yield* reread, yield* logins];
        expect({ before, broken, repaired }).toEqual({
          before: ["codex_work"],
          broken: ["refused", ["codex_work"]],
          repaired: ["written", ["codex_work", "codex_home"]],
        });
      }).pipe(Effect.provide(serverSettingsLayer));
    }).pipe(Effect.provide(mateFiles)),
);

// witness: apps/server/src/serverSettings.ts | lastParsed = undefined; → lastParsed = lastParsed;
it.effect(
  "AW-BROKENMOVED: A Mate moved to another organization goes by none of the settings kept from a file that does not parse, and by all of them while it parses; breaks: a syntax error keeps the old organization's login working in the new one",
  () =>
    Effect.gen(function* () {
      const { settingsPath } = yield* ServerConfig.ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const held = '{"providerInstances":{"codex_work":{"driver":"codex","config":{}}}}';
      yield* fs.writeFileString(settingsPath, held);
      yield* Effect.gen(function* () {
        const settings = yield* ServerSettingsService;
        const moved = settings.forgetUnparsed.pipe(
          Effect.andThen(settings.getSettings),
          Effect.map(({ providerInstances }) => Object.keys(providerInstances)),
        );
        const parses = yield* moved;
        yield* fs.writeFileString(settingsPath, held.slice(0, -1));
        expect({ parses, broken: yield* moved }).toEqual({ parses: ["codex_work"], broken: [] });
      }).pipe(Effect.provide(serverSettingsLayer));
    }).pipe(Effect.provide(mateFiles)),
);
