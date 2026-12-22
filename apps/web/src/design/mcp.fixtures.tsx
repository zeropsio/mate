import { ProviderDriverKind, ProviderInstanceId, type McpServersList } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { McpPanelBody } from "~/components/mcp/McpPanel";
import { McpProposalCardContent } from "~/components/zerops/proposal/McpProposalCardContainer";

import type mateStates from "./mate-tools.states";
import type states from "./mcp.states";

const CLAUDE = ProviderDriverKind.make("claudeAgent");
const CODEX = ProviderDriverKind.make("codex");
const OPENCODE = ProviderDriverKind.make("opencode");
const GROK = ProviderDriverKind.make("grok");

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

const page = {
  act: async () => ({ ok: true }) as const,
  driver: null,
  focus: { server: "Linear" },
  mateName,
  onRetry: ignore,
  presentation: { kind: "panel" },
  signIn: async () => ({ ok: true, signIn: { kind: "signed-in" } }) as const,
  // The browser sign-in fixture stays open while the person is on the Mate's page.
  awaitSignIn: () => new Promise<never>(ignore),
  state: { ...idle, list: servers },
  writable: true,
} satisfies McpFixtureProps;

const conversation = { ...page, driver: CLAUDE } as const;
const signInPage = {
  kind: "open",
  url: "https://mcp.example.invalid/sign-in",
  flow: "design-sign-in",
} as const;

const none = { ...idle, list: { agents: servers.agents, servers: [zerops] } };

export const mcpFixtures = {
  default: page,
  conversation,
  "read-only": { ...page, writable: false },
  loading: { ...page, state: { ...idle, busy: true } },
  error: { ...page, state: { ...idle, error: refusal } },
  offline: { ...page, offline: true },
  empty: { ...page, state: none },
  // Claude Code's plugins bring servers of their own: two ask for a sign-in, one refuses Mate's.
  plugins: {
    ...conversation,
    focus: undefined,
    state: {
      ...idle,
      list: {
        ...servers,
        plugins: [
          {
            name: "Asana",
            plugin: "productivity",
            state: "failed",
            error: "Incompatible auth server: does not support dynamic client registration",
          },
          { name: "figma", plugin: "design", state: "needs-auth" },
          { name: "linear", plugin: "productivity", state: "needs-auth" },
          { name: "context7", plugin: "data", state: "connected" },
        ],
      },
    },
  },
  "signed-in": { ...conversation, driver: CODEX },
  // A Mate that says each login's sign-in: the conversation's Claude holds one, its second
  // Claude login and Codex (the crew's) still need one; Grok Build says none.
  "sign-in-each": {
    ...conversation,
    focus: { server: "Figma" },
    logins: [
      { id: "claudeAgent", agent: "claude-code", label: "" },
      { id: "claude-work", agent: "claude-code", label: "Work" },
      { id: "codex", agent: "codex", label: "" },
    ],
    state: {
      ...idle,
      list: {
        agents: [CLAUDE, CODEX, GROK],
        servers: [
          {
            name: "Figma",
            managed: false,
            transport: { type: "http", url: "https://mcp.figma.com/mcp" },
            agents: [
              {
                driver: CLAUDE,
                state: "connected",
                signIns: [
                  { instanceId: ProviderInstanceId.make("claudeAgent"), signIn: "signed-in" },
                  { instanceId: ProviderInstanceId.make("claude-work"), signIn: "needed" },
                ],
              },
              {
                driver: CODEX,
                state: "needs-auth",
                signedIn: false,
                signIns: [{ instanceId: ProviderInstanceId.make("codex"), signIn: "needed" }],
              },
              { driver: GROK, state: "configured" },
            ],
          },
          zerops,
        ],
      },
    },
  },
  proposal: {
    ...conversation,
    focus: { server: "proposal:" + proposal.id },
    proposals: [
      {
        id: proposal.id,
        name: proposal.params.server.title,
        line: mateName + " proposes it",
        reason: proposal.reason,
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
            signIns={[]}
            status={{ kind: "proposed" }}
          />
        ),
      },
    ],
  },
  "action-refused": { ...page, act: async () => ({ ok: false, message: refusal }) },
  "sign-in-mate": {
    ...conversation,
    signIn: async () => ({ ok: true, signIn: { ...signInPage, landing: "mate" } }),
  },
  "sign-in-paste": {
    ...conversation,
    signIn: async () => ({ ok: true, signIn: { ...signInPage, landing: "paste" } }),
  },
} satisfies Record<(typeof states.states)[number]["id"], McpFixtureProps>;

/** The same page in Mate Settings' column, under the Mate (`mate-tools.flow.tsx`). */
const settings = { ...page, presentation: { kind: "page" } } as const;
export const mateToolsFixtures = {
  default: settings,
  "read-only": { ...settings, writable: false },
  empty: { ...settings, state: none },
} satisfies Record<(typeof mateStates.states)[number]["id"], McpFixtureProps>;
