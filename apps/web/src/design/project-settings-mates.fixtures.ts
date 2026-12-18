import {
  ZeropsUserId,
  type ExecutionEnvironmentUpdate,
  type ZeropsAgentAuth,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";

import { fixtureNow } from "./mount";

export const mateCurrent = {
  installed: "0.16.111",
  latest: "0.16.111",
  available: false,
  checkedAt: "2026-12-07T10:00:00Z",
} satisfies ExecutionEnvironmentUpdate;

export const mateBehind = { ...mateCurrent, latest: "0.16.112", available: true };

export const agentViewer = ZeropsUserId.make("fixture-viewer");
export const agentColleague = ZeropsUserId.make("fixture-colleague");

const signedOut = {
  credPresent: false,
  flagOAuth: false,
  flagToken: false,
  providerAuth: "unknown",
  state: "not-authorized",
} as const satisfies Omit<ZeropsAgentAuth, "agentId">;

export const mateAgents: ZeropsAgentAuthSnapshot = {
  available: true,
  agents: [
    { ...signedOut, agentId: "claude-code" },
    {
      ...signedOut,
      agentId: "codex",
      credPresent: true,
      flagOAuth: true,
      providerAuth: "authenticated",
      state: "authorized",
      authorizedBy: { subject: agentColleague },
    },
    { ...signedOut, agentId: "antigravity" },
    { ...signedOut, agentId: "grok" },
  ],
};

export const agentRowStates: ZeropsAgentAuthSnapshot = {
  available: true,
  agents: [
    { ...mateAgents.agents[1]!, agentId: "claude-code" },
    {
      ...mateAgents.agents[1]!,
      providerAuth: "unauthenticated",
      authorizedBy: { subject: agentViewer },
    },
    {
      ...signedOut,
      agentId: "antigravity",
      credPresent: true,
      flagToken: true,
      state: "authorized-token",
    },
    {
      ...signedOut,
      agentId: "grok",
      login: { phase: "awaiting-code", startedAt: fixtureNow },
    },
  ],
};

const errorLine =
  "Payment Required: You have exhausted your budget. Please add funds to continue using the API.";

export const stoppedWork = {
  name: "Pax",
  errorLine,
  chip: {
    label: "Work stopped",
    tone: "danger",
    needsAttention: true,
    stoppedReason: "out of credit",
    reportedError: errorLine,
  },
} as const;
