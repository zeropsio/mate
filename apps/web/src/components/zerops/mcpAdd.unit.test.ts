import { ProviderDriverKind } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { BLANK_SIGN_IN, mcpAppRedirects, mcpWhere, readMcpAddForm } from "../mcp/McpServers.logic";
import { mcpAddInput, mcpProposalView, type McpProposal } from "./proposal/mcpProposal.logic";

const claude = ProviderDriverKind.make("claudeAgent");
const openCode = ProviderDriverKind.make("opencode");
const ownApp = (type: "http" | "sse"): McpProposal => ({
  id: "mcp-example",
  kind: "mcp.add",
  summary: "Set up Example",
  projectId: "p-1",
  params: {
    scope: "mate",
    server: {
      name: "example",
      title: "Example",
      transport: { type, url: `https://mcp.example.com/${type}` },
      auth: { kind: "oauth-app" },
    },
    credentials: [],
  },
});
const values = (secret: string) => ({
  "oauth-app:clientId": "client",
  "oauth-app:clientSecret": secret,
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | if (blocked !== null) return { refused: blocked }; → if (blocked !== null && agents.length === 0) return { refused: blocked };
it("MN-MCPFIT: One installed agent must accept both the proposed transport and the app secret before Add can send them", () => {
  for (const [type, secret, accepts] of [
    ["http", "", [true, true, true]],
    ["http", "value", [false, true, true]],
    ["sse", "", [true, false, true]],
    ["sse", "value", [false, false, false]],
  ] as const) {
    const add = (list: ProviderDriverKind[]) => mcpAddInput(ownApp(type), values(secret), list);
    const installed = [[claude], [openCode], [claude, openCode]];
    expect(installed.map((list) => "input" in add(list))).toEqual(accepts);
    expect("input" in add([openCode, claude])).toBe(accepts[2]);
  }
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | mcpAppRedirects(support.eligible) → mcpAppRedirects(agents)
it("MN-MCPREDIRECT: The proposal asks for redirect addresses only for agents that can use the server", () => {
  const view = mcpProposalView({
    proposal: ownApp("sse"),
    mateName: "Mate",
    status: { kind: "proposed" },
    approveBlocked: undefined,
    agents: [claude, openCode],
  });
  const redirects = (secret: string) =>
    view.addPreview(values(secret)).redirects.map((each) => each.agent);
  expect(redirects("")).toEqual(["Claude"]);
  expect(redirects("value")).toEqual([]);
  expect(redirects("  ")).toEqual(["Claude"]);
});

// witness: apps/web/src/components/mcp/McpServers.logic.ts | return eligible.flatMap((driver) => { → return agents.flatMap((driver) => {
it("MN-MCPEDITREDIRECT: Edit lists redirects only for agents that accept the transport and the app secret", () => {
  for (const [sse, stored, clientSecret, ports] of [
    [true, false, "", ["33418"]],
    [true, false, "value", []],
    [false, false, "", ["33418", "33419"]],
    [false, false, "value", ["33419"]],
    [false, true, "", ["33419"]],
  ] as const) {
    const config = {
      kind: "url",
      url: "https://mcp.example.com",
      ...(sse ? { sse: true as const } : {}),
    } as const;
    const auth = { kind: "oauth-app", clientId: "client", scopes: [], secret: stored } as const;
    const fields = {
      ...BLANK_SIGN_IN,
      choice: "oauth-app" as const,
      clientId: "client",
      clientSecret,
    };
    const redirects = mcpAppRedirects([claude, openCode], { row: { config, auth }, fields });
    expect(redirects.map(({ url }) => new URL(url).port)).toEqual(ports);
  }
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | blocked: input.approveBlocked ?? blocked, → blocked: input.approveBlocked ?? (groups.size > 1 ? null : blocked),
it("MN-MCPSECRET: Entering or clearing an app secret changes which agents the card names and whether Add or Add again can run", () => {
  for (const status of [
    { kind: "proposed" },
    { kind: "add-failed", words: "Failed", again: true },
  ] as const) {
    const view = mcpProposalView({
      proposal: ownApp("sse"),
      mateName: "Mate",
      status,
      approveBlocked: undefined,
      agents: [openCode, claude],
    });
    const withSecret = view.addPreview(values("value"));
    expect(withSecret.blocked).not.toBeNull();
    expect(withSecret.cannot).toContain("Claude");
    expect(withSecret.cannot).toContain("OpenCode");
    const cleared = view.addPreview(values(""));
    expect(cleared.blocked).toBeNull();
    expect(cleared.cannot).not.toContain("Claude");
  }
});

// witness: apps/web/src/components/zerops/proposal/mcpProposal.logic.ts | if (!proposed || agents === null) { → if (!proposed || agents === null || agents.length === 0) {
it("MN-MCPWAIT: The proposal waits for the agent list and still blocks Add if the list arrives empty", () => {
  const preview = (agents: ProviderDriverKind[] | null) =>
    mcpProposalView({
      proposal: ownApp("http"),
      mateName: "Mate",
      status: { kind: "proposed" },
      approveBlocked: agents === null ? "Reading" : undefined,
      agents,
    }).addPreview(values(""));
  expect(preview(null).blocked).toBe("Reading");
  expect(preview([]).blocked).not.toBeNull();
  expect(preview([claude]).blocked).toBeNull();
});

const tools = (path: string, clientId: string) =>
  readMcpAddForm(
    {
      ...mcpWhere(`https://mcp.example.com/${path}`).form,
      name: "example",
      extra: "",
      signIn: { ...BLANK_SIGN_IN, choice: "oauth-app", clientId, clientSecret: "value" },
    },
    [],
    [claude, openCode],
  );

// witness: apps/web/src/components/mcp/McpServers.logic.ts | support?.blocked !== null → support === null
it("MN-MCPTOOLS: Tools can add an app with a secret over HTTP through OpenCode but cannot send it over SSE", () => {
  expect(tools("sse", "client").ok).toBe(false);
  const http = tools("mcp", "client");
  expect(http.ok).toBe(true);
  expect(http.support?.eligible).toEqual([openCode]);
});

// witness: apps/web/src/components/mcp/McpServers.logic.ts | const auth = signIn?.auth; → const auth = signIn?.ok ? signIn.auth : undefined;
it("MN-MCPREGISTER: Tools identifies the agent that can take the secret before the person enters the app ID", () => {
  const registering = tools("mcp", "");
  expect(registering.ok).toBe(false);
  expect(registering.support?.eligible).toEqual([openCode]);
});
