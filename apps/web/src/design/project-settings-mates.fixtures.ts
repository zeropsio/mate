import {
  ZeropsUserId,
  type ZeropsAgentAuth,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";

import { fixtureNow } from "./mount";

export const automatedKey = { organization: "Acme" } as const;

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
    { ...signedOut, agentId: "cursor" },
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
    { ...signedOut, agentId: "cursor" },
  ],
};

export const amosAgents = {
  owner: "Jonah’s",
  signIn: { kind: "signed-in", viewerCanRun: false, signedInAgents: ["codex"] },
} as const;

export const automatedMateRow = {
  spent: "$12.40 this month",
  owner: "Yours",
  signIn: { kind: "without-sign-in", agentReady: false, signedInAgents: [] },
  automatedKey,
} as const;

const errorLine =
  "Payment Required: You have exhausted your budget. Please add funds to continue using the API.";

export const stoppedWork = {
  name: "Pax",
  errorLine,
  row: automatedMateRow,
  chip: { label: "Work stopped", tone: "danger", needsAttention: true, stoppedReason: errorLine },
  rowLine: `${automatedMateRow.spent} · ${automatedMateRow.owner} · Stopped: the model account is out of credit`,
  detailLine: `${errorLine} · ${automatedMateRow.owner}`,
} as const;
