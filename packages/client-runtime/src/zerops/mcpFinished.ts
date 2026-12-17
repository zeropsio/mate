/**
 * Whether a person's MCP proposal card is finished for one agent: nothing more waits on them
 * before that agent can use the server. The card's sign-in step and the Mate's note to the
 * conversation that proposed it read this one answer.
 */
import type { McpLoginSignIn, McpServerState } from "@t3tools/contracts";

import type { ZeropsMcpAuthKind } from "./model/proposal.ts";

export interface McpServerFinishedInput {
  readonly auth: ZeropsMcpAuthKind;
  /** The agent's state for the server; none where it lacks it. */
  readonly state: McpServerState | undefined;
  /** Its login's sign-in to the server, where the Mate says it. */
  readonly signIn: McpLoginSignIn["signIn"] | undefined;
}

/**
 * A server that signs in (OAuth, the person's own app) is finished once the agent reports it
 * connected or its login's sign-in done; any other once the agent has it (connected, connecting,
 * or configured where it cannot say).
 */
export function mcpServerFinished(input: McpServerFinishedInput): boolean {
  if (input.auth === "oauth" || input.auth === "oauth-app") {
    return input.state === "connected" || input.signIn === "signed-in";
  }
  return (
    input.state === "connected" || input.state === "connecting" || input.state === "configured"
  );
}
