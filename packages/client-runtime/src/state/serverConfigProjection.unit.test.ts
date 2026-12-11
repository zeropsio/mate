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

// witness: packages/client-runtime/src/state/serverConfigProjection.ts | : { ...provider, slashCommands: catalog.slashCommands, skills: catalog.skills }; → : { ...provider, slashCommands: catalog.slashCommands };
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
