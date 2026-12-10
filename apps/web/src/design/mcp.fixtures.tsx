import { ProviderDriverKind, type McpServersList } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { McpPanelBody } from "~/components/mcp/McpPanel";
import { McpProposalCardContent } from "~/components/zerops/proposal/McpProposalCardContainer";

import type states from "./mcp.states";

const CLAUDE = ProviderDriverKind.make("claudeAgent");
const CODEX = ProviderDriverKind.make("codex");
const OPENCODE = ProviderDriverKind.make("opencode");

const zerops = {
  name: "zerops",
  managed: true,
  transport: { type: "stdio", command: "/usr/local/bin/zcp", args: ["mcp"] },
  agents: [
    { driver: CLAUDE, state: "connected" },
    { driver: CODEX, state: "configured" },
    { driver: OPENCODE, state: "configured" },
  ],
} satisfies McpServersList["servers"][number];

const servers: McpServersList = {
  agents: [CLAUDE, CODEX, OPENCODE],
  servers: [
    {
      name: "Linear",
      managed: false,
      transport: { type: "sse", url: "https://mcp.linear.app/sse" },
      auth: { kind: "oauth", scopes: ["read"] },
      agents: [
        { driver: CLAUDE, state: "needs-auth" },
        { driver: CODEX, state: "connected", signedIn: true },
      ],
    },
    {
      name: "GitHub",
      managed: false,
      transport: { type: "http", url: "https://api.githubcopilot.com/mcp/" },
      agents: [
        {
          driver: CLAUDE,
          state: "connected",
          tools: [{ name: "list_pull_requests", readOnly: true }],
        },
        { driver: CODEX, state: "configured" },
        { driver: OPENCODE, state: "configured" },
      ],
    },
    {
      name: "Sentry",
      managed: false,
      transport: { type: "http", url: "https://mcp.sentry.dev/mcp" },
      agents: [
        { driver: CLAUDE, state: "disabled" },
        { driver: CODEX, state: "disabled" },
        { driver: OPENCODE, state: "disabled" },
      ],
    },
    {
      name: "docs",
      managed: false,
      scope: "project",
      transport: { type: "stdio", command: "npx", args: ["-y", "project-docs-mcp"] },
      agents: [{ driver: CLAUDE, state: "configured" }],
    },
    zerops,
  ],
};

const proposal = {
  id: "proposal-postgres",
  kind: "mcp.add",
  summary: "Set up Postgres",
  reason: "To look up the checkout data",
  projectId: "p-amos",
  params: {
    scope: "mate",
    server: {
      name: "postgres",
      title: "Postgres",
      transport: { type: "stdio", command: "uvx", args: ["postgres-mcp"] },
      auth: { kind: "none" },
    },
    credentials: [
      {
        key: "DATABASE_URL",
        label: "Connection string",
        placement: "env",
      },
    ],
  },
} satisfies ComponentProps<typeof McpProposalCardContent>["proposal"];

export type McpFixtureProps = ComponentProps<typeof McpPanelBody>;

const idle: McpFixtureProps["state"] = { list: null, error: null, busy: false };
const refusal = "The Mate did not answer the request.";
const ignore = () => undefined;
const mateName = "Amos";

const settings = {
  act: async () => ({ ok: true }) as const,
  driver: null,
  focus: { server: "Linear" },
  mateName,
  onRetry: ignore,
  presentation: { kind: "sheet", close: ignore },
  signIn: async () => ({ ok: true, signIn: { kind: "signed-in" } }) as const,
  awaitSignIn: null,
  state: { ...idle, list: servers },
  writable: true,
} satisfies McpFixtureProps;

const conversation = { ...settings, driver: CLAUDE };
const signInPage = {
  kind: "open",
  url: "https://mcp.example.invalid/sign-in",
  flow: "design-sign-in",
} as const;

export const mcpFixtures = {
  default: settings,
  conversation,
  chief: { ...conversation, mateName: "Chief", presentation: { kind: "panel" } },
  "read-only": { ...settings, writable: false },
  loading: { ...settings, state: { ...idle, busy: true } },
  error: { ...settings, state: { ...idle, error: refusal } },
  offline: { ...settings, offline: true },
  empty: { ...settings, state: { ...idle, list: { agents: servers.agents, servers: [zerops] } } },
  "signed-in": { ...conversation, driver: CODEX },
  proposal: {
    ...conversation,
    focus: { server: "proposal:" + proposal.id },
    proposals: [
      {
        id: proposal.id,
        name: proposal.params.server.title,
        line: mateName + " proposes it",
        card: (
          <McpProposalCardContent
            agents={servers.agents}
            approveBlocked={undefined}
            busy={false}
            inTools
            mateName={mateName}
            onAdd={ignore}
            onDecline={ignore}
            proposal={proposal}
            status={{ kind: "proposed" }}
          />
        ),
      },
    ],
  },
  "action-refused": { ...settings, act: async () => ({ ok: false, message: refusal }) },
  "sign-in-mate": {
    ...conversation,
    signIn: async () => ({ ok: true, signIn: { ...signInPage, landing: "mate" } }),
  },
  "sign-in-paste": {
    ...conversation,
    signIn: async () => ({ ok: true, signIn: { ...signInPage, landing: "paste" } }),
  },
} satisfies Record<(typeof states.states)[number]["id"], McpFixtureProps>;
