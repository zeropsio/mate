import { expect, it } from "vite-plus/test";
import { ZeropsUserId, type ZeropsAgentAuth } from "@t3tools/contracts";
import { mateAgentAuthSnapshot } from "./agentLogin.ts";
import { mateSignInAttention, mateSignInStanding, type MateSignInLogin } from "./mateSignIn.ts";

const input = {
  viewer: "owner",
  entry: "operates",
  awaitedBy: "owner",
  signers: {},
  everSignedIn: false,
  automated: false,
  agentReady: false,
} as const;

const signedOut = {
  key: "claude-code",
  state: "not-authorized",
  present: false,
  token: false,
  signedInBy: null,
} as const satisfies MateSignInLogin;

const authorized = { ...signedOut, state: "authorized", present: true } as const;

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | if (input.logins === undefined || input.logins.length === 0) return UNKNOWN_MATE_SIGN_IN; → if (input.logins === undefined) return UNKNOWN_MATE_SIGN_IN;
it("ZV385: A Mate with no login evidence stays unknown", () => {
  for (const logins of [undefined, []]) {
    expect(mateSignInStanding({ ...input, logins })).toEqual({ kind: "unknown" });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | if (input.automated || input.agentReady) → if (input.automated && input.agentReady)
it("ZV386: An automated Mate or a Mate with a ready agent that needs no sign-in never asks for a personal sign-in", () => {
  const rows = [
    [
      { automated: true, agentReady: false },
      { kind: "without-sign-in", agentReady: false },
    ],
    [
      { automated: false, agentReady: true },
      { kind: "without-sign-in", agentReady: true },
    ],
  ] as const;
  for (const [facts, expected] of rows) {
    expect(mateSignInStanding({ ...input, ...facts, logins: [signedOut] })).toEqual(expected);
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | viewerCanRun: usable.some((login) => login.token || login.signer === input.viewer), → viewerCanRun: usable.some((login) => login.signer === input.viewer),
it("ZV387: A token or the viewer's own recorded login can run for them, while a colleague's recorded login still counts as signed in", () => {
  const rows = [
    [{ ...authorized, signedInBy: "owner" }, true],
    [{ ...authorized, signedInBy: "colleague" }, false],
    [{ ...authorized, token: true }, true],
  ] as const;
  for (const [login, viewerCanRun] of rows) {
    expect(mateSignInStanding({ ...input, logins: [login] })).toEqual({
      kind: "signed-in",
      viewerCanRun,
    });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | const signer = login.signedInBy ?? input.signers?.[login.key]; → const signer = login.signedInBy;
it("ZV388: HQ's current signer can establish standing for an authorized personal login, but an unread or unrelated signer cannot", () => {
  const rows = [
    [undefined, { kind: "unknown" }],
    [{ "claude-code": "owner" }, { kind: "signed-in", viewerCanRun: true }],
    [
      { codex: "owner" },
      {
        kind: "needs-sign-in",
        need: "first-sign-in",
      },
    ],
  ] as const;
  for (const [signers, expected] of rows)
    expect(mateSignInStanding({ ...input, signers, logins: [authorized] })).toMatchObject(expected);
});

// witness: packages/shared/src/zeropsAgentAuth.ts | return !token && !signer && state !== "reconnect" ? "not-authorized" : state; → return !token && !signer && state !== "reconnect" && state !== "registering" ? "not-authorized" : state;
it("ZV395: A personal credential without a recorded signer counts as signed out and gets the ordinary sign-in offer for the viewer", () => {
  const rows = [
    ["operates", true, true],
    ["watches", false, false],
    ["read_only", false, false],
  ] as const;
  for (const [entry, canSignIn, waitsOnViewer] of rows) {
    for (const state of ["authorized", "registering", "needs-reauth"] as const) {
      const standing = mateSignInStanding({ ...input, entry, logins: [{ ...authorized, state }] });
      expect(standing).toMatchObject({
        kind: "needs-sign-in",
        need: "first-sign-in",
        canSignIn,
        waitsOnViewer,
      });
      expect(mateSignInAttention(standing, "Wren")?.key ?? null).toBe(
        waitsOnViewer ? "first-sign-in" : null,
      );
    }
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | const waitsOnViewer = canSignIn && input.awaitedBy === input.viewer; → const waitsOnViewer = canSignIn;
it("ZV390: A first sign-in is offered to an operator and waits on the person the Mate names", () => {
  const rows = [
    ["owner", true],
    ["colleague", false],
    [undefined, false],
  ] as const;
  for (const [awaitedBy, waitsOnViewer] of rows) {
    expect(mateSignInStanding({ ...input, awaitedBy, logins: [signedOut] })).toMatchObject({
      kind: "needs-sign-in",
      need: "first-sign-in",
      canSignIn: true,
      waitsOnViewer,
    });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | login.state === "needs-reauth" || login.state === "reconnect" → login.state === "needs-reauth"
it("ZV391: A recorded login that needs reconnection or reauthorization still asks for sign-in again", () => {
  for (const state of ["needs-reauth", "reconnect"] as const) {
    expect(
      mateSignInStanding({ ...input, logins: [{ ...authorized, state, signedInBy: "owner" }] }),
    ).toMatchObject({ kind: "needs-sign-in", need: "sign-in-again" });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | !login.signingIn && → (login.state === "registering" || !login.signingIn) &&
it("ZV392: A login still being registered holds the sign-in even after its signer arrives", () => {
  expect(
    mateSignInStanding({
      ...input,
      logins: [{ ...authorized, state: "registering", signingIn: true, signedInBy: "owner" }],
    }),
  ).toMatchObject({ kind: "signing-in", canSignIn: true });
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
