import { DEFAULT_SERVER_SETTINGS, WS_METHODS, WsRpcGroup } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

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
      updateSettingsFrom: () =>
        Effect.sync(() => {
          written.push("edit");
          return [DEFAULT_SERVER_SETTINGS, undefined];
        }),
    } as unknown as Deps["serverSettings"],
    admit: ((_method: string, effect: Effect.Effect<unknown>) =>
      effect) as unknown as Deps["admit"],
  } as Deps)[WS_METHODS.serverUpdateSettings];

const PROJECT_SCRIPT = {
  projectId: "project-1",
  projectScripts: [],
  edit: { kind: "remove", scriptId: "run" },
};

const decodeRequest = Schema.decodeUnknownEffect(
  WsRpcGroup.requests.get(WS_METHODS.serverUpdateSettings)!.payloadSchema as Schema.Codec<unknown>,
);

/** The handler's answer to a request as it arrives from a page. */
const answered = (written: Array<string>, request: unknown) =>
  decodeRequest(request).pipe(
    Effect.orDie,
    Effect.flatMap(handlerOver(written) as (input: unknown) => Effect.Effect<unknown>),
  );

// witness: packages/contracts/src/rpc.ts | patch: Schema.Struct({ providerInstances: Schema.Unknown }), → patch: Schema.Struct({ providerInstance: Schema.Unknown }),
it.effect(
  "AW-OLDPAGE: A page from before the edits, which sends every coding agent or every action it last read, is told to reload and writes nothing, while one agent's edit is written; breaks: an open old tab overwrites an agent added meanwhile, or is told its change was saved",
  () =>
    Effect.gen(function* () {
      const written: Array<string> = [];
      for (const patch of [
        { providerInstances: { codex: { driver: "codex" } } },
        { projectScriptOverrides: { "project-1": [] } },
      ]) {
        const exit = yield* Effect.exit(answered(written, { patch }));
        expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain(
          "This page is older than the Mate. Reload the page.",
        );
      }
      expect(written).toEqual([]);
      yield* answered(written, {
        providerInstance: { kind: "remove", instanceId: "codex_a", driver: "codex" },
      });
      yield* answered(written, { patch: { enableProviderUpdateChecks: false } });
      expect(written).toEqual(["edit", "settings"]);
    }),
);

// witness: apps/server/src/registerServerRpc.ts | ? writeKeybindings(keybindings, input.keybindings) → ? Effect.void
it.effect(
  "AW-SETTINGSKEYS: A settings write that carries a project action's shortcut writes the settings, then the shortcut, in the one request; breaks: the tab wrote the shortcut as a request of its own after the action, and a tab closed between them left the action with its old shortcut",
  () =>
    Effect.gen(function* () {
      const written: Array<string> = [];
      yield* (handlerOver(written) as (input: unknown) => Effect.Effect<unknown>)({
        projectScript: PROJECT_SCRIPT,
        keybindings: {
          remove: [{ key: "mod+1", command: "script.old.run" }],
          upsert: { key: "mod+2", command: "script.new.run" },
        },
      });
      expect(written).toEqual(["edit", "remove mod+1", "upsert mod+2"]);
      const alone: Array<string> = [];
      yield* (handlerOver(alone) as (input: unknown) => Effect.Effect<unknown>)({
        projectScript: PROJECT_SCRIPT,
      });
      expect(alone).toEqual(["edit"]);
    }),
);
