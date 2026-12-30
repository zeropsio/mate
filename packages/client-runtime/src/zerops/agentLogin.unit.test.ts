import {
  type ZeropsAgentAuth,
  type ZeropsAgentLoginState,
  type ZeropsLoginState,
  ZeropsUserId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";

import {
  acceptedSignInStopped,
  agentSignInStanding,
  finishesSignIn,
  leavingEnds,
  returnsTo,
  type AgentSignInStanding,
} from "./agentLogin.ts";

type Expected = Pick<AgentSignInStanding, "phase" | "action" | "tone">;

const signIn = { phase: "none", tone: "attention", action: "sign-in" } as const;
const signInAgain = { ...signIn, action: "sign-in-again" } as const;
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
    settled: signInAgain,
    succeeded: confirming,
    failed: review,
    named: signIn,
  },
  {
    auth: "needs-reauth",
    row: { state: "authorized", providerAuth: "unauthenticated", credPresent: true },
    settled: signInAgain,
    succeeded: signInAgain,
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
    const agent = {
      agentId: "codex",
      flagToken: false,
      authorizedBy: { subject: "signer" },
      ...row,
    } as const;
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
    expect(card.actionLabel, auth).toBe(picker.actionLabel);
    expect(card.reason, auth).toBe(picker.reason);
  }
});

const rowStates = [
  {
    state: "no login on the Mate's computer",
    row: { state: "reconnect", providerAuth: "unknown", credPresent: false, flagToken: false },
    expected: { label: "Needs sign-in", tone: "attention", action: "sign-in-again" },
  },
  {
    state: "sign-in ran out",
    row: {
      state: "authorized",
      providerAuth: "unauthenticated",
      credPresent: true,
      flagToken: false,
    },
    expected: { label: "Needs sign-in", tone: "attention", action: "sign-in-again" },
  },
  {
    state: "the project's API key",
    row: { state: "authorized", providerAuth: "authenticated", credPresent: true, flagToken: true },
    expected: { label: "The project's API key", tone: "ok", action: "none" },
  },
  {
    state: "sign-in not recorded",
    row: {
      state: "authorized",
      providerAuth: "authenticated",
      credPresent: true,
      flagToken: false,
    },
    expected: {
      label: "This sign-in was not recorded, so nobody can run it",
      tone: "failed",
      action: "record-sign-in",
    },
  },
] as const satisfies ReadonlyArray<{
  readonly state: string;
  readonly row: Pick<ZeropsAgentAuth, "state" | "providerAuth" | "credPresent" | "flagToken">;
  readonly expected: Pick<AgentSignInStanding, "label" | "tone" | "action">;
}>;

// witness: packages/client-runtime/src/zerops/agentLogin.ts | if (state === "authorized" && agent.flagToken) → if (state === "authorized" && agent.state === "authorized-token")
it("ZV555: An agent's own standing answers each sign-in state its card row shows with the row's label, tone and action, so a lapsed login asks to be signed in again rather than recorded and the project's API key is never a personal sign-in", () => {
  for (const { state, row, expected } of rowStates) {
    const standing = agentSignInStanding({ agentId: "claude-code", ...row });
    expect(standing, state).toMatchObject(expected);
  }
});

// witness: packages/client-runtime/src/zerops/agentLogin.ts | agent.credPresent === true && → true &&
it("ZV-FINISHES: A sign-in its provider accepted is being finished for the person who made it until the Mate says its check or its registration stopped, its agent refused it, or it was signed out, and a stopped one opens for them again; breaks: a person who just signed in sees nothing happen for seconds, or waits for ever on a sign-in that stopped", () => {
  const [me, another] = [ZeropsUserId.make("u-me"), ZeropsUserId.make("u-another")];
  const accepted = {
    agentId: "claude-code" as const,
    credPresent: true,
    providerAuth: "unknown" as const,
    login: {
      phase: "succeeded" as const,
      startedAt: DateTime.makeUnsafe("2026-12-30T10:00:05Z"),
      startedBy: me,
    },
  };
  const checked = { status: "unknown", checkedAt: 1 } as const;
  // What the Mate says of the login, whether it is being finished, and whether it opens again.
  const rows = [
    [accepted, true, null],
    [{ ...accepted, verification: { status: "checking" } }, true, null],
    [{ ...accepted, registration: { status: "accepted" } }, true, null],
    [
      { ...accepted, providerAuth: "unauthenticated", verification: { status: "checking" } },
      true,
      null,
    ],
    [{ ...accepted, providerAuth: "unauthenticated" }, false, null],
    [{ ...accepted, credPresent: false }, false, null],
    [{ ...accepted, login: { ...accepted.login, phase: "verifying-code" } }, false, "claude-code"],
    [{ ...accepted, verification: checked }, false, "claude-code"],
    [{ ...accepted, registration: { status: "failed" } }, false, "claude-code"],
  ] as const;
  expect(rows.map(([agent]) => [finishesSignIn([agent], me), returnsTo([agent], me)])).toEqual(
    rows.map(([, finishes, opens]) => [finishes, opens]),
  );
  expect(finishesSignIn([accepted], another)).toBe(false);
  expect(acceptedSignInStopped(accepted)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/agentLogin.ts | agent.login?.startedBy === viewer && → true &&
it("ZV-RETURN: A person coming back finds their own sign-in open where they left it, running or failed, until they put it away, and never another member's; breaks: a reload in the middle of a sign-in shows the first choice again without a word", () => {
  const [me, another] = [ZeropsUserId.make("u-me"), ZeropsUserId.make("u-another")];
  const claude = (phase: ZeropsAgentLoginState["phase"], startedBy?: ZeropsUserId) => [
    { agentId: "codex" as const, login: undefined },
    {
      agentId: "claude-code" as const,
      login: {
        phase,
        startedAt: DateTime.makeUnsafe("2026-11-20T10:00:05Z"),
        ...(startedBy === undefined ? {} : { startedBy }),
      },
    },
  ];
  expect(returnsTo(claude("awaiting-code", me), me)).toBe("claude-code");
  expect(returnsTo(claude("awaiting-code"), me)).toBe("claude-code");
  expect(returnsTo(claude("awaiting-code", another), me)).toBeNull();
  expect(returnsTo(claude("failed", me), me)).toBe("claude-code");
  expect(returnsTo(claude("failed", another), me)).toBeNull();
  expect(returnsTo(claude("cancelled", me), me)).toBeNull();
});

// witness: packages/client-runtime/src/zerops/agentLogin.ts | loginFor(login, viewer) === login && login?.phase !== "succeeded"; → login?.phase === "failed";
it("ZV-LEAVE: A person who closes a sign-in ends it at any step, before the Mate tells of it too, but never one that is done or one another member runs; breaks: the account reads signing in for an hour after its dialog closed, or a sign-in just finished is undone", () => {
  const [me, another] = [ZeropsUserId.make("u-me"), ZeropsUserId.make("u-another")];
  const startedAt = DateTime.makeUnsafe("2026-12-30T20:00:00Z");
  expect(leavingEnds(undefined, me)).toBe(true);
  for (const [phase, mine, theirs] of [
    ["starting", true, false],
    ["awaiting-browser", true, false],
    ["verifying-code", true, false],
    ["failed", true, true],
    ["succeeded", false, false],
  ] as const) {
    expect(leavingEnds({ phase, startedAt, startedBy: me }, me), phase).toBe(mine);
    expect(leavingEnds({ phase, startedAt, startedBy: another }, me), phase).toBe(theirs);
  }
});
