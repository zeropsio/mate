import { expect, it } from "@effect/vitest";
import { ProviderDriverKind } from "@t3tools/contracts";

import { makeMcpAgentStores } from "./mcp/mcpAgents.ts";
import { mcpServerNameHeld } from "./mcp/McpServers.ts";

const claude = makeMcpAgentStores({
  cwd: "/work",
  claudeConfigs: ["/home/.claude.json"],
  codexConfigs: ["/home/.codex/config.toml"],
  grokConfig: "/home/.grok/config.toml",
  antigravityConfig: "/home/.gemini/config/mcp_config.json",
  openCodeConfig: "/home/.config/opencode/opencode.json",
}).get(ProviderDriverKind.make("claudeAgent"))!;

// witness: apps/server/src/zerops/mcp/mcpAgents.ts | (type === undefined ? value["command"] === undefined : HTTP_TYPES.has(type)) → (value["command"] === undefined || HTTP_TYPES.has(type ?? ""))
it("RH-WSSERVER: A Claude Code WebSocket server is not listed as an HTTP one, while its HTTP and untyped URL servers are; breaks: the MCP tab lists a `wss://` server as an HTTP one that every other agent could take", () => {
  const files = new Map([
    [
      "/home/.claude.json",
      JSON.stringify({
        mcpServers: {
          live: { type: "ws", url: "wss://live.example.com/mcp" },
          docs: { type: "http", url: "https://docs.example.com/mcp" },
          plain: { url: "https://plain.example.com/mcp" },
        },
      }),
    ],
  ]);
  expect(claude.read(files).map(({ name, transport }) => [name, transport])).toEqual([
    ["docs", { type: "http", url: "https://docs.example.com/mcp" }],
    ["plain", { type: "http", url: "https://plain.example.com/mcp" }],
  ]);
});

// witness: apps/server/src/zerops/mcp/McpServers.ts | return store.stored(files, name) !== undefined; → return store.read(files).some((server) => server.name === name);
it("RH-UNLISTEDNAME: Adding a server named like one an agent holds but Mate can't show, as Claude Code's WebSocket server, finds the name taken, as it does for a listed one, while a new name is free; breaks: adding a server writes over the person's own WebSocket server of that name", () => {
  const files = new Map([
    [
      "/home/.claude.json",
      JSON.stringify({
        mcpServers: {
          live: { type: "ws", url: "wss://live.example.com/mcp" },
          docs: { type: "http", url: "https://docs.example.com/mcp" },
        },
      }),
    ],
  ]);
  const agents = [{ store: claude, servers: claude.read(files) }];
  expect(["live", "docs", "fresh"].map((name) => mcpServerNameHeld(agents, files, name))).toEqual([
    "unlisted",
    "listed",
    undefined,
  ]);
});
