import { type ZeropsAgentAuth, type ZeropsAgentLoginState, ZeropsUserId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";
import {
  agentSignInSteps,
  cardLogin,
  claimThenSignIn,
  currentAttempt,
  insertedAtOnce,
  signInAgents,
} from "./ZeropsAgentSignIn.logic.ts";

function login(phase: ZeropsAgentLoginState["phase"], startedAt: string): ZeropsAgentLoginState {
  return { phase, startedAt: DateTime.makeUnsafe(startedAt) };
}

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | return ended ? login : undefined; → return login;
it("MN6: A sign-in card shows only its own attempt's outcome, never one that stood finished as it opened; a login still running is running however old", () => {
  const leftFailed = login("failed", "2026-11-20T09:59:00Z");
  expect(currentAttempt(leftFailed, { before: leftFailed })).toBeUndefined();
  const leftSignedIn = login("succeeded", "2026-11-20T09:30:00Z");
  expect(currentAttempt(leftSignedIn, { before: leftSignedIn })).toBeUndefined();
  expect(currentAttempt(leftFailed, null)).toBeUndefined();

  const runningSinceYesterday = login("awaiting-code", "2026-11-19T10:00:00Z");
  expect(currentAttempt(runningSinceYesterday, null)).toBe(runningSinceYesterday);
  const opening = { before: runningSinceYesterday };
  expect(currentAttempt(runningSinceYesterday, opening)).toBe(runningSinceYesterday);
  const itsEnd = login("succeeded", "2026-11-19T10:00:00Z");
  expect(currentAttempt(itsEnd, opening)).toBe(itsEnd);
  const restored = login("succeeded", "2026-11-18T10:00:00Z");
  expect(currentAttempt(restored, opening)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | if (login?.phase === "cancelled") return { kind: "failed", why: SIGN_IN_STOPPED_LINE }; → if (login?.phase === "cancelled") return { kind: "signed-in" };
it("MN-START-ENDS: A sign-in a card started ends in words and a way to try again when the Mate stopped it, when it failed before its page by a Mate's clock behind the browser's, when the Mate refused the start and when the Mate holds it no longer; breaks: the card says it is starting for ever", () => {
  const card = { agentId: "claude-code", opened: false, codeField: true, sent: undefined } as const;
  const opening = { before: login("failed", "2026-11-20T09:00:00Z") };
  const stopped = login("cancelled", "2026-11-20T10:00:05Z");
  expect(agentSignInSteps({ ...card, login: currentAttempt(stopped, opening) })).toEqual({
    kind: "failed",
    why: "This sign-in was stopped.",
  });
  const byASlowClock = {
    ...login("failed", "2026-11-20T09:59:58Z"),
    message: "The sign-in brought no page within a minute. Start it again.",
  };
  expect(agentSignInSteps({ ...card, login: currentAttempt(byASlowClock, opening) })).toEqual({
    kind: "failed",
    why: "The sign-in brought no page within a minute. Start it again.",
  });
  expect(
    agentSignInSteps({ ...card, login: undefined, over: { why: "this sign-in is starting" } }),
  ).toEqual({ kind: "failed", why: "This sign-in is starting." });
  expect(agentSignInSteps({ ...card, login: undefined, over: { why: undefined } })).toEqual({
    kind: "failed",
    why: "The sign-in didn't finish.",
  });
  expect(agentSignInSteps({ ...card, login: undefined }).kind).toBe("steps");
  // Accepted by its provider, then not taken by Zerops.
  const accepted = login("succeeded", "2026-11-20T10:00:05Z");
  expect(agentSignInSteps({ ...card, login: accepted }).kind).toBe("signed-in");
  expect(
    agentSignInSteps({ ...card, login: accepted, stopped: "Signed in — registration failed" }),
  ).toEqual({ kind: "failed", why: "Signed in — registration failed." });
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | anotherRunning: login !== undefined && visible === undefined → anotherRunning: login === undefined
it("MN-REPLACED: When another member replaces a sign-in, the first member sees why it ended without seeing the new code", () => {
  const viewer = ZeropsUserId.make("u-me");
  const other = {
    ...login("awaiting-code", "2026-11-20T10:00:05Z"),
    startedBy: ZeropsUserId.make("u-other"),
    code: "1234",
  };
  for (const [next, why] of [
    [other, "Another member replaced your sign-in."],
    [undefined, "The sign-in didn't finish."],
  ] as const) {
    const card = cardLogin(next, viewer);
    expect(card.login).toBeUndefined();
    expect(
      agentSignInSteps({
        agentId: "codex",
        login: card.login,
        over: { why: undefined, replaced: card.anotherRunning },
        opened: false,
        codeField: true,
        sent: undefined,
      }),
    ).toEqual({ kind: "failed", why });
  }
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | DateTime.Equivalence(visible.startedAt, left) → false
it("MN-REOPEN: Returning to an agent hides the attempt stopped by Back and its outcome until a fresh attempt arrives", () => {
  const old = login("awaiting-browser", "2026-11-20T10:00:05Z");
  const fresh = login("awaiting-browser", "2026-11-20T10:00:06Z");
  for (const [next, expected] of [
    [old, undefined],
    [{ ...old, phase: "cancelled" }, undefined],
    [fresh, fresh],
  ] as const) {
    expect(cardLogin(next, undefined, old.startedAt).login).toBe(expected);
  }
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | opensByItself: flow !== "type" → opensByItself: flow !== "confirm"
it("MN-TYPED: The provider's page opens by itself for every agent but one whose code the person types into it; breaks: OpenAI's page covers the card before its code is copied", () => {
  const agents = ["claude-code", "codex", "antigravity", "grok"] as const;
  const ready = {
    ...login("awaiting-browser", "2026-11-20T10:00:05Z"),
    url: "https://example.com/sign-in",
  };
  expect(
    agents.map((agentId) => {
      const steps = agentSignInSteps({
        agentId,
        login: ready,
        opened: false,
        codeField: true,
        sent: undefined,
      });
      return [
        agentId,
        steps.kind === "steps" && steps.page.state === "ready" && steps.page.opensByItself,
      ];
    }),
  ).toEqual([
    ["claude-code", true],
    ["codex", false],
    ["antigravity", true],
    ["grok", true],
  ]);
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | return sent === undefined → return true
it("MN-CODE-REFUSED: A Claude code the sign-in refused is said under the code as it was sent; a sign-in that failed before any code fails the whole card", () => {
  const refused = { ...login("failed", "2026-11-20T10:00:05Z"), message: "invalid code" };
  const input = { agentId: "claude-code", login: refused, opened: true, codeField: true } as const;
  const sent = { code: "abc#def", attempt: DateTime.toEpochMillis(refused.startedAt) };
  expect(agentSignInSteps({ ...input, sent })).toEqual({
    kind: "failed",
    why: "Invalid code.",
    code: "abc#def",
  });
  expect(agentSignInSteps({ ...input, sent: undefined })).toEqual({
    kind: "failed",
    why: "Invalid code.",
  });
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | codex: 1, antigravity: 2, → codex: 2, antigravity: 1,
it("MN-OFFERED-ORDER: A sign-in offers Claude, Codex, Antigravity, then Grok, the person's usual agent first", () => {
  const signedOut = (agentId: ZeropsAgentAuth["agentId"]): ZeropsAgentAuth => ({
    agentId,
    credPresent: false,
    flagOAuth: false,
    flagToken: false,
    providerAuth: "unauthenticated",
    state: "not-authorized",
  });
  const agents = (["antigravity", "grok", "codex", "claude-code"] as const).map(signedOut);
  const order = (usual: ZeropsAgentAuth["agentId"] | null) =>
    signInAgents(agents, usual).map(({ agentId }) => agentId);
  expect(order(null)).toEqual(["claude-code", "codex", "antigravity", "grok"]);
  expect(order("grok")).toEqual(["grok", "claude-code", "codex", "antigravity"]);
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | needsSignIn(agent) || loginRunning(agent.login) || agent.login?.phase === "succeeded", → needsSignIn(agent) || loginRunning(agent.login),
it("MN-ACCEPTEDSTAYS: An agent just signed in stays among those the sign-in shows while the page still shows it; breaks: its card falls back to the other agents' tiles for a moment before the conversation opens", () => {
  const signedOut: ZeropsAgentAuth = {
    agentId: "codex",
    credPresent: false,
    flagOAuth: false,
    flagToken: false,
    providerAuth: "unauthenticated",
    state: "not-authorized",
  };
  const signedIn: ZeropsAgentAuth = {
    agentId: "claude-code",
    credPresent: true,
    flagOAuth: true,
    flagToken: false,
    providerAuth: "authenticated",
    state: "authorized",
    login: login("succeeded", "2026-11-20T10:00:05Z"),
  };
  expect(signInAgents([signedOut, signedIn], null).map(({ agentId }) => agentId)).toEqual([
    "claude-code",
    "codex",
  ]);
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | input.sent.attempt === DateTime.toEpochMillis(login.startedAt) → true
it("MN-CODE-ATTEMPT: A code a card sent is shown checked or refused only while its own attempt is shown; a new attempt, from this tab or another, takes a code again", () => {
  const refused = { ...login("failed", "2026-11-20T10:00:05Z"), message: "invalid code" };
  const sent = { code: "abc#def", attempt: DateTime.toEpochMillis(refused.startedAt) };
  const input = { agentId: "claude-code", opened: true, codeField: true, sent } as const;
  expect(agentSignInSteps({ ...input, login: refused })).toMatchObject({ code: "abc#def" });
  const fresh = {
    ...login("awaiting-code", "2026-11-20T10:03:00Z"),
    url: "https://example.com/sign-in",
  };
  const steps = agentSignInSteps({ ...input, login: fresh });
  expect(steps.kind === "steps" && steps.second).toEqual({ kind: "paste" });
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | if (input.claim !== null) { → if (false) {
it("MN-CLAIM: The press that signs in a Mate's agent claims at HQ, before the sign-in starts, a Mate whose state names no owner, and starts the sign-in whatever HQ answers (another owner, a Read-only role, no answer within its wait); an owned Mate is not claimed; breaks: a Mate nobody owns stays ownerless after its first sign-in, or a refused claim stops the sign-in (Jan's re-audit HQR-01)", async () => {
  const told: Array<string> = [];
  const press = (answer: () => Promise<unknown>, waitMs = 1_000) =>
    claimThenSignIn({
      claim: () => {
        told.push("claim");
        return answer();
      },
      start: () => told.push("start"),
      waitMs,
    });
  await press(() => Promise.resolve({ ownerUserId: "person" }));
  expect(told.splice(0)).toEqual(["claim", "start"]);
  await press(() => Promise.reject(new Error("409 conflict mate_owned")));
  expect(told.splice(0)).toEqual(["claim", "start"]);
  await press(() => new Promise(() => {}), 5);
  expect(told.splice(0)).toEqual(["claim", "start"]);
  await claimThenSignIn({ claim: null, start: () => told.push("start") });
  expect(told).toEqual(["start"]);
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | if (input.wanted?.() === false) return; → if (false) return;
it("MN-CLAIM-FOLD: A sign-in card closed while its Mate's claim is asked starts no sign-in when the claim answers; breaks: a person closes the card and a login starts anyway (review of b86)", async () => {
  const told: Array<string> = [];
  let open = true;
  let answer: (value: unknown) => void = () => {};
  const pressing = claimThenSignIn({
    claim: () => new Promise((resolve) => (answer = resolve)),
    wanted: () => open,
    start: () => told.push("start"),
  });
  open = false;
  answer({ ownerUserId: "person" });
  await pressing;
  expect(told).toEqual([]);
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | input.cancelling === undefined || (await input.cancelling) → true
it("MN-CANCEL-FIRST: Choosing the same agent after Back starts once cancellation succeeds unless the card closes again", async () => {
  for (const [stopped, open, expected] of [
    [true, true, ["start"]],
    [true, false, []],
    [false, true, ["failed"]],
  ] as const) {
    const events: Array<string> = [];
    let wanted = true;
    let finish: (ok: boolean) => void = () => {};
    const press = {
      claim: null,
      cancelling: new Promise<boolean>((resolve) => (finish = resolve)),
      wanted: () => wanted,
      onCancelFailure: () => events.push("failed"),
      start: () => events.push("start"),
    };
    const starting = claimThenSignIn(press);
    expect(events).toEqual([]);
    wanted = open;
    finish(stopped);
    await starting;
    expect(events).toEqual(expected);
  }
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | pageDone: second.kind === "checking" → pageDone: opened
it("MN-PAGE-DONE: The step on the provider's page is done once its code is being checked, never because the page opened; breaks: a person who only opened the page reads that step as finished", () => {
  const waiting = {
    ...login("awaiting-code", "2026-11-20T10:00:05Z"),
    url: "https://example.com/sign-in",
  };
  const doneFor = (phase: "awaiting-code" | "verifying-code") => {
    const steps = agentSignInSteps({
      agentId: "claude-code",
      login: { ...waiting, phase },
      opened: true,
      codeField: true,
      sent: undefined,
    });
    return steps.kind === "steps" && steps.pageDone;
  };
  expect(doneFor("awaiting-code")).toBe(false);
  expect(doneFor("verifying-code")).toBe(true);
});

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | >= INSERTED_AT_ONCE → >= Infinity
it("MN-INSERTED: A code put into the field in one piece signs in like a pasted one, typed letters wait for Enter; breaks: a code a phone's keyboard inserts sits in the field and nothing happens", () => {
  expect(insertedAtOnce("", "k7Qp2mZx9LbT#s3Vn8RwY")).toBe(true);
  expect(insertedAtOnce("k7Qp2mZx9Lb", "k7Qp2mZx9LbT")).toBe(false);
});
