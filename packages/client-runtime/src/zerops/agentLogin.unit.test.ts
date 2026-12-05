import type { ZeropsAgentAuth, ZeropsLoginState } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { agentSignInStanding, type AgentSignInStanding } from "./agentLogin.ts";

type Expected = Pick<AgentSignInStanding, "phase" | "action" | "tone">;

const signIn = { phase: "none", tone: "attention", action: "sign-in" } as const;
const namedSignIn = { ...signIn, tone: "off" } as const;
const registering = { phase: "none", tone: "busy", action: "registering" } as const;
const checking = { phase: "none", tone: "busy", action: "none" } as const;
const authorized = { phase: "none", tone: "ok", action: "none" } as const;
const confirming = { phase: "confirming", tone: "busy", action: "none" } as const;
const review = { phase: "failed", tone: "failed", action: "review" } as const;

const activeSessions = [
  ["starting", "busy"],
  ["menu", "busy"],
  ["awaiting-browser", "attention"],
  ["awaiting-code", "attention"],
  ["verifying-code", "busy"],
] as const;

const authCases = [
  {
    auth: "not-authorized",
    row: { state: "not-authorized", providerAuth: "unknown", credPresent: false },
    settled: signIn,
    succeeded: confirming,
    failed: review,
    named: namedSignIn,
  },
  {
    auth: "reconnect",
    row: { state: "reconnect", providerAuth: "unknown", credPresent: false },
    settled: signIn,
    succeeded: confirming,
    failed: review,
    named: signIn,
  },
  {
    auth: "needs-reauth",
    row: { state: "authorized", providerAuth: "unauthenticated", credPresent: true },
    settled: signIn,
    succeeded: signIn,
    failed: review,
    named: signIn,
  },
  {
    auth: "registering",
    row: { state: "local-only", providerAuth: "unknown", credPresent: true },
    settled: registering,
    succeeded: confirming,
    failed: review,
    named: checking,
  },
  {
    auth: "authorized",
    row: { state: "authorized", providerAuth: "authenticated", credPresent: true },
    settled: authorized,
    succeeded: authorized,
    failed: authorized,
    named: authorized,
  },
] as const satisfies ReadonlyArray<{
  readonly auth: ZeropsLoginState;
  readonly row: Pick<ZeropsAgentAuth, "state" | "providerAuth" | "credPresent">;
  readonly settled: Expected;
  readonly succeeded: Expected;
  readonly failed: Expected;
  readonly named: Expected;
}>;

// witness: packages/client-runtime/src/zerops/agentLogin.ts | if (phase === "failed" && state !== "authorized" && (login !== undefined || !ended)) { → if (phase === "failed" && (login !== undefined || !ended)) {
it("ZV519: An agent or named login offers the action of its current attempt or credential, so a failed attempt cannot hide a valid login", () => {
  for (const { auth, row, settled, succeeded, failed, named } of authCases) {
    const agent = { agentId: "codex", ...row } as const;
    const login = {
      agent: "codex",
      kind: "subscription",
      label: "Work",
      default: false,
      state: auth,
    } as const;

    for (const [phase, tone] of activeSessions) {
      const expected = { phase, tone, action: "continue" };
      expect(agentSignInStanding(agent, { phase }), `${auth}/${phase}`).toMatchObject(expected);
      expect(agentSignInStanding(login, { phase }), `named ${auth}/${phase}`).toMatchObject(
        expected,
      );
    }

    expect(agentSignInStanding(agent), auth).toMatchObject(settled);
    expect(agentSignInStanding(agent, { phase: "cancelled" }), auth).toMatchObject(settled);
    expect(agentSignInStanding(agent, { phase: "succeeded" }), auth).toMatchObject(succeeded);
    expect(agentSignInStanding(agent, { phase: "failed" }), auth).toMatchObject(failed);
    expect(agentSignInStanding(login), auth).toMatchObject(named);
    expect(agentSignInStanding(login, { phase: "cancelled" }), auth).toMatchObject(named);
    expect(agentSignInStanding(login, { phase: "succeeded" }), auth).toMatchObject(named);
    expect(agentSignInStanding(login, { phase: "failed" }), auth).toMatchObject(
      auth === "authorized" ? named : { ...named, phase: "failed", tone: "failed" },
    );

    const card = agentSignInStanding(agent);
    const picker = agentSignInStanding({ agentId: agent.agentId, auth });
    expect(card.label, auth).toBe(picker.label);
    expect(card.actionLabel, auth).toBe(picker.actionLabel);
    expect(card.reason, auth).toBe(picker.reason);
  }
});
