import { ProviderDriverKind, type McpServersList } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { McpPanelBody } from "~/components/mcp/McpPanel";
import { ObserveLineBody } from "~/components/mcp/ObserveCredentialControl";
import { McpProposalCardContent } from "~/components/zerops/proposal/McpProposalCardContainer";

import type states from "./mcp.states";

const CLAUDE = ProviderDriverKind.make("claudeAgent");
const CODEX = ProviderDriverKind.make("codex");
const CURSOR = ProviderDriverKind.make("cursor");
const OPENCODE = ProviderDriverKind.make("opencode");

const servers: McpServersList = {
  agents: [CLAUDE, CODEX, CURSOR],
  servers: [
    {
      name: "playwright",
      managed: false,
      transport: { type: "stdio", command: "npx", args: ["-y", "@playwright/mcp@latest"] },
      agents: [
        {
          driver: CLAUDE,
          state: "connected",
          tools: [
            { name: "browser_navigate", description: "Navigate to a URL", readOnly: false },
            { name: "browser_snapshot", description: "Capture the page", readOnly: true },
            { name: "browser_close", destructive: true },
          ],
        },
        {
          driver: CODEX,
          state: "failed",
          error: "MCP client for `playwright` failed to start: request timed out",
        },
        { driver: CURSOR, state: "configured" },
      ],
    },
    {
      name: "zerops",
      managed: true,
      transport: { type: "stdio", command: "/usr/local/bin/zcp", args: ["mcp"] },
      agents: [
        {
          driver: CLAUDE,
          state: "connected",
          tools: [
            { name: "zerops_discover", readOnly: true },
            { name: "zerops_deploy", readOnly: false, destructive: false },
          ],
        },
        { driver: CODEX, state: "connected" },
        { driver: CURSOR, state: "configured" },
      ],
    },
    {
      name: "github",
      managed: false,
      transport: { type: "http", url: "https://api.githubcopilot.com/mcp/" },
      agents: [
        { driver: CLAUDE, state: "needs-auth" },
        { driver: CODEX, state: "needs-auth" },
        { driver: CURSOR, state: "configured" },
      ],
    },
    {
      name: "postgres",
      managed: false,
      transport: {
        type: "stdio",
        command: "uvx",
        args: ["postgres-mcp", "--access-mode=restricted"],
      },
      agents: [
        {
          driver: CLAUDE,
          state: "failed",
          error: "connection refused: db:5432",
        },
        {
          driver: CODEX,
          state: "failed",
          error: "connection refused: db:5432",
        },
        { driver: CURSOR, state: "configured" },
      ],
    },
    {
      name: "sentry",
      managed: false,
      transport: { type: "http", url: "https://mcp.sentry.dev/mcp" },
      agents: [
        { driver: CLAUDE, state: "disabled" },
        { driver: CODEX, state: "disabled" },
        { driver: CURSOR, state: "disabled" },
      ],
    },
    {
      name: "linear",
      managed: false,
      transport: { type: "http", url: "https://mcp.linear.app/sse" },
      secretNames: ["Authorization"],
      agents: [{ driver: CLAUDE, state: "connecting" }],
    },
    {
      name: "context7",
      managed: false,
      scope: "project",
      transport: { type: "http", url: "https://mcp.context7.com/mcp" },
      agents: [
        {
          driver: CLAUDE,
          state: "connected",
          tools: [
            { name: "resolve-library-id", readOnly: true },
            { name: "get-library-docs", readOnly: true },
          ],
        },
        { driver: CODEX, state: "connected" },
        { driver: CURSOR, state: "configured" },
      ],
    },
  ],
};

const tool = (name: string, readOnly: boolean) => ({ name, readOnly });

const mateServers: McpServersList = {
  agents: [CLAUDE, CODEX],
  servers: [
    {
      name: "zerops",
      managed: true,
      transport: { type: "stdio", command: "zcp", args: ["serve"] },
      agents: [
        {
          driver: CLAUDE,
          state: "connected",
          tools: [
            ...[
              "discover",
              "events",
              "logs",
              "browser",
              "verify",
              "export",
              "knowledge",
              "workflow",
            ].map((each) => tool(`zerops_${each}`, true)),
            ...["deploy", "env", "manage", "dev_server", "import", "delete"].map((each) =>
              tool(`zerops_${each}`, false),
            ),
          ],
        },
        { driver: CODEX, state: "connected" },
      ],
    },
    {
      name: "sentry",
      managed: false,
      transport: { type: "http", url: "https://mcp.sentry.dev/mcp" },
      agents: [
        { driver: CLAUDE, state: "needs-auth" },
        { driver: CODEX, state: "needs-auth" },
      ],
    },
    {
      name: "linear",
      managed: false,
      transport: { type: "http", url: "https://mcp.linear.app/mcp" },
      auth: { kind: "oauth", scopes: [] },
      agents: [
        {
          driver: CLAUDE,
          state: "connected",
          tools: [
            ...[
              "list_issues",
              "get_issue",
              "list_comments",
              "list_projects",
              "list_teams",
              "list_users",
              "search",
            ].map((each) => tool(each, true)),
            ...["create_issue", "update_issue", "create_comment"].map((each) => tool(each, false)),
          ],
        },
        { driver: CODEX, state: "connected" },
      ],
    },
    {
      name: "deepwiki",
      managed: false,
      transport: { type: "sse", url: "https://mcp.deepwiki.com/sse" },
      cannot: [{ driver: CODEX, reason: "Codex can't use SSE servers." }],
      agents: [
        {
          driver: CLAUDE,
          state: "connected",
          tools: ["read_wiki_structure", "read_wiki_contents", "ask_question"].map((each) =>
            tool(each, true),
          ),
        },
      ],
    },
    {
      name: "postgres",
      managed: false,
      transport: {
        type: "stdio",
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-postgres"],
      },
      secretNames: ["DATABASE_URL"],
      agents: [
        { driver: CLAUDE, state: "disabled" },
        { driver: CODEX, state: "disabled" },
      ],
    },
  ],
};

const github = {
  id: "proposal-github",
  kind: "mcp.add",
  summary: "Set up GitHub",
  reason: "To open pull requests for the checkout fixes",
  projectId: "p-juno",
  params: {
    scope: "mate",
    server: {
      name: "github",
      title: "GitHub",
      transport: { type: "http", url: "https://api.githubcopilot.com/mcp/" },
      auth: { kind: "header" },
    },
    credentials: [
      {
        key: "GITHUB_TOKEN",
        label: "GitHub token (read-only is enough)",
        placement: "header",
        headerName: "Authorization",
        prefix: "Bearer ",
      },
    ],
  },
} satisfies ComponentProps<typeof McpProposalCardContent>["proposal"];

export type McpFixtureProps = ComponentProps<
  typeof McpPanelBody<
    ComponentProps<typeof ObserveLineBody>,
    ComponentProps<typeof McpProposalCardContent>
  >
>;

const idle: McpFixtureProps["state"] = {
  list: null,
  error: null,
  busy: false,
  appliedSeq: 0,
  inFlight: [],
};
const refusal = "Not built yet.";
const ignore = () => {};
const mateName = "Juno";

const common = {
  act: async () => ({ ok: true }) as const,
  driver: CLAUDE,
  mateName,
  observe: {
    View: ObserveLineBody,
    props: {
      authorize: ignore,
      available: true,
      personName: () => "Dana",
      press: null,
      state: {
        metadata: {
          state: "known",
          value: { authorized: true, userId: "p", expiresAt: "2026-12-04T10:00:00Z" },
          stale: false,
        },
      },
    },
  },
  onRetry: ignore,
  signIn: async () => ({ ok: true, signIn: { kind: "signed-in" } }) as const,
} satisfies Omit<McpFixtureProps, "state">;

const list = { ...common, state: { ...idle, list: servers } };
const withProposal = {
  ...common,
  state: { ...idle, list: mateServers },
  proposals: [
    {
      id: github.id,
      name: github.params.server.name,
      reason: github.reason,
      card: {
        View: McpProposalCardContent,
        props: {
          agents: mateServers.agents,
          approveBlocked: undefined,
          busy: false,
          mateName,
          onAdd: ignore,
          onDecline: ignore,
          proposal: github,
          signing: { phase: "idle" },
          status: { kind: "proposed" },
        },
      },
    },
  ],
} satisfies McpFixtureProps;
const signInPage = {
  kind: "open",
  url: "https://mcp.example.invalid/sign-in",
  flow: "design-sign-in",
} as const;

export const mcpFixtures = {
  default: withProposal,
  list,
  loading: { ...common, state: { ...idle, busy: true } },
  error: { ...common, state: { ...idle, error: refusal } },
  stale: { ...list, state: { ...list.state, error: refusal } },
  busy: { ...list, state: { ...list.state, busy: true } },
  empty: { ...common, state: { ...idle, list: { agents: servers.agents, servers: [] } } },
  "agent-codex": { ...withProposal, driver: CODEX },
  "agent-cursor": { ...withProposal, driver: CURSOR },
  "agent-opencode": { ...withProposal, driver: OPENCODE },
  configured: { ...list, driver: CURSOR },
  fail: {
    ...list,
    act: async () => ({ ok: false, message: refusal }),
    signIn: async () => ({ ok: false, message: refusal }),
  },
  "sign-in-mate": {
    ...list,
    signIn: async () => ({ ok: true, signIn: { ...signInPage, landing: "mate" } }),
  },
  "sign-in-paste": {
    ...list,
    signIn: async () => ({ ok: true, signIn: { ...signInPage, landing: "paste" } }),
  },
} satisfies Record<(typeof states.states)[number]["id"], McpFixtureProps>;
