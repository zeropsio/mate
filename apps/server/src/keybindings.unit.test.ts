import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerConfig from "./config.ts";
import { Keybindings, layer as keybindingsLayer } from "./keybindings.ts";

const handWritten = { key: "mod+j", command: "terminal.toggle", note: "kept by hand" };

/** A Keybindings service over a temporary state directory whose `keybindings.json` holds `entries`. */
const withConfig = <A, E>(
  entries: ReadonlyArray<unknown>,
  use: (keybindings: Keybindings["Service"], read: Effect.Effect<unknown>) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const { keybindingsConfigPath } = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(keybindingsConfigPath, JSON.stringify(entries));
    const keybindings = yield* Keybindings;
    const read = fs.readFileString(keybindingsConfigPath).pipe(
      Effect.map((text): unknown => JSON.parse(text)),
      Effect.orDie,
    );
    return yield* use(keybindings, read);
  }).pipe(
    Effect.provide(
      keybindingsLayer.pipe(
        Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "keybindings-" })),
        Layer.provideMerge(NodeServices.layer),
      ),
    ),
  );

// witness: apps/server/src/keybindings.ts | return { value: entry, rule: decodedRule.value }; → return { value: decodedRule.value, rule: decodedRule.value };
it.effect(
  "AW-KEEPFIELDS: Saving one shortcut writes every other `keybindings.json` entry back as it was written, fields Mate does not read included; breaks: changing a shortcut in Settings strips the notes someone keeps beside their own bindings",
  () =>
    withConfig([handWritten], (keybindings, read) =>
      Effect.gen(function* () {
        yield* keybindings.upsertKeybindingRule({ key: "mod+shift+u", command: "sidebar.toggle" });
        expect(yield* read).toEqual([
          handWritten,
          { key: "mod+shift+u", command: "sidebar.toggle" },
        ]);
      }),
    ),
);

// witness: apps/server/src/keybindings.ts | yield* writeConfigAtomically([...runtimeConfig.entries, ...defaultsToAppend]); → yield* writeConfigAtomically([...customConfig, ...defaultsToAppend]);
it.effect(
  "AW-DEFAULTSKEEP: Adding the shortcuts a new build brings to an existing `keybindings.json` at start keeps its entries as written, fields Mate does not read included; breaks: an update strips the notes someone keeps beside their own bindings",
  () =>
    withConfig([handWritten], (keybindings, read) =>
      Effect.gen(function* () {
        yield* keybindings.syncDefaultKeybindingsOnStartup;
        const written = yield* read;
        expect(Array.isArray(written) ? written[0] : undefined).toEqual(handWritten);
      }),
    ),
);

// witness: apps/server/src/keybindings.ts |       yield* dropGoneCommandEntries; →       yield* Effect.void;
it.effect(
  "AW-GONEKEY: A `keybindings.json` that binds a command no build has any more (`thread.jump.1`) loses that entry alone at the Mate's start and reads without an issue; breaks: after an update one dead shortcut of someone's own holds every new default out of their file and Settings calls the file broken",
  () =>
    withConfig([{ key: "mod+9", command: "thread.jump.1" }, handWritten], (keybindings, read) =>
      Effect.gen(function* () {
        yield* keybindings.syncDefaultKeybindingsOnStartup;
        const written = yield* read;
        expect(Array.isArray(written) ? written[0] : undefined).toEqual(handWritten);
        expect((yield* keybindings.loadConfigState).issues).toEqual([]);
      }),
    ),
);
