import type { ServerConfig, ServerConfigStreamEvent } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { applyServerConfigProjection } from "./serverConfigProjection.ts";

const whole = {
  cwd: "/var/www",
  issues: [],
  keybindings: [{ command: "chat.new", shortcut: { key: "n" } }],
  providers: [
    {
      instanceId: "claudeAgent",
      status: "ready",
      slashCommands: [{ name: "review" }],
      skills: [{ name: "verify" }],
    },
    { instanceId: "codex", status: "ready", slashCommands: [{ name: "plan" }], skills: [] },
  ],
} as unknown as ServerConfig;

// witness: packages/client-runtime/src/state/serverConfigProjection.ts | skills: catalog.skills, → skills: provider.skills,
it("CF-CATALOGS: A later snapshot and its catalogs make the whole config again, each provider's slash commands and skills by instance", () => {
  const opened = applyServerConfigProjection(Option.none(), {
    version: 1,
    type: "snapshot",
    config: {
      ...whole,
      keybindings: [],
      providers: whole.providers.map((provider) => ({
        ...provider,
        slashCommands: [],
        skills: [],
      })),
    },
  });
  const filled = applyServerConfigProjection(opened, {
    version: 1,
    type: "catalogs",
    payload: {
      providers: [...whole.providers]
        .reverse()
        .map(({ instanceId, slashCommands, skills }) => ({ instanceId, slashCommands, skills })),
      keybindings: whole.keybindings,
    },
  } as ServerConfigStreamEvent);
  expect(Option.getOrThrow(filled).config).toEqual(whole);
});

// witness: packages/client-runtime/src/state/serverConfigProjection.ts | kept.has(provider.instanceId) && previous !== undefined → false
it("CF-KEPT: A provider change that names an entry's catalogs kept takes its new status and keeps the models, slash commands and skills held for it", () => {
  const opened = applyServerConfigProjection(Option.none(), {
    version: 1,
    type: "snapshot",
    config: whole,
  });
  const changed = applyServerConfigProjection(opened, {
    version: 1,
    type: "providersChanged",
    payload: {
      providers: [
        { instanceId: "claudeAgent", status: "warning", models: [], slashCommands: [], skills: [] },
      ],
      instanceIds: ["claudeAgent", "codex"],
      catalogsKept: ["claudeAgent"],
    },
  } as unknown as ServerConfigStreamEvent);
  const [claude, codex] = whole.providers;
  expect(Option.getOrThrow(changed).config.providers).toEqual([
    { ...claude, status: "warning" },
    codex,
  ]);
});

// witness: packages/client-runtime/src/state/serverConfigProjection.ts | catalog.workspaceSnapshots === undefined → true
it("CF-WORKSPACES: Catalogs that carry a provider's workspace snapshots give them back to the provider the later snapshot sent without them", () => {
  const scanned = [{ cwd: "/var/www", state: "complete", slashCommands: [{ name: "deploy" }] }];
  const opened = applyServerConfigProjection(Option.none(), {
    version: 1,
    type: "snapshot",
    config: whole,
  });
  const filled = applyServerConfigProjection(opened, {
    version: 1,
    type: "catalogs",
    payload: {
      providers: [
        {
          instanceId: "claudeAgent",
          slashCommands: [{ name: "review" }],
          skills: [{ name: "verify" }],
          workspaceSnapshots: scanned,
        },
      ],
      keybindings: whole.keybindings,
    },
  } as unknown as ServerConfigStreamEvent);
  const [claude, codex] = whole.providers;
  expect(Option.getOrThrow(filled).config.providers).toEqual([
    { ...claude, workspaceSnapshots: scanned },
    codex,
  ]);
});
