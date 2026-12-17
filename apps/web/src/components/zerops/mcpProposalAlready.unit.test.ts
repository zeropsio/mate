import { type McpServersList, ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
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
const card = (
  proposal: McpProposal,
  stage: ProposalStage,
  list: McpServersList = LIST,
  driver: ProviderDriverKind = CLAUDE,
) => {
  const status = mcpProposalStatus({
    proposal,
    stage,
    failure: undefined,
    list,
    driver,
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
    steps:
      mcpProgress(proposal, status, "Amos")?.map((step) => [
        step.label,
        step.state,
        ...(step.id === "sign-in" ? [step.detail, step.end ?? null] : []),
      ]) ?? null,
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

/**
 * The Mate's list with one agent's state for every server (Claude unless named): its sign-in, and
 * whether its logins run and report, where the Mate says them.
 */
const listWith = (
  agent: {
    readonly driver?: ProviderDriverKind;
    readonly state: "configured" | "connected";
    readonly signedIn?: boolean;
    /** Whether its one login runs a session now; absent: the Mate doesn't say. */
    readonly running?: boolean;
    readonly reportsState?: boolean;
  } | null,
): McpServersList => {
  const driver = agent?.driver ?? CLAUDE;
  const login = ProviderInstanceId.make(driver);
  return {
    ...LIST,
    servers: LIST.servers.map((server) => ({
      ...server,
      agents:
        agent === null
          ? []
          : [
              {
                driver,
                state: agent.state,
                ...(agent.signedIn === true
                  ? { signIns: [{ instanceId: login, signIn: "signed-in" as const }] }
                  : {}),
                ...(agent.running === undefined
                  ? {}
                  : { logins: [{ instanceId: login, running: agent.running }] }),
                ...(agent.reportsState === undefined ? {} : { reportsState: agent.reportsState }),
                tools: [1, 2, 3, 4].map((n) => ({ name: `t${n}` })),
              },
            ],
    })),
  };
};

const ADDED = ["Add Linear", "done"];

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | state: agent?.state ?? "configured", → state: "connected",
it("MN-MCPNOSESSION: A card for a server that signs in is never done before its sign-in: added while the Mate says no session of the agent runs, it waits with no press and its sign-in step says a message to the Mate opens it, and it is done once the agent connects or its login signed in; a key server is done once added; breaks: the card says the server is added and done while nobody signed in, and nothing on it moves", () => {
  expect([
    card(LINEAR, "done", listWith({ state: "configured", running: false })),
    card(LINEAR, "done", listWith({ state: "configured", running: false, signedIn: true })),
    card(LINEAR, "done", listWith({ state: "connected", running: true })),
    card(FLORA, "done", listWith({ state: "configured", running: false })),
  ]).toEqual([
    {
      steps: [
        ADDED,
        [
          "Sign in to Linear for Claude",
          "now",
          "Sign-in opens here once Amos's Claude runs. Send Amos a message to start it.",
          null,
        ],
      ],
      main: null,
      state: { kind: "waiting" },
    },
    {
      steps: [ADDED, ["Sign in to Linear", "done", "as you", "Signed in"]],
      main: null,
      state: { kind: "done", words: "Linear is added for Claude", told: null },
    },
    {
      steps: [ADDED, ["Sign in to Linear", "done", "as you", "Signed in"]],
      main: null,
      state: { kind: "done", words: "Linear is connected for Claude · 4 tools", told: null },
    },
    {
      steps: null,
      main: null,
      state: { kind: "done", words: "FLORA is added for Claude", told: null },
    },
  ]);
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | const runs = agent?.logins === undefined || agent.logins.some((login) => login.running); → const runs = agent?.logins?.some((login) => login.running) === true;
it("MN-MCPCHECKING: A card for a server that signs in, added while a session of the agent runs but hasn't said how the server stands, or where the Mate doesn't say whether one runs, is being checked with no press, never told to send a message; breaks: a running Claude whose report was late, or an older Mate, has the person message the Mate for nothing", () => {
  const checking = {
    steps: [ADDED, ["Sign in to Linear", "now", "as you", null]],
    main: null,
    state: { kind: "working", words: "Checking Linear for Claude…", pressed: null },
  };
  expect([
    card(LINEAR, "done", listWith({ state: "configured", running: true })),
    card(LINEAR, "done", listWith({ state: "configured" })),
  ]).toEqual([checking, checking]);
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | reportsState: agent?.reportsState, → reportsState: undefined,
it("MN-MCPUNREPORTED: A card for a server that signs in, added for an agent that reports no server state (Grok Build), is done at once and says that agent doesn't report its sign-in here; breaks: Grok Build's card waits forever on a sign-in it can never show", () => {
  const GROK = ProviderDriverKind.make("grok");
  expect(
    card(
      LINEAR,
      "done",
      listWith({ driver: GROK, state: "configured", running: true, reportsState: false }),
      GROK,
    ).state,
  ).toEqual({
    kind: "done",
    words: "Linear is added for Grok Build; Grok Build doesn't report its sign-in here",
    told: null,
  });
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | if (status.kind === "set-up" && status.unreported !== null) return [addStep]; → if (status.kind === "set-up" && status.unreported === "") return [addStep];
it("MN-MCPUNTRACKED: A card for an agent that reports no server state draws Add alone, never a sign-in step Mate can't follow; breaks: Grok Build's card ticks a sign-in nobody saw happen", () => {
  const GROK = ProviderDriverKind.make("grok");
  expect(
    card(
      LINEAR,
      "done",
      listWith({ driver: GROK, state: "configured", running: true, reportsState: false }),
      GROK,
    ).steps,
  ).toEqual([ADDED]);
});
