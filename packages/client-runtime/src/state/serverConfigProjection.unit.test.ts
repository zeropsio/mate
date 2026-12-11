import type { ServerConfig, ServerConfigStreamEvent } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Option from "effect/Option";

import { applyServerConfigProjection } from "./serverConfigProjection.ts";

const slim = {
  cwd: "/var/www",
  keybindings: [],
  issues: [],
  providers: [{ instanceId: "claudeAgent", status: "ready", slashCommands: [], skills: [] }],
} as unknown as ServerConfig;

// witness: packages/client-runtime/src/state/serverConfigProjection.ts | config: { ...projection.config, ...event.payload }, → config: { ...projection.config, providers: event.payload.providers },
it("CF-CATALOGS: The catalogs a later snapshot left out fill its providers and keybindings when they come", () => {
  const opened = applyServerConfigProjection(Option.none(), {
    version: 1,
    type: "snapshot",
    config: slim,
  });
  const providers = [
    {
      instanceId: "claudeAgent",
      status: "ready",
      slashCommands: [{ name: "review" }],
      skills: [{ name: "verify" }],
    },
  ];
  const keybindings = [{ command: "chat.new", shortcut: { key: "n" } }];
  const filled = applyServerConfigProjection(opened, {
    version: 1,
    type: "catalogs",
    payload: { providers, keybindings, issues: [] },
  } as unknown as ServerConfigStreamEvent);
  expect(Option.getOrThrow(filled).config).toMatchObject({
    cwd: "/var/www",
    providers,
    keybindings,
  });
});
