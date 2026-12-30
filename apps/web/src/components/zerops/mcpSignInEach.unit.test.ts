import { ProviderDriverKind, ProviderInstanceId, type McpServersList } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mcpFixtures } from "../../design/mcp.fixtures";
import { buildMcpRows } from "../mcp/McpServers.logic";
import {
  mcpAskFace,
  mcpProgress,
  mcpProposalStatus,
  mcpProposalView,
  type McpProposal,
} from "./proposal/mcpProposal.logic";
import { mcpServerSignIns, type McpLogins } from "../mcp/mcpSignIns";

const CLAUDE = ProviderDriverKind.make("claudeAgent");

/** A proposal for a server that signs in when asked, added by the person (`done`). */
const proposalFor = (name: string): McpProposal => ({
  id: `mcp-${name}`,
  kind: "mcp.add",
  summary: `Set up ${name}`,
  projectId: "p-1",
  params: {
    scope: "mate",
    server: {
      name,
      title: name,
      transport: { type: "http", url: "https://mcp.example.com/mcp" },
      auth: { kind: "oauth" },
    },
    credentials: [],
  },
});

const primary = ProviderInstanceId.make("codex");
const second = ProviderInstanceId.make("codex-work");
const driver = ProviderDriverKind.make("codex");

function loginCard(instanceId: ProviderInstanceId | null, signedIn: boolean, reverse: boolean) {
  const proposal = proposalFor("search");
  const idle = { instanceId: primary, running: false };
  const active = { instanceId: second, running: true };
  const list: McpServersList = {
    agents: [driver],
    servers: [
      {
        name: "search",
        transport: proposal.params.server.transport,
        managed: false,
        agents: [
          {
            driver,
            state: "configured",
            reportsState: true,
            logins: reverse ? [active, idle] : [idle, active],
            ...(signedIn
              ? { signIns: [{ instanceId: second, signIn: "signed-in" as const }] }
              : {}),
          },
        ],
      },
    ],
  };
  const input = { proposal, stage: "done" as const, failure: undefined, list, driver, instanceId };
  const status = mcpProposalStatus(input);
  const signIns = mcpServerSignIns(list, "search", driver, []);
  const steps = mcpProgress(proposal, status, "Mate", signIns);
  return { kind: status.kind, steps: steps?.map((step) => step.state) };
}

// witness: packages/client-runtime/src/zerops/mcpFinished.ts | agent?.signIns?.find(matches)?.signIn → agent?.signIns?.[0]?.signIn
it("MN-MCPLOGIN: A second login's sign-in completes only its own step. Otherwise the card finishes while the proposing login still needs a session.", () => {
  for (const reverse of [false, true]) {
    expect(loginCard(primary, true, reverse)).toEqual({
      kind: "no-session",
      steps: ["done", "done", "now"],
    });
    expect(loginCard(second, true, reverse)).toEqual({ kind: "set-up", steps: ["done", "done"] });
    expect(loginCard(null, true, reverse).kind).toBe("checking");
  }
});

// witness: packages/client-runtime/src/zerops/mcpFinished.ts | agent?.logins?.find(matches)?.running → agent?.logins?.[0]?.running
it("MN-MCPIDLE: Only the proposing login's session can open its sign-in. A running sibling would hide the prompt to start it.", () => {
  for (const reverse of [false, true]) {
    expect(loginCard(primary, false, reverse).kind).toBe("no-session");
    expect(loginCard(second, false, reverse).kind).toBe("checking");
    expect(loginCard(null, false, reverse).kind).toBe("checking");
  }
});

/** The card in a Codex conversation whose server only Claude Code took. */
function otherCard(
  logins: ReadonlyArray<{ readonly instanceId: ProviderInstanceId; readonly running: boolean }>,
  signedIn: boolean,
) {
  const proposal = proposalFor("search");
  const held = logins.at(-1)!.instanceId;
  return mcpProposalStatus({
    proposal,
    stage: "done",
    failure: undefined,
    driver,
    instanceId: primary,
    list: {
      agents: [CLAUDE, driver],
      servers: [
        {
          name: "search",
          transport: proposal.params.server.transport,
          managed: false,
          agents: [
            {
              driver: CLAUDE,
              state: "configured",
              reportsState: true,
              logins,
              ...(signedIn
                ? { signIns: [{ instanceId: held, signIn: "signed-in" as const }] }
                : {}),
            },
          ],
        },
      ],
    },
  });
}

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | instanceId: login?.instanceId ?? null → instanceId: null
it("MN-MCPOTHER: Where the conversation's agent can't take the server, the card finishes by the sign-in of the agent that has it and says when none of its sessions runs; breaks: the card says Checking for good after the person signed in", () => {
  const personal = { instanceId: ProviderInstanceId.make("claudeAgent"), running: false };
  const work = { instanceId: ProviderInstanceId.make("claude-work"), running: true };
  expect(otherCard([personal, work], true)).toMatchObject({
    kind: "set-up",
    agents: ["Claude"],
  });
  expect(otherCard([personal], false)).toEqual({ kind: "no-session", agent: "Claude" });
  expect(otherCard([personal, work], false).kind).toBe("checking");
});

// witness: apps/web/src/components/mcp/mcpSignIns.ts | signer.instanceId === instanceId ? 2 → signer.instanceId === instanceId ? 1
it("MN-MCPOWNFIRST: With two logins of one agent waiting, the card's Sign in opens the proposing login's; breaks: the person signs in the other login and the card still waits", () => {
  const proposal = proposalFor("search");
  const status = mcpProposalStatus({
    proposal,
    stage: "done",
    failure: undefined,
    driver,
    instanceId: second,
    list: {
      agents: [driver],
      servers: [
        {
          name: "search",
          transport: proposal.params.server.transport,
          managed: false,
          agents: [
            {
              driver,
              state: "needs-auth",
              signIns: [
                { instanceId: primary, signIn: "needed" },
                { instanceId: second, signIn: "needed" },
              ],
            },
          ],
        },
      ],
    },
  });
  expect(status).toMatchObject({ kind: "needs-sign-in", signer: { instanceId: second } });
});

/** The card for `name` in a conversation on Claude Code, as the Mate's list stands. */
const card = (
  name: string,
  list: NonNullable<(typeof mcpFixtures)["conversation"]["state"]["list"]>,
  logins: McpLogins = [],
) => {
  const proposal = proposalFor(name);
  const status = mcpProposalStatus({
    proposal,
    stage: "done",
    failure: undefined,
    list,
    driver: CLAUDE,
    instanceId: ProviderInstanceId.make("claudeAgent"),
    logins,
  });
  const signIns = mcpServerSignIns(list, name, CLAUDE, logins);
  const view = mcpProposalView({
    proposal,
    mateName: "Amos",
    status,
    approveBlocked: undefined,
    agents: list.agents,
  });
  const face = mcpAskFace({
    view,
    status,
    busy: false,
    title: name,
    signsIn: true,
    signInsTold: signIns.length > 0,
    keyed: false,
    by: null,
    at: null,
  });
  const steps = mcpProgress(proposal, status, "Amos", signIns);
  return {
    main: face.main,
    cannot: view.addPreview({}).cannot,
    steps: steps?.map((step) => [step.label, step.detail, step.state, step.signer?.agent ?? null]),
  };
};

// witness: apps/web/src/components/mcp/mcpSignIns.ts | own.length > 1 && label !== "" → false
it("MN-SIGNINEACH: Where the Mate says each login's sign-in, Tools offers Sign in for each login that needs one and Sign out for each that holds one, and the proposal card lists a Sign in for each, naming a login where its agent has more than one, staying open until every one is; breaks: a crew's Codex, or a second Claude login, can never be signed in from a conversation on Claude", () => {
  const { logins, state } = mcpFixtures["sign-in-each"];
  const list = state.list;
  const figma = buildMcpRows(list, CLAUDE, true, logins).find((row) => row.name === "Figma");
  expect(figma?.right).toEqual({
    kind: "action",
    action: "signIn",
    label: "Sign in for Claude · Work",
  });
  expect(figma?.actions.signInFor?.instanceId).toBe("claude-work");
  expect(figma?.signIns.map((item) => [item.signer.agent, item.press])).toEqual([
    ["Claude", "signOut"],
    ["Claude · Work", "signIn"],
    ["Codex", "signIn"],
  ]);
  expect(card("Figma", list, logins)).toEqual({
    main: {
      label: "Sign in to Figma for Claude · Work",
      does: "signIn",
      signer: figma?.actions.signInFor,
    },
    cannot: null,
    steps: [
      ["Add Figma", "mcp.example.com/mcp", "done", null],
      ["Sign in to Figma for Claude", "as you", "done", null],
      ["Sign in to Figma for Claude · Work", "as you", "now", null],
      ["Sign in to Figma for Codex", "as you", "next", "Codex"],
    ],
  });
});

// witness: apps/web/src/components/mcp/McpServers.logic.ts | const each = signIns.length > 0; → const each = signIns.length >= 0;
it("MN-SIGNINOLDMATE: A Mate that says no agent's own sign-in gets Tools and the card as before: Sign in for the conversation's agent alone, its press naming no agent; breaks: an older Mate's tool shows nothing to sign in, or is sent an agent it can't read", () => {
  const list = mcpFixtures.conversation.state.list;
  const linear = buildMcpRows(list, CLAUDE, true).find((row) => row.name === "Linear");
  expect(linear?.right).toEqual({ kind: "action", action: "signIn", label: "Sign in" });
  expect([linear?.actions.signIn, linear?.actions.signInFor, linear?.signIns]).toEqual([
    "new",
    null,
    [],
  ]);
  expect(card("Linear", list)).toEqual({
    main: { label: "Sign in to Linear", does: "signIn", signer: null },
    cannot: null,
    steps: [
      ["Add Linear", "mcp.example.com/mcp", "done", null],
      ["Sign in to Linear", "as you; Claude uses your access", "now", null],
    ],
  });
});

// witness: apps/web/src/components/mcp/McpServers.logic.ts | remote && !oauth && → remote &&
it("MN-SIGNINHEADERS: A server its config signs in with OAuth offers Sign in though it is sent headers too, and one sent a key alone offers Add key; breaks: Tools asks for a key the server never takes", () => {
  const auths = [
    { kind: "oauth" as const, scopes: [] },
    { kind: "oauth-app" as const, clientId: "app", secret: true, scopes: [] },
    undefined,
  ];
  const offered = auths.map((auth) => {
    const list: McpServersList = {
      agents: [CLAUDE],
      servers: [
        {
          name: "search",
          transport: { type: "http", url: "https://mcp.example.com/mcp" },
          managed: false,
          secretNames: ["X-Team"],
          ...(auth === undefined ? {} : { auth }),
          agents: [{ driver: CLAUDE, state: "needs-auth" }],
        },
      ],
    };
    return buildMcpRows(list, CLAUDE, true)[0]?.right;
  });
  expect(offered).toEqual([
    { kind: "action", action: "signIn", label: "Sign in" },
    { kind: "action", action: "signIn", label: "Sign in" },
    { kind: "action", action: "addKey", label: "Add key" },
  ]);
});
