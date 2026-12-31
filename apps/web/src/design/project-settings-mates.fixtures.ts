import {
  ZeropsUserId,
  type ExecutionEnvironmentUpdate,
  type ZeropsAgentAuth,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";

import type { MateLoginRow } from "@t3tools/client-runtime/zerops/logins";

import type { LoginActStatus } from "~/zerops/loginAct.logic";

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

/** Claude's token came with the project from another organization, and nobody signed in. */
export const tokenLeftOut: ZeropsAgentAuthSnapshot = {
  available: true,
  agents: mateAgents.agents.map((agent) =>
    agent.agentId === "claude-code" ? { ...agent, tokenLeftOut: true } : agent,
  ),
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

/** Two Claude logins after a failed sign-out: the default kept its credential, the other did not. */
export const signOutLeft = {
  snapshot: {
    available: true,
    agents: [
      {
        ...mateAgents.agents[1]!,
        agentId: "claude-code",
        authorizedBy: { subject: agentViewer },
      },
      ...mateAgents.agents.slice(1),
    ],
  },
  logins: [
    {
      id: "claude-work",
      agent: "claude-code",
      label: "work",
      kind: "subscription",
      default: false,
      state: "not-authorized",
      token: false,
      title: "Claude Code · work",
      names: [],
      lead: null,
    },
  ],
  own: {
    pending: false,
    error: "a session on it may still be running and its credential is still on this Mate",
  },
  further: { act: "sign-out", pending: false, error: "a session on it may still be running" },
} as const satisfies {
  readonly snapshot: ZeropsAgentAuthSnapshot;
  readonly logins: ReadonlyArray<MateLoginRow>;
  readonly own: LoginActStatus;
  readonly further: LoginActStatus;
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
