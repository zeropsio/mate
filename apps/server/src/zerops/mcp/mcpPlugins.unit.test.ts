import { expect, it } from "@effect/vitest";

import { claudeMcpLiveServers } from "../../spi/mcpLive.ts";
import { mcpPluginServers } from "./McpServers.ts";

// witness: apps/server/src/spi/mcpControl.ts | ...(plugin !== undefined ? { plugin } : {}), → ...({}),
it("RH-MCPPLUGINS: A server Claude Code's plugins bring is listed apart by its plugin and its own name with its state and failure, those asking for the person first, and a config server is not; breaks: a plugin's connector failing its sign-in shows only in the log, never in Tools", () => {
  const live = claudeMcpLiveServers([
    { name: "plugin:data:context7", status: "connected", source: "plugin" },
    { name: "plugin:design:figma", status: "needs-auth", source: "plugin" },
    {
      name: "plugin:productivity:google calendar",
      status: "failed",
      source: "plugin",
      error: "Incompatible auth server: does not support dynamic client registration",
    },
    { name: "zerops", status: "connected" },
  ]);
  expect(mcpPluginServers(live)).toEqual([
    { name: "figma", plugin: "design", state: "needs-auth" },
    {
      name: "google calendar",
      plugin: "productivity",
      state: "failed",
      error: "Incompatible auth server: does not support dynamic client registration",
    },
    { name: "context7", plugin: "data", state: "connected" },
  ]);
});
