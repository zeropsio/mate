import { expect, it } from "@effect/vitest";
import {
  McpServerName,
  type McpServersList,
  ProviderDriverKind,
  WS_METHODS,
} from "@t3tools/contracts";
import { mateReach } from "@t3tools/shared/mateReach";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { McpServers } from "./McpServers.ts";
import { registerMcpRpc } from "./registerMcpRpc.ts";

const LISTED: McpServersList = {
  agents: [ProviderDriverKind.make("claudeAgent")],
  servers: [
    {
      name: McpServerName.make("search"),
      transport: { type: "http", url: "https://user:pw@mcp.example.com/sse/k-123?api_key=s3cret" },
      managed: false,
      agents: [],
    },
    {
      name: McpServerName.make("tool"),
      transport: { type: "stdio", command: "npx", args: ["tool-mcp", "--token", "t0ken"] },
      managed: false,
      agents: [],
    },
  ],
};

const listedTo = (reach: ReturnType<typeof mateReach>) =>
  registerMcpRpc({
    mcpServers: Option.some({
      list: () => Effect.succeed(LISTED),
    } as unknown as McpServers["Service"]),
    admit: (_method, effect) => effect,
    reach: Effect.succeed(reach),
  })[WS_METHODS.mcpServersList]({});

// witness: apps/server/src/zerops/mcp/registerMcpRpc.ts |   reach.work → true
it.effect(
  "MCPP-CONFIG: The MCP list shows a caller without the container's files each server's address by its origin and its command without arguments, and a Basic-user caller the whole config; breaks: a Read-only colleague reads an API key from a server's URL or command line",
  () =>
    Effect.gen(function* () {
      const watcher = yield* listedTo(mateReach({ conversation: "reads", role: "READ_ONLY" }));
      expect(watcher.servers.map((server) => server.transport)).toEqual([
        { type: "http", url: "https://mcp.example.com" },
        { type: "stdio", command: "npx", args: [] },
      ]);
      expect(JSON.stringify(watcher)).not.toMatch(/s3cret|t0ken|k-123|pw@/);

      const colleague = yield* listedTo(mateReach({ conversation: "reads", role: "BASIC_USER" }));
      expect(colleague).toEqual(LISTED);
    }),
);
