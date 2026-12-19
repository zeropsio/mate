import { expect, it } from "@effect/vitest";
import { ProviderDriverKind } from "@t3tools/contracts";

import { makeMcpAgentStores } from "./mcp/mcpAgents.ts";
import { editListedServer, mcpServerNameHeld } from "./mcp/McpServers.ts";

const stores = makeMcpAgentStores({
  cwd: "/work",
  claudeConfigs: ["/home/.claude.json"],
  codexConfigs: ["/home/.codex/config.toml"],
  grokConfig: "/home/.grok/config.toml",
  antigravityConfig: "/home/.gemini/config/mcp_config.json",
  openCodeConfig: "/home/.config/opencode/opencode.json",
});
const claude = stores.get(ProviderDriverKind.make("claudeAgent"))!;
const openCode = stores.get(ProviderDriverKind.make("opencode"))!;

// witness: apps/server/src/zerops/mcp/mcpAgents.ts | codemode: false, → codemode: undefined,
it("RH-OPENCODECALLS: A server added for OpenCode, a command's or a URL's, is written with code mode off; breaks: OpenCode 2 runs the server's tools from inside one `execute` script, so Mate never sees a call of them", () => {
  const written = (server: Parameters<typeof openCode.add>[1]) => {
    const [edit] = openCode.add(new Map(), server);
    return JSON.parse(edit!.text).mcp[server.name].codemode;
  };
  expect([
    written({ name: "files", transport: { type: "stdio", command: "npx", args: ["files-mcp"] } }),
    written({ name: "docs", transport: { type: "http", url: "https://docs.example.com/mcp" } }),
  ]).toEqual([false, false]);
});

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

// witness: apps/server/src/zerops/mcp/McpServers.ts | return store.read(files).some((server) => server.name === name) ? edit() : []; → return edit();
it("RH-UNLISTEDKEPT: Removing or turning off a server leaves an agent's server of that name that Mate can't show, as Claude Code's WebSocket server, untouched and unrefused, and changes the one it lists; breaks: removing Codex's `live` server deletes the person's Claude Code WebSocket server named `live`, and turning it off is refused for Claude Code", () => {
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
  /** How many files the change writes, or the refusal it raises. */
  const outcome = (change: () => ReadonlyArray<unknown>) => {
    try {
      return change().length;
    } catch (cause) {
      return cause instanceof Error ? cause.name : "refused";
    }
  };
  const edited = (name: string) => [
    outcome(() => editListedServer(claude, files, name, () => claude.remove(files, name))),
    outcome(() =>
      editListedServer(claude, files, name, () => claude.setEnabled(files, name, false)),
    ),
  ];
  expect([edited("live"), edited("docs")]).toEqual([
    [0, 0],
    [1, 1],
  ]);
});
