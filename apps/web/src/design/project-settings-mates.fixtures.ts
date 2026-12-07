import {
  ZeropsUserId,
  type ZeropsAgentAuth,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";

import type { MateListLine } from "~/components/settingsNext/mates/mates.logic";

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

export const automatedSpend = "$12.40 this month";

export const mateListLines = {
  ready: {
    text: "#20 ready to merge",
    mark: { kind: "change", stop: 2, tone: "own", dropped: false },
  },
  working: {
    text: "Working on #21",
    mark: { kind: "change", stop: 1, tone: "own", dropped: false },
  },
  offline: { text: "Not answering", mark: { kind: "dot", tone: "warning" } },
  needsYou: { text: "Needs you", mark: { kind: "dot", tone: "warning" } },
  waitsOnOwner: { text: "Waits on Jan" },
  listed: { text: "You have no access to it" },
  moveStopped: {
    text: "Move stopped: your Zerops sign-in ran out",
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
  chip: { label: "Work stopped", tone: "danger", needsAttention: true, stoppedReason: errorLine },
} as const;
