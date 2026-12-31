import { expect, it } from "vite-plus/test";

import {
  agentColleague,
  agentRowStates,
  agentViewer,
  mateAgents,
} from "~/design/project-settings-mates.fixtures";
import { fixtureNow } from "~/design/mount";

import type { ZeropsAgentAuth } from "@t3tools/contracts";
import { extraLoginSignsOut, lastLoginAct } from "~/zerops/loginAct.logic";

import {
  agentRowView,
  agentsInCatalogueOrder,
  loginActFailure,
  openCodeRowLine,
  primaryAgentSignIn,
} from "./ZeropsAgentAuthCard.logic";

// witness: apps/web/src/components/zerops/ZeropsAgentAuthCard.logic.ts | if (!writable) { → if (!writable && !canSignOut) {
it("MN501: Agent settings show a colleague's signer while giving only a writer the account replacement action, and only the selected standing sign-in becomes primary when needed.", () => {
  const expert = agentRowStates.agents.find(({ agentId }) => agentId === "claude-code")!;
  const options = {
    viewer: agentViewer,
    nameOf: (id: string) => (id === agentColleague ? "Jonah" : undefined),
    canSignOut: true,
    canAddLogin: true,
    loginCount: 1,
  };
  const writer = agentRowView(expert, { ...options, writable: true });
  const reader = agentRowView(expert, { ...options, writable: false });
  expect(writer).toEqual({
    line: "Signed in by Jonah · only Jonah runs it",
    action: "use-my-account",
  });
  expect(reader).toEqual({ line: writer.line });

  const rows = agentsInCatalogueOrder(mateAgents.agents.toReversed()).map((agent) => ({
    id: agent.agentId,
    view: agentRowView(agent, { ...options, writable: true }),
  }));
  expect(rows.map(({ id }) => id)).toEqual(["claude-code", "codex", "antigravity", "grok"]);
  expect(primaryAgentSignIn(rows, "grok")).toBe("grok");
  expect(primaryAgentSignIn(rows, "codex")).toBe("claude-code");

  expect(
    agentRowStates.agents.map(
      (agent) => agentRowView(agent, { ...options, writable: true }).action,
    ),
  ).toEqual(["use-my-account", "sign-in-again", undefined, "continue"]);
});

// witness: apps/web/src/components/zerops/ZeropsAgentAuthCard.logic.ts | agent.tokenLeftOut === true && → agent.tokenLeftOut !== true &&
it("MN-TOKENLEFT: An agent whose token came with the project from another organization says it is not used and what works instead, beside Sign in; breaks: its people read only that nobody signed in, though their project sets a token", () => {
  const nobody = mateAgents.agents.find(({ agentId }) => agentId === "antigravity")!;
  const options = {
    viewer: agentViewer,
    writable: true,
    canSignOut: true,
    canAddLogin: true,
    loginCount: 1,
  };
  const left = { ...nobody, agentId: "claude-code", tokenLeftOut: true } as const;
  const said = {
    line: "The project's API key came from another organization and isn't used. Sign in, or enter one in Settings › Coding agents.",
    action: "sign-in",
  };
  expect(agentRowView(left, options)).toEqual(said);
  expect(agentRowView({ ...left, flagOAuth: true, state: "reconnect" }, options)).toEqual(said);
  expect(agentRowView({ ...left, tokenLeftOut: undefined }, options)).toEqual({
    action: "sign-in",
  });
});

// witness: apps/web/src/components/zerops/ZeropsAgentAuthCard.logic.ts | ({ view }) => view.action === "sign-in" || view.action === "sign-in-again", → ({ view }) => view.action === "sign-in",
it("MN-RUNS-ON: The agent a Mate runs on gets the primary Sign in when its sign-in lapsed, not another agent nobody signed in", () => {
  const nobodySignedIn = mateAgents.agents.find(({ agentId }) => agentId === "antigravity")!;
  const agents = agentRowStates.agents.map((agent) =>
    agent.agentId === nobodySignedIn.agentId ? nobodySignedIn : agent,
  );
  const rows = agents.map((agent) => ({
    id: agent.agentId,
    view: agentRowView(agent, {
      viewer: agentViewer,
      writable: true,
      canSignOut: true,
      canAddLogin: true,
      loginCount: 1,
    }),
  }));
  const lapsed = rows.find(({ view }) => view.action === "sign-in-again")!;
  expect(rows.some(({ view }) => view.action === "sign-in")).toBe(true);
  expect(primaryAgentSignIn(rows, lapsed.id)).toBe(lapsed.id);
});

// witness: apps/web/src/components/zerops/ZeropsAgentAuthCard.logic.ts | return { line: standing.label, tone: "danger", action: "retry-sign-in", ...signOut }; → return { line: standing.label, tone: "danger", action: "retry-sign-in" };
it("MN566: An agent's login held on the Mate offers its signer, or anyone where none is recorded, Sign out beside Check again or Try again whatever its check or last sign-in says, and never to a colleague; breaks: a login whose check could not verify offers only Check again, so its person cannot sign it out (2026-12-10)", () => {
  const unverified = {
    verification: { status: "unknown", checkedAt: 1_765_000_000_000 },
  } as const;
  const own = {
    agentId: "claude-code",
    credPresent: true,
    flagOAuth: true,
    flagToken: false,
    providerAuth: "unknown",
    state: "local-only",
    authorizedBy: { subject: agentViewer },
    ...unverified,
  } as const satisfies ZeropsAgentAuth;
  const options = {
    viewer: agentViewer,
    mateName: "Amos",
    writable: true,
    canSignOut: true,
    canAddLogin: true,
    loginCount: 1,
  };
  expect(agentRowView(own, options)).toMatchObject({ action: "check-again", signOut: true });
  expect(
    agentRowView({ ...own, authorizedBy: { subject: agentColleague } }, options).signOut,
  ).toBeUndefined();
  expect(
    agentRowView({ ...own, credPresent: false, state: "reconnect" }, options).signOut,
  ).toBeUndefined();
  const failedAttempt = {
    ...own,
    providerAuth: "unauthenticated",
    verification: { status: "unauthenticated", checkedAt: 1_765_000_000_000 },
    login: { phase: "failed", startedAt: fixtureNow },
  } as const satisfies ZeropsAgentAuth;
  expect(agentRowView(failedAttempt, options)).toMatchObject({
    action: "retry-sign-in",
    signOut: true,
  });
});

// witness: apps/web/src/components/zerops/ZeropsAgentAuthCard.logic.ts |   return crewRunsLine(said, input.runs); →   return said;
it("MN-OPENCODE-RUNS: OpenCode's row names the crewmates that run on it, as every agent row does, beside what its models are; breaks: a writer on OpenCode is listed under no agent on the Mate's Agents card", () => {
  const line = openCodeRowLine({
    keyNames: [],
    models: "usable",
    modelCount: 10,
    runs: { names: ["Quill"], lead: null },
  });
  expect(line).toContain("Quill");
  expect(line).toContain("10");
});

// witness: apps/web/src/zerops/loginAct.logic.ts |   return (holds || failed) && → return holds &&
it("MN-SIGNOUT-AGAIN: A further login whose sign-out failed says so and offers Sign out again although its credential is gone, until a sign-in on it starts; breaks: its row tells of a running session without saying the sign-out failed, and nobody can press it again", () => {
  const login = { kind: "subscription", state: "not-authorized" } as const;
  const target = { agentId: "codex", loginId: "codex-work" };
  const failed = {
    action: "agentSignOut",
    target,
    pending: false,
    error: "a session on it may still be running",
  } as const;
  const signIn = { action: "agentLoginStart", target, pending: false, error: null } as const;
  const own = { ...failed, target: { agentId: "codex" } };

  const status = lastLoginAct([own, failed, signIn], "codex", "codex-work");
  expect(loginActFailure(status)).toBe("Couldn't sign out: a session on it may still be running");
  expect(extraLoginSignsOut(login, agentViewer, status)).toBe(true);
  expect(extraLoginSignsOut({ ...login, signedInBy: agentColleague }, agentViewer, status)).toBe(
    false,
  );

  const later = lastLoginAct([signIn, failed], "codex", "codex-work");
  expect(loginActFailure(later)).toBeUndefined();
  expect(extraLoginSignsOut(login, agentViewer, later)).toBe(false);
  expect(extraLoginSignsOut(login, agentViewer, undefined)).toBe(false);
});
