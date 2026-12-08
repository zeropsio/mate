import { expect, it } from "vite-plus/test";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  ZeropsUserId,
  type ZeropsAgentAuth,
} from "@t3tools/contracts";
import { loginSeat, signInIdentity, standInSeat } from "@t3tools/shared/mateSignInAnswer";
import { mateAgentAuthSnapshot } from "./agentLogin.ts";
import { ZEROPS_AGENT_NAMES } from "./agentSignIn.ts";
import { mateAgentSummary, mateSignInStanding } from "./mateSignIn.ts";

const needed = { signIn: "needed", runsWithoutSignIn: false } as const;
const signedIn = { signIn: "not-needed", runsWithoutSignIn: false } as const;
const input = {
  viewer: "owner",
  entry: "operates",
  ownerUserId: "owner",
  mine: true,
  signers: undefined,
  everSignedIn: false,
  automated: false,
  identity: needed,
  signingIn: false,
} as const;

const signedOut = {
  state: "not-authorized",
  token: false,
  present: false,
} as const;
const authorized = { ...signedOut, state: "authorized", present: true } as const;

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | if (signIn === undefined) → if (signIn === undefined && input.logins === undefined)
it("ZV515: An unread Mate sign-in verdict stays unknown even when a login row has arrived", () => {
  expect(
    mateSignInStanding({
      ...input,
      identity: {},
      logins: { "claude-code": authorized },
      signers: { "claude-code": "owner" },
    }).kind,
  ).toBe("unknown");
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | if (input.automated) → if (input.automated && input.identity?.runsWithoutSignIn)
it("ZV386: An automated Mate or a Mate with a ready agent that needs no sign-in never asks for a personal sign-in", () => {
  const cases = [
    [{ automated: true }, { kind: "without-sign-in", agentReady: false }],
    [
      { identity: { signIn: "not-needed", runsWithoutSignIn: true } },
      { kind: "without-sign-in", agentReady: true },
    ],
  ] as const;
  for (const [facts, expected] of cases) {
    expect(
      mateSignInStanding({ ...input, ...facts, logins: { "claude-code": signedOut } }),
    ).toMatchObject(expected);
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | input.signers?.[agentId] === input.viewer), → input.signers?.[agentId] !== undefined),
it("ZV387: A token, or a login HQ names the viewer as signing in now, can run for them, while a login HQ names a colleague for cannot", () => {
  const rows = [
    [authorized, { "claude-code": "owner" }, true],
    [authorized, { "claude-code": "colleague" }, false],
    [{ ...authorized, token: true }, {}, true],
  ] as const;
  for (const [login, signers, viewerCanRun] of rows) {
    expect(
      mateSignInStanding({
        ...input,
        identity: signedIn,
        logins: { "claude-code": login },
        signers,
      }),
    ).toMatchObject({
      kind: "signed-in",
      viewerCanRun,
    });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | if (signIn === "not-needed" || runsWithoutSignIn === true) → if (signIn === "not-needed" || runsWithoutSignIn !== undefined)
it("ZV516: A Mate whose stand-in probe failed still asks for sign-in", () => {
  const provider = {
    instanceId: ProviderInstanceId.make("opencode"),
    driver: ProviderDriverKind.make("opencode"),
    enabled: true,
    installed: true,
    status: "ready",
    auth: { status: "authenticated" },
    models: [{ slug: "nebius/some-model" }],
  } as const;
  const identity = signInIdentity({
    logins: [],
    alternatives: [standInSeat(provider, "failed", null)],
  });
  expect(mateSignInStanding({ ...input, identity, logins: {} })).toMatchObject({
    kind: "needs-sign-in",
  });
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | if (signIn === "not-needed" || runsWithoutSignIn === true) → if (signIn === "not-needed" || runsWithoutSignIn === true || logins.some(([, login]) => login.state === "registering"))
it("ZV517: An extra subscription still registering without a check leaves the Mate needing sign-in", () => {
  const login = {
    state: "registering",
    kind: "subscription",
    token: false,
    signedInBy: "owner",
    present: true,
  } as const;
  const identity = signInIdentity({ logins: [loginSeat(login)], alternatives: [] });
  expect(mateSignInStanding({ ...input, identity, logins: { extra: login } })).toMatchObject({
    kind: "needs-sign-in",
  });
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | (kind === "personal" ? [agentId] : []) → [agentId]
it("ZV522: A Mate's sign-in summary names the agents HQ names a current signer for, and omits token logins and logins HQ names nobody for, an expired personal login included", () => {
  const logins = {
    codex: authorized,
    "claude-code": authorized,
    cursor: { ...authorized, token: true },
    antigravity: { ...authorized, state: "needs-reauth" },
    grok: authorized,
  } as const;
  const signers = { codex: "colleague", "claude-code": "owner" };
  for (const runsWithoutSignIn of [false, true]) {
    expect(
      mateSignInStanding({
        ...input,
        identity: { ...signedIn, runsWithoutSignIn },
        logins,
        signers,
      }),
    ).toMatchObject({ signedInAgents: ["claude-code", "codex"] });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | standing.kind === "without-sign-in" && standing.agentReady → standing.kind === "without-sign-in" && !standing.agentReady
it("ZV523: A Mate that can run without a personal sign-in shows its agent readiness when it has no signed-in agents", () => {
  const ready = {
    kind: "without-sign-in",
    agentReady: true,
    signedInAgents: [],
    keyAgents: [],
  } as const;
  expect(mateAgentSummary(ready)).toBeDefined();
  expect(mateAgentSummary({ ...ready, agentReady: false })).toBeUndefined();
  expect(mateAgentSummary({ kind: "unknown" })).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | agentReady: runsWithoutSignIn === true, → agentReady: false,
it("ZV573: A Mate's agent summary names the agents on an API key, an automated Mate's agent ready without a sign-in, and that no agent is signed in while the Mate waits for a sign-in or has not given its verdict; breaks: a Mate on a key, an automated Mate or a Mate waiting for a sign-in or its verdict shows no agents on its Mates row", () => {
  const key = { ...authorized, token: true } as const;
  const onKey = mateAgentSummary(
    mateSignInStanding({ ...input, identity: signedIn, logins: { cursor: key } }),
  );
  expect(onKey).toContain(ZEROPS_AGENT_NAMES.cursor);
  const automated = mateSignInStanding({
    ...input,
    automated: true,
    identity: { signIn: "not-needed", runsWithoutSignIn: true },
    logins: {},
  });
  expect(mateAgentSummary(automated)).toBeDefined();
  const waiting = mateSignInStanding({ ...input, logins: { codex: signedOut } });
  expect(waiting.kind).toBe("needs-sign-in");
  expect(mateAgentSummary(waiting)).toBeDefined();
  const unread = mateSignInStanding({ ...input, identity: {}, logins: { codex: signedOut } });
  expect(unread.kind).toBe("unknown");
  expect(mateAgentSummary(unread)).toBeDefined();
  expect(mateAgentSummary({ kind: "unknown" })).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | const waitsOnViewer = input.mine === true; → const waitsOnViewer = input.viewer !== undefined && input.ownerUserId === input.viewer;
it("ZV390: A first sign-in is offered to an operator and waits on the reader only where HQ says the Mate is theirs", () => {
  const rows = [
    ["operates", "owner", true, true, true],
    ["operates", "owner", false, true, false],
    ["operates", "colleague", false, true, false],
    ["watches", "owner", true, false, true],
    ["read_only", "colleague", false, false, false],
  ] as const;
  for (const [entry, ownerUserId, mine, canSignIn, waitsOnViewer] of rows) {
    expect(
      mateSignInStanding({ ...input, entry, ownerUserId, mine, logins: { codex: signedOut } }),
    ).toMatchObject({
      kind: "needs-sign-in",
      need: "first-sign-in",
      canSignIn,
      waitsOnViewer,
    });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | login.state === "needs-reauth" || login.state === "reconnect" → login.state === "needs-reauth"
it("ZV391: A recorded login that needs reconnection or reauthorization still asks for sign-in again", () => {
  for (const state of ["needs-reauth", "reconnect"] as const) {
    expect(
      mateSignInStanding({
        ...input,
        logins: { codex: { ...authorized, state } },
      }),
    ).toMatchObject({ kind: "needs-sign-in", need: "sign-in-again" });
  }
});

// witness: packages/client-runtime/src/zerops/agentLogin.ts | credPresent: false, → credPresent: agent.credPresent,
it("ZV396: A personal credential without a signer opens the normal provider sign-in, while a recorded credential still requires confirmation to replace", () => {
  const agent = {
    agentId: "claude-code",
    flagOAuth: true,
    flagToken: false,
    credPresent: true,
    providerAuth: "authenticated",
    state: "authorized",
  } satisfies ZeropsAgentAuth;
  const recorded = { ...agent, authorizedBy: { subject: ZeropsUserId.make("owner") } };
  const token = { ...agent, flagToken: true, state: "authorized-token" } as const;
  for (const [row, state, credPresent] of [
    [agent, "not-authorized", false],
    [recorded, "authorized", true],
    [token, "authorized-token", true],
  ] as const) {
    expect(mateAgentAuthSnapshot({ available: true, agents: [row] }).agents[0]).toMatchObject({
      state,
      credPresent,
    });
  }
});
