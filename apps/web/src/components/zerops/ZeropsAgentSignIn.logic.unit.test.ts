import type { ZeropsAgentAuth, ZeropsAgentLoginState } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it } from "vite-plus/test";
import {
  agentSignInSteps,
  claimThenSignIn,
  currentAttempt,
  signInAgents,
} from "./ZeropsAgentSignIn.logic.ts";

const opened = Date.parse("2026-11-20T10:00:00Z");

function login(phase: ZeropsAgentLoginState["phase"], startedAt: string): ZeropsAgentLoginState {
  return { phase, startedAt: DateTime.makeUnsafe(startedAt) };
}

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | return DateTime.toEpochMillis(login.startedAt) >= since ? login : undefined; → return login;
it("MN6: A sign-in dialog shows only its own attempt's outcome, never an earlier attempt's; a login still running is running however old, and a cancelled one shows none", () => {
  expect(currentAttempt(login("failed", "2026-11-20T09:59:00Z"), opened)).toBeUndefined();
  expect(currentAttempt(login("succeeded", "2026-11-20T09:30:00Z"), opened)).toBeUndefined();
  const ownFailure = login("failed", "2026-11-20T10:00:05Z");
  expect(currentAttempt(ownFailure, opened)).toBe(ownFailure);

  const runningSinceYesterday = login("awaiting-code", "2026-11-19T10:00:00Z");
  expect(currentAttempt(runningSinceYesterday, opened)).toBe(runningSinceYesterday);
  expect(currentAttempt(runningSinceYesterday, null)).toBe(runningSinceYesterday);

  expect(currentAttempt(login("cancelled", "2026-11-20T10:00:05Z"), opened)).toBeUndefined();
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

// witness: apps/web/src/components/zerops/ZeropsAgentSignIn.logic.ts | codex: 1, grok: 2, → codex: 2, grok: 1,
it("MN-OFFERED-ORDER: A sign-in offers Claude, Codex, Grok, then Antigravity, the person's usual agent first", () => {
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
  expect(order(null)).toEqual(["claude-code", "codex", "grok", "antigravity"]);
  expect(order("grok")).toEqual(["grok", "claude-code", "codex", "antigravity"]);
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
