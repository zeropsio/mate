import type { ServerConfig } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import type { ServerProvider } from "@t3tools/contracts";

import { catalogsOf, openingConfigEvent, providersChangedSince } from "./serverConfigFeed.ts";

// The revision reads the config only as JSON, so two fields stand for the whole snapshot.
const config = { cwd: "/var/www", hostname: "mate" } as unknown as ServerConfig;
const changed = { cwd: "/var/www", hostname: "mate-2" } as unknown as ServerConfig;

// witness: apps/server/src/serverConfigFeed.ts | heldRevision === revision → heldRevision !== revision
it("AW-HELD: A config subscription that names the revision of the current config is told it holds it instead of being sent the snapshot again, and a changed config is sent whole under a new revision", () => {
  const first = openingConfigEvent(config, undefined);
  expect(first).toMatchObject({ type: "snapshot", config, revision: expect.any(String) });
  if (first.type !== "snapshot") return;

  expect(openingConfigEvent(config, first.revision)).toEqual({ version: 1, type: "snapshotHeld" });

  const next = openingConfigEvent(changed, first.revision);
  expect(next).toMatchObject({ type: "snapshot", config: changed });
  expect(next.type === "snapshot" && next.revision).not.toBe(first.revision);
});

const withCatalogs = {
  cwd: "/var/www",
  keybindings: [{ command: "chat.new", shortcut: { key: "n" } }],
  providers: [
    {
      instanceId: "claudeAgent",
      models: [{ slug: "sonnet" }],
      slashCommands: [{ name: "review" }],
      skills: [{ name: "verify" }],
    },
  ],
} as unknown as ServerConfig;

// witness: apps/server/src/serverConfigFeed.ts |         slashCommands: [], →         slashCommands: provider.slashCommands,
it("AW-LATER: A client that takes the catalogs later is sent the snapshot without slash commands, skills or keybindings, under the revision of the whole config", () => {
  const whole = openingConfigEvent(withCatalogs, undefined);
  const later = openingConfigEvent(withCatalogs, undefined, true);
  if (whole.type !== "snapshot" || later.type !== "snapshot") throw new Error("no snapshot");
  expect(later.later).toBe(true);
  expect(later.revision).toBe(whole.revision);
  expect(later.config.keybindings).toEqual([]);
  expect(later.config.providers).toEqual([
    { instanceId: "claudeAgent", models: [{ slug: "sonnet" }], slashCommands: [], skills: [] },
  ]);
  expect(catalogsOf(withCatalogs)).toEqual({
    version: 1,
    type: "catalogs",
    payload: {
      providers: [
        {
          instanceId: "claudeAgent",
          slashCommands: [{ name: "review" }],
          skills: [{ name: "verify" }],
        },
      ],
      keybindings: withCatalogs.keybindings,
    },
  });
  expect(openingConfigEvent(withCatalogs, whole.revision, true)).toEqual({
    version: 1,
    type: "snapshotHeld",
  });
});

// witness: apps/server/src/serverConfigFeed.ts | catalogsKept.includes(provider.instanceId) → true
it("AW-KEPT: A provider whose status changed is sent without the models, slash commands and skills a client that keeps them already holds, and whole once they change", () => {
  const sent = [
    {
      instanceId: "claudeAgent",
      status: "ready",
      models: [{ slug: "sonnet" }],
      slashCommands: [{ name: "review" }],
      skills: [{ name: "verify" }],
    },
    { instanceId: "codex", status: "ready", models: [], slashCommands: [], skills: [] },
  ] as unknown as ReadonlyArray<ServerProvider>;
  const [claude, codex] = sent as [ServerProvider, ServerProvider];
  const restamped = [{ ...claude, status: "warning" }, codex] as ReadonlyArray<ServerProvider>;
  expect(providersChangedSince(sent, restamped, true)).toEqual({
    providers: [{ ...claude, status: "warning", models: [], slashCommands: [], skills: [] }],
    instanceIds: ["claudeAgent", "codex"],
    catalogsKept: ["claudeAgent"],
  });
  expect(providersChangedSince(sent, restamped)).toEqual({
    providers: [{ ...claude, status: "warning" }],
    instanceIds: ["claudeAgent", "codex"],
  });
  const recatalogued = [
    { ...claude, skills: [{ name: "verify" }, { name: "ship" }] },
    codex,
  ] as ReadonlyArray<ServerProvider>;
  expect(providersChangedSince(sent, recatalogued, true)).toEqual({
    providers: [recatalogued[0]],
    instanceIds: ["claudeAgent", "codex"],
  });
});
