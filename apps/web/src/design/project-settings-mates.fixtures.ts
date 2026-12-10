import {
  ZeropsUserId,
  type ExecutionEnvironmentUpdate,
  type ZeropsAgentAuth,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";

import type { MateListLine } from "@t3tools/client-runtime/data/mateStatus";

import { fixtureNow } from "./mount";

export const mateCurrent = {
  installed: "0.16.111",
  latest: "0.16.111",
  available: false,
  checkedAt: "2026-12-07T10:00:00Z",
} satisfies ExecutionEnvironmentUpdate;

export const mateBehind = { ...mateCurrent, latest: "0.16.112", available: true };

export const automatedKey = { organization: "Acme" } as const;

export const amosAgents = {
  owner: "Jonah’s",
  signIn: { kind: "signed-in", viewerCanRun: false, signedInAgents: ["codex"], keyAgents: [] },
} as const;

export const automatedMateRow = {
  spent: "$12.40 this month",
  owner: "Yours",
  signIn: { kind: "without-sign-in", agentReady: false, signedInAgents: [], keyAgents: [] },
  automatedKey,
} as const;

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

export const automatedSpend = "$12.40 this month";

export const mateListLines = {
  offline: { text: "Not answering", mark: { kind: "dot", tone: "warning" } },
  noAgent: { text: "No agent signed in", mark: { kind: "dot", tone: "warning" } },
  listed: { text: "You have no access to it" },
  running: { text: "Running" },
  stopped: { text: "Stopped", mark: { kind: "dot", tone: "neutral" } },
  moveStopped: {
    text: "Moving stopped: your Zerops sign-in ran out",
    mark: { kind: "dot", tone: "warning" },
  },
  workStopped: {
    text: "Work stopped · out of credit",
    mark: { kind: "dot", tone: "danger" },
  },
} as const satisfies Record<string, MateListLine>;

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
  rowLine: `${automatedMateRow.spent} · ${automatedMateRow.owner} · Stopped: the model account is out of credit`,
  detailLine: `${errorLine} · ${automatedMateRow.owner}`,
} as const;
