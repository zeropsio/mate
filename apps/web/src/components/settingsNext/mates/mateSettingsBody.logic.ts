import type { McpServerEntry } from "@t3tools/contracts";

export function enabledMateToolNames(servers: ReadonlyArray<McpServerEntry>): string[] {
  return servers
    .filter(
      (server) =>
        !server.managed &&
        server.scope !== "project" &&
        server.agents.some(({ state }) => state !== "disabled"),
    )
    .map(({ name }) => name);
}
