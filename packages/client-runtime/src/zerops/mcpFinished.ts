/**
 * Whether a person's MCP proposal card is finished for one agent: nothing more waits on them
 * before that agent can use the server. The card's sign-in step and the Mate's note to the
 * conversation that proposed it read this one answer.
 */
import type {
  McpLoginSignIn,
  McpServerEntry,
  McpServerState,
  ProviderDriverKind,
} from "@t3tools/contracts";

import type { ZeropsMcpAuthKind } from "./model/proposal.ts";

export interface McpServerFinishedInput {
  readonly auth: ZeropsMcpAuthKind;
  /** The agent's state for the server; none where it lacks it. */
  readonly state: McpServerState | undefined;
  /** Its login's sign-in to the server, where the Mate says it. */
  readonly signIn: McpLoginSignIn["signIn"] | undefined;
  /** Whether the agent reports a server's state at all (`McpServerAgent.reportsState`). */
  readonly reportsState: boolean | undefined;
}

/**
 * A server that signs in (OAuth, the person's own app) is finished once the agent reports it
 * connected or its login's sign-in done, or, for an agent that reports no state at all, once it
 * has it configured: it can never say more. Any other server once the agent has it (connected,
 * connecting, or configured where it cannot say).
 */
export function mcpServerFinished(input: McpServerFinishedInput): boolean {
  if (input.auth === "oauth" || input.auth === "oauth-app") {
    return (
      input.state === "connected" ||
      input.signIn === "signed-in" ||
      (input.reportsState === false && input.state === "configured")
    );
  }
  return (
    input.state === "connected" || input.state === "connecting" || input.state === "configured"
  );
}

const read = Symbol();

interface McpConnections {
  readonly [read]: true;
  readonly drivers: ReadonlyArray<ProviderDriverKind>;
  readonly toolCount: number | undefined;
}

export function connectedAgents(entry: McpServerEntry): McpConnections {
  const agents = entry.agents.filter((agent) => agent.state === "connected");
  // Only the conversation's session reports live state and tools.
  return {
    [read]: true,
    drivers: agents.map((agent) => agent.driver),
    toolCount: agents[0]?.tools?.length,
  };
}
