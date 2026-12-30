import { expect, it } from "@effect/vitest";
import { McpServerName, ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";

import {
  claudeMcpLiveServers,
  codexMcpLiveServers,
  openCodeMcpLiveServers,
  type McpLiveServer,
  type McpLoginLive,
} from "../spi/mcpLive.ts";
import { makeMcpAgentStores } from "./mcp/mcpAgents.ts";
import { mergeMcpServers } from "./mcp/McpServers.ts";
import { mcpLoginSignIn, mcpServerSignsIn, type McpSignInServer } from "./mcp/mcpSignIn.ts";

/** A URL server its config says signs in when asked, a public one, one sent with a key, a command. */
const oauth: McpSignInServer = {
  remote: true,
  auth: { kind: "oauth", scopes: [] },
  headers: false,
};
const open: McpSignInServer = { remote: true, auth: undefined, headers: false };
const keyed: McpSignInServer = { remote: true, auth: undefined, headers: true };
const ownApp: McpSignInServer = {
  remote: true,
  auth: { kind: "oauth-app", clientId: "app", secret: true, scopes: [] },
  headers: true,
};
const command: McpSignInServer = { remote: false, auth: undefined, headers: false };
const noSignIn: McpSignInServer = { remote: true, auth: { kind: "none" }, headers: false };

const claude = (status: string, error?: string): McpLiveServer[] =>
  claudeMcpLiveServers([{ name: "figma", status, ...(error === undefined ? {} : { error }) }]);
const codex = (runtimeStatus: string, authStatus: string): McpLiveServer[] =>
  codexMcpLiveServers({ data: [{ name: "figma", runtimeStatus, authStatus }] });
const openCode = (status: string): McpLiveServer[] =>
  openCodeMcpLiveServers([{ name: "figma", status: { status } }]);

// witness: apps/server/src/zerops/mcp/mcpSignIn.ts | report.signedIn === true || (report.state === "connected" && report.signedIn !== false), → report.signedIn === true,
it("RH-SIGNINVERDICT: A login needs a sign-in to a server that signs in while any of its running sessions reports the server asking for one or refusing its credential, and is signed in once its sessions hold one or, where the agent can't say, are connected; breaks: a card reads done while the crew's login still waits, or offers no Sign out for a signed-in Claude Code", () => {
  const rows: ReadonlyArray<readonly [string, ReadonlyArray<McpLiveServer>, string | undefined]> = [
    ["Claude Code asked", claude("needs-auth"), "needed"],
    ["Claude Code connected", claude("connected"), "signed-in"],
    ["Claude Code refused", claude("failed", "HTTP 401: invalid_token"), "needed"],
    ["Claude Code failed otherwise", claude("failed", "spawn ENOENT"), undefined],
    ["Codex signed in", codex("connected", "oAuth"), "signed-in"],
    ["Codex asked", codex("authenticationRequired", "notLoggedIn"), "needed"],
    ["Codex signed in, failed to start", codex("failed", "oAuth"), "signed-in"],
    [
      "Codex, one session asked, one signed in",
      [...codex("connected", "oAuth"), ...codex("authenticationRequired", "notLoggedIn")],
      "needed",
    ],
    ["OpenCode asked", openCode("needs_auth"), "needed"],
    ["OpenCode connected", openCode("connected"), "signed-in"],
    ["no running session", [], undefined],
  ];
  for (const [what, reports, verdict] of rows) {
    expect([what, mcpLoginSignIn(true, reports)]).toEqual([what, verdict]);
  }
});

// witness: apps/server/src/spi/mcpControl.ts | const state = OPENCODE_STATES[String(status["status"])] ?? "configured"; → const state = status["status"] === "pending" ? "configured" : (OPENCODE_STATES[String(status["status"])] ?? "configured");
it("RH-OPENCODESTATES: Each OpenCode server status reads as its Mate state, a server still connecting as connecting; breaks: a server OpenCode is still connecting reads merely configured, and a conversation's tools are swapped before it is up", () => {
  expect(
    ["connected", "pending", "needs_auth", "failed", "disabled"].map(
      (status) => openCode(status)[0]?.state,
    ),
  ).toEqual(["connected", "connecting", "needs-auth", "failed", "disabled"]);
});

// witness: apps/server/src/zerops/mcp/mcpSignIn.ts | server.auth?.kind === "oauth" || → server.auth?.kind !== "none" ||
it("RH-NOSIGNIN: A server signs in only where its config says it does or a running session reports it asking for or holding a sign-in: a public address, one sent with a key, one told not to and a command read no sign-in, so they never offer Sign in or Sign out, while headers beside a configured OAuth sign-in leave it one; breaks: a public server reads Signed in with a Sign out, or an OAuth server sent a header can never be signed in to", () => {
  const rows: ReadonlyArray<
    readonly [string, McpSignInServer, ReadonlyArray<McpLiveServer>, boolean]
  > = [
    ["OAuth by its config", oauth, claude("connected"), true],
    ["public, Claude Code connected", open, claude("connected"), false],
    ["public, Codex connected", open, codex("connected", "unsupported"), false],
    ["asked for one", open, claude("needs-auth"), true],
    ["Codex holds one", open, codex("connected", "oAuth"), true],
    ["a key", keyed, codex("connected", "bearerToken"), false],
    ["a key, asked for a sign-in", keyed, claude("needs-auth"), false],
    ["OAuth by its config, headers beside it", { ...oauth, headers: true }, [], true],
    ["its own OAuth app, headers beside it", ownApp, claude("needs-auth"), true],
    ["told not to", noSignIn, claude("needs-auth"), false],
    ["a command", command, claude("needs-auth"), false],
  ];
  for (const [what, server, reports, signsIn] of rows) {
    expect([what, mcpServerSignsIn(server, reports)]).toEqual([what, signsIn]);
  }
});

const CLAUDE = ProviderDriverKind.make("claudeAgent");
const stores = makeMcpAgentStores({
  cwd: "/work",
  claudeConfigs: ["/home/.claude.json"],
  codexConfigs: ["/home/.codex/config.toml"],
  grokConfig: "/home/.grok/config.toml",
  antigravityConfig: "/home/.gemini/config/mcp_config.json",
  openCodeConfig: "/home/.config/opencode/opencode.json",
});

// witness: apps/server/src/zerops/mcp/McpServers.ts | const signIn = mcpLoginSignIn(signsIn, reportsOf(login)); → const signIn = mcpLoginSignIn(signsIn, running.filter((each) => each.driver === login.driver).flatMap(reportsOf));
it("RH-LOGINVERDICT: Each login of an agent gets its own sign-in verdict from its own running sessions: the main conversation's Claude login connected reads signed in while the crew's second Claude login asking for one reads needed; breaks: the crew's login reads as the main one and is never signed in", () => {
  const login = (instanceId: string, status: string): McpLoginLive => ({
    instanceId: ProviderInstanceId.make(instanceId),
    driver: CLAUDE,
    running: true,
    reports: true,
    sessions: [claude(status)],
  });
  const [figma] = mergeMcpServers(
    [
      {
        store: stores.get(CLAUDE)!,
        servers: [
          {
            name: McpServerName.make("figma"),
            transport: { type: "http", url: "https://mcp.figma.com/mcp" },
            enabled: true,
            scope: "user",
            secretNames: [],
          },
        ],
      },
    ],
    undefined,
    [login("claudeAgent", "connected"), login("claude-crew", "needs-auth")],
  );
  expect(figma?.agents[0]?.signIns).toEqual([
    { instanceId: "claudeAgent", signIn: "signed-in" },
    { instanceId: "claude-crew", signIn: "needed" },
  ]);
});
