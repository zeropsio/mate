/**
 * The card and the Mate's note check the login of the conversation that proposed the server.
 */
import type { McpServerAgent, McpServerEntry, ProviderDriverKind } from "@t3tools/contracts";

import type { ZeropsMcpAuthKind } from "./model/proposal.ts";

export interface McpServerFinishedInput {
  readonly auth: ZeropsMcpAuthKind;
  readonly entry: Pick<McpServerEntry, "agents">;
  readonly agent: {
    readonly driver: string | null;
    readonly instanceId: string | null;
  };
}

const read = Symbol();

interface ToolStanding {
  readonly [read]: true;
  readonly agent: Pick<McpServerAgent, "driver" | "state" | "error"> | undefined;
  readonly session: "running" | "idle" | "unknown";
  readonly finished: boolean;
  readonly unreported: boolean;
  /** After a restart, configuration alone cannot confirm whether the server worked. */
  readonly unheard: boolean;
}

/** Only the conversation reports live state. Any session of its login can report its sign-in. */
export function mcpServerFinished(input: McpServerFinishedInput): ToolStanding {
  const agent = input.entry.agents.find((each) => each.driver === input.agent.driver);
  const matches = (login: { readonly instanceId: string }) =>
    login.instanceId === input.agent.instanceId;
  const running = agent?.logins?.find(matches)?.running;
  const signIn = agent?.signIns?.find(matches)?.signIn;
  const state = agent?.state;
  const configured = state === "configured";
  const signedIn = signIn === "signed-in";
  const unreported = agent?.reportsState === false;
  const signsIn = input.auth === "oauth" || input.auth === "oauth-app";
  const finished = signsIn
    ? state === "connected" || signedIn || (unreported && configured)
    : state === "connected" || state === "connecting" || configured;
  return {
    [read]: true,
    agent,
    session: running === undefined ? "unknown" : running ? "running" : "idle",
    finished,
    unreported: signsIn && unreported,
    unheard: configured && !unreported && !signedIn,
  };
}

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
