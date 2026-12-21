import { DEFAULT_SERVER_SETTINGS, WS_METHODS } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { registerServerRpc } from "./registerServerRpc.ts";

type Deps = Parameters<typeof registerServerRpc>[0];

/** The settings handler over services that record what they were asked, in order. */
const handlerOver = (written: Array<string>) =>
  registerServerRpc({
    keybindings: {
      removeKeybindingRule: (rule: { readonly key: string }) =>
        Effect.sync(() => written.push(`remove ${rule.key}`)),
      upsertKeybindingRule: (rule: { readonly key: string }) =>
        Effect.sync(() => written.push(`upsert ${rule.key}`)),
    } as unknown as Deps["keybindings"],
    serverSettings: {
      updateSettings: () =>
        Effect.sync(() => {
          written.push("settings");
          return DEFAULT_SERVER_SETTINGS;
        }),
    } as unknown as Deps["serverSettings"],
    admit: ((_method: string, effect: Effect.Effect<unknown>) =>
      effect) as unknown as Deps["admit"],
  } as Deps)[WS_METHODS.serverUpdateSettings];

// witness: apps/server/src/registerServerRpc.ts | ? writeKeybindings(keybindings, input.keybindings) → ? Effect.void
it.effect(
  "AW-SETTINGSKEYS: A settings write that carries a project action's shortcut writes the settings, then the shortcut, in the one request; breaks: the tab wrote the shortcut as a request of its own after the action, and a tab closed between them left the action with its old shortcut",
  () =>
    Effect.gen(function* () {
      const written: Array<string> = [];
      yield* (handlerOver(written) as (input: unknown) => Effect.Effect<unknown>)({
        patch: { projectScriptOverrides: {} },
        keybindings: {
          remove: [{ key: "mod+1", command: "script.old.run" }],
          upsert: { key: "mod+2", command: "script.new.run" },
        },
      });
      expect(written).toEqual(["settings", "remove mod+1", "upsert mod+2"]);
      const alone: Array<string> = [];
      yield* (handlerOver(alone) as (input: unknown) => Effect.Effect<unknown>)({
        patch: { projectScriptOverrides: {} },
      });
      expect(alone).toEqual(["settings"]);
    }),
);
