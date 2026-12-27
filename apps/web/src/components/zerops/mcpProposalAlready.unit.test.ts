import { type McpServersList, ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { buildMcpRows, mcpProposalStands } from "../mcp/McpServers.logic";
import {
  mcpAddedInPart,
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

/** A Mate that keeps its cards' adds and has no server set up: how Linear's card stands there. */
const kept = (stage: ProposalStage, adds: NonNullable<McpServersList["adds"]>, readSince = false) =>
  mcpProposalStatus({
    proposal: LINEAR,
    stage,
    failure: undefined,
    list: { agents: [CLAUDE], servers: [], adds },
    readSince,
    driver: CLAUDE,
  });

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | return input.readSince === true → return input.readSince === undefined
it("MN-MCPADDEND: An approved MCP card on a Mate that keeps its adds is Adding until the Mate's list is read after the approval, then says the Mate's own end, and offers Add again when it failed or never reached the Mate; breaks: a tab closed during Add leaves the card at Adding or 'not seen' for every person, with nothing to press", () => {
  const failed = { proposal: LINEAR.id, state: "failed" as const, message: "Config is broken." };
  expect([
    kept("open", []),
    kept("running", []),
    kept("unseen", [], true),
    kept("unseen", [failed]),
    kept("unseen", [{ proposal: LINEAR.id, state: "added" }]),
  ]).toEqual([
    { kind: "proposed" },
    { kind: "adding" },
    { kind: "add-failed", words: "It never reached the Mate.", again: true },
    { kind: "add-failed", words: "Config is broken.", again: true },
    { kind: "gone" },
  ]);
  const { state, main } = card(LINEAR, "unseen", {
    agents: [CLAUDE],
    servers: [],
    adds: [failed],
  });
  expect(state).toEqual({ kind: "failed", words: expect.stringContaining("Config is broken.") });
  expect(main).toBe("Add Linear");
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | return list.agents.every((driver) => has.has(driver)) ? undefined : add.message; → return undefined;
it("MN-MCPADDPART: An Add that took for some of the Mate's agents and not for others keeps the Mate's words on the card, and says nothing once every agent has the server; breaks: the card reads added while Codex never got the tool, and nobody hears why", () => {
  const message = "linear was added for Claude, not for the rest. Codex's config is broken.";
  const adds = [{ proposal: LINEAR.id, state: "failed" as const, message }];
  const CODEX = ProviderDriverKind.make("codex");
  expect([
    mcpAddedInPart(LINEAR, { ...LIST, agents: [CLAUDE, CODEX], adds }),
    mcpAddedInPart(LINEAR, { ...LIST, adds }),
    mcpAddedInPart(LINEAR, { ...LIST, agents: [CLAUDE, CODEX], servers: [], adds }),
  ]).toEqual([message, undefined, undefined]);
});

// witness: apps/web/src/components/mcp/McpServers.logic.ts | return readSince && list?.adds → return !readSince && list?.adds
it("MN-MCPADDTOOLS: The Tools view shows a proposal as the Mate's own record of its Add says, over a decision HQ still holds as running, and as HQ's decision says on a Mate that keeps none; an approval of which the Mate, read since, holds no Add is one it couldn't add, as on its card; breaks: a tool added with the tab closed, or one that never reached the Mate, stays at Adding in Tools", () => {
  const list = (state: "added" | "failed") => ({
    ...LIST,
    adds: [{ proposal: LINEAR.id, state }],
  });
  expect([
    mcpProposalStands(LINEAR.id, "running", list("added"), true),
    mcpProposalStands(LINEAR.id, "running", list("failed"), true),
    mcpProposalStands(LINEAR.id, "running", { ...LIST, adds: [] }, false),
    mcpProposalStands(LINEAR.id, "running", { ...LIST, adds: [] }, true),
    mcpProposalStands(LINEAR.id, "running", LIST, true),
    mcpProposalStands(LINEAR.id, undefined, null, true),
    mcpProposalStands(LINEAR.id, "failed", LIST, true),
    mcpProposalStands(LINEAR.id, "declined", list("failed"), true),
  ]).toEqual(["ended", "failed", "adding", "failed", "adding", "proposed", "failed", "ended"]);
});

// witness: packages/client-runtime/src/zerops/mcpFinished.ts | agents.map((agent) => agent.driver) → entry.agents.map((agent) => agent.driver)
it("MN-MCPCONNECTED: The MCP card names only the connected agent in either order; breaks: a configured agent appears connected too", () => {
  const driver = ProviderDriverKind.make("codex");
  const connected = { driver, state: "connected" as const, tools: [{ name: "search" }] };
  const configured = { driver: CLAUDE, state: "configured" as const };
  for (const agents of [
    [connected, configured],
    [configured, connected],
  ]) {
    const list = {
      agents: agents.map((agent) => agent.driver),
      servers: LIST.servers.map((server) => ({ ...server, agents })),
    };
    for (const stage of ["running", "unseen", "done"] as const) {
      expect(card(FLORA, stage, list, driver).state).toMatchObject({
        words: "FLORA is connected for Codex · 1 tool",
      });
    }
  }
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | tools: connected.toolCount, → tools: connected.toolCount ?? 0,
it("MN-MCPTOOLCOUNT: The MCP card distinguishes an unreported tool list from an empty one; breaks: OpenCode appears to have zero tools", () => {
  for (const [driver, report, words] of [
    ["opencode", {}, "FLORA is connected for OpenCode"],
    ["codex", { tools: [] }, "FLORA is connected for Codex · 0 tools"],
  ] as const) {
    const kind = ProviderDriverKind.make(driver);
    const agents = [{ driver: kind, state: "connected" as const, ...report }];
    const list = {
      agents: [kind],
      servers: LIST.servers.map((server) => ({ ...server, agents })),
    };
    expect(card(FLORA, "done", list, kind).state).toMatchObject({ words });
  }
});

// witness: apps/web/src/components/mcp/McpServers.logic.ts | toolCount: connectedAgents(entry).toolCount, → toolCount: entry.agents[0]?.tools?.length,
it("MN-MCPMARKS: Tools shows the connected agent's count even when another agent comes first; breaks: the row loses the tool count", () => {
  const driver = ProviderDriverKind.make("codex");
  const agents = [
    { driver: CLAUDE, state: "configured" as const },
    { driver, state: "connected" as const, tools: [{ name: "search" }] },
  ];
  const list = {
    agents: [CLAUDE, driver],
    servers: LIST.servers.map((server) => ({ ...server, agents })),
  };
  expect(buildMcpRows(list, driver, true)[0]).toMatchObject({
    right: { words: "1 tool" },
    marks: [{ label: "Codex: connected" }, { label: "Claude: set up" }],
  });
});
