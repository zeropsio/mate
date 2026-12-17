import { ProviderDriverKind } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  mcpAskFace,
  mcpProgress,
  mcpProposalStatus,
  mcpProposalView,
  type McpProposal,
} from "./proposal/mcpProposal.logic";
import type { ProposalStage } from "./proposal/proposal.logic";

const CLAUDE = ProviderDriverKind.make("claudeAgent");

/** A server the person signs in to when asked, and one added with a key in a header. */
const LINEAR: McpProposal = {
  id: "mcp-linear",
  kind: "mcp.add",
  summary: "Set up Linear",
  projectId: "p-1",
  params: {
    scope: "mate",
    server: {
      name: "linear",
      title: "Linear",
      transport: { type: "http", url: "https://mcp.linear.app/mcp" },
      auth: { kind: "oauth" },
    },
    credentials: [],
  },
};
const FLORA: McpProposal = {
  ...LINEAR,
  id: "mcp-flora",
  summary: "Set up FLORA",
  params: {
    scope: "mate",
    server: {
      name: "flora",
      title: "FLORA",
      transport: { type: "http", url: "https://mcp.example.com/mcp" },
      auth: { kind: "header" },
    },
    credentials: [
      { key: "FLORA_KEY", label: "FLORA key", placement: "header", headerName: "X-Api-Key" },
    ],
  },
};

/** The Mate's list: both servers set up, Claude connected to each with 4 tools. */
const LIST = {
  agents: [CLAUDE],
  servers: [LINEAR, FLORA].map((proposal) => ({
    name: proposal.params.server.name,
    managed: false,
    transport: proposal.params.server.transport,
    agents: [
      {
        driver: CLAUDE,
        state: "connected" as const,
        tools: [1, 2, 3, 4].map((n) => ({ name: `t${n}` })),
      },
    ],
  })),
};

/** The card as it draws `proposal` at `stage` over the Mate's list: its steps, press and words. */
const card = (proposal: McpProposal, stage: ProposalStage) => {
  const status = mcpProposalStatus({
    proposal,
    stage,
    failure: undefined,
    list: LIST,
    driver: CLAUDE,
  });
  const view = mcpProposalView({
    proposal,
    mateName: "Amos",
    status,
    approveBlocked: undefined,
    agents: LIST.agents,
  });
  const { auth } = proposal.params.server;
  const face = mcpAskFace({
    view,
    status,
    busy: false,
    title: proposal.params.server.title,
    signsIn: auth.kind === "oauth" || auth.kind === "oauth-app",
    signInsTold: false,
    keyed: proposal.params.credentials.length > 0,
    by: null,
    at: null,
  });
  return {
    steps: mcpProgress(proposal, status, null)?.map((step) => [step.label, step.state]) ?? null,
    main: face.main?.label ?? null,
    state: face.state,
  };
};

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | if (status.kind === "declined" || status.kind === "already") return null; → if (status.kind === "declined") return null;
it("MN-MCPALREADY: An undecided MCP card whose server is set up on the Mate already draws no steps and no press and says only that it is set up already, and once decided done it says how the server stands; breaks: the card marks Add done and asks for a sign-in under a line saying it is set up already", () => {
  expect([card(LINEAR, "open"), card(FLORA, "open"), card(FLORA, "done")]).toEqual([
    {
      steps: null,
      main: null,
      state: { kind: "done", words: "Linear is set up here already", told: null },
    },
    {
      steps: null,
      main: null,
      state: { kind: "done", words: "FLORA is set up here already", told: null },
    },
    {
      steps: null,
      main: null,
      state: { kind: "done", words: "FLORA is connected for Claude · 4 tools", told: null },
    },
  ]);
});
