/**
 * The servers the conversation's Claude Code plugins bring, as the Mate lists them apart from its
 * own (`McpServersList.plugins`): each with its state and, where it failed, why. Mate can't sign in
 * to them or change them, so Tools shows them read-only.
 */
import type { McpPluginServer, McpServersList } from "@t3tools/contracts";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import { STATE_LABEL, STATE_TONE } from "./McpServers.logic";

/** A server a plugin of the conversation's Claude Code brings: shown with its state, never changed. */
export interface McpPluginRow {
  readonly key: string;
  readonly name: string;
  readonly state: McpPluginServer["state"];
  readonly words: string;
  readonly tone: ServiceStatusToneId;
  /** The plugin, then what went wrong where it failed. */
  readonly meta: string;
}

/** The plugin servers, in the server's order (those asking for the person first). */
export function mcpPluginRows(list: McpServersList | null): ReadonlyArray<McpPluginRow> {
  return (list?.plugins ?? []).map((server, index) => {
    const from = server.plugin === "" ? "A Claude plugin" : `From the ${server.plugin} plugin`;
    return {
      key: `${server.plugin}:${server.name}:${String(index)}`,
      name: server.name,
      state: server.state,
      words: STATE_LABEL[server.state],
      tone: STATE_TONE[server.state],
      meta:
        server.state === "failed" && server.error !== undefined ? `${from}: ${server.error}` : from,
    };
  });
}
