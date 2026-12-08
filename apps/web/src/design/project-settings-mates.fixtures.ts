import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";
import {
  ZeropsUserId,
  type ExecutionEnvironmentUpdate,
  type ZeropsAgentAuth,
  type ZeropsAgentAuthSnapshot,
} from "@t3tools/contracts";

import type { MateServices } from "~/components/settingsNext/mates/mateSettingsBody.logic";
import type { MateListLine } from "@t3tools/client-runtime/data/mateStatus";

import { fixtureNow } from "./mount";

export const mateComputer = {
  containers: 1,
  cores: { used: 0.04, limit: 2 },
  memoryGb: { used: 0.59, limit: 4 },
  diskGb: { used: 3.1, limit: 5 },
} satisfies ZeropsServiceUsage;

export const mateCurrent = {
  installed: "0.16.111",
  latest: "0.16.111",
  available: false,
  checkedAt: "2026-12-07T10:00:00Z",
} satisfies ExecutionEnvironmentUpdate;

export const mateBehind = { ...mateCurrent, latest: "0.16.112", available: true };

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
} as const;

export const mateWorkspaceServices = {
  kind: "ready",
  rows: [
    { id: "app", name: "app", type: "Node.js 22", href: "https://app.zerops.io/service-stack/app" },
    { id: "db", name: "db", type: "PostgreSQL 16", href: "https://app.zerops.io/service-stack/db" },
    {
      id: "storage",
      name: "storage",
      type: "Object storage",
      href: "https://app.zerops.io/service-stack/storage",
    },
    {
      id: "cache",
      name: "cache",
      type: "Valkey 7.2",
      href: "https://app.zerops.io/service-stack/cache",
    },
    {
      id: "queue",
      name: "queue",
      type: "NATS 2.10",
      href: "https://app.zerops.io/service-stack/queue",
    },
  ],
} satisfies MateServices;

export const failedDeployWorkspaceServices = {
  kind: "ready",
  rows: mateWorkspaceServices.rows.map((row) =>
    row.id === "db" ? { ...row, notice: { word: "Deploy failed", tone: "danger" as const } } : row,
  ),
} satisfies MateServices;
