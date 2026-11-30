import { expect, it } from "vite-plus/test";
import {
  mateSignInAttention,
  mateSignInLine,
  mateSignInStanding,
  type MateSignInLogin,
} from "./mateSignIn.ts";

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
it("ZV+7: A Mate with no login evidence stays unknown", () => {
  for (const logins of [undefined, []]) {
    expect(mateSignInStanding({ ...input, logins })).toEqual({ kind: "unknown" });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | if (input.automated || input.agentReady) → if (input.automated && input.agentReady)
it("ZV+8: An automated Mate or a Mate with a ready agent that needs no sign-in never asks for a personal sign-in", () => {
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
it("ZV+9: A token or the viewer's own recorded login can run for them, while a colleague's recorded login still counts as signed in", () => {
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

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | signer: login.signedInBy ?? input.signers?.[login.key], → signer: login.signedInBy,
it("ZV+10: HQ's current signer can establish standing for an authorized personal login, but an unread or unrelated signer cannot", () => {
  const rows = [
    [undefined, { kind: "unknown" }],
    [{ "claude-code": "owner" }, { kind: "signed-in", viewerCanRun: true }],
    [
      { codex: "owner" },
      {
        kind: "signed-in-outside-mate",
        need: "outside-mate",
        replace: ["claude-code"],
      },
    ],
  ] as const;
  for (const [signers, expected] of rows)
    expect(mateSignInStanding({ ...input, signers, logins: [authorized] })).toMatchObject(expected);
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | const canSignIn = input.entry === "operates"; → const canSignIn = input.entry === "operates" || input.entry === "watches";
it("ZV+11: A personal provider signed in outside Mate says so, offers Mate sign-in to an operator and only its standing to a watcher", () => {
  const rows = [
    ["operates", true, true],
    ["watches", false, false],
    ["read_only", false, false],
  ] as const;
  for (const [entry, canSignIn, waitsOnViewer] of rows) {
    const standing = mateSignInStanding({ ...input, entry, logins: [authorized] });
    expect(standing).toEqual({
      kind: "signed-in-outside-mate",
      need: "outside-mate",
      replace: ["claude-code"],
      canSignIn,
      waitsOnViewer,
      line: "Signed in outside this Mate",
    });
    expect(mateSignInLine(standing, false)).toBe("Signed in outside this Mate");
    expect(mateSignInAttention(standing, "Wren")?.text ?? null).toBe(
      waitsOnViewer ? "Wren is signed in outside this Mate. Sign in here to make it yours." : null,
    );
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | const waitsOnViewer = canSignIn && input.awaitedBy === input.viewer; → const waitsOnViewer = canSignIn;
it("ZV+12: A first sign-in is offered to an operator and waits on the person the Mate names", () => {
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
      replace: [],
    });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | login.state === "needs-reauth" || login.state === "reconnect" → login.state === "needs-reauth"
it("ZV+13: A recorded login that needs reconnection or reauthorization still asks for sign-in again", () => {
  for (const state of ["needs-reauth", "reconnect"] as const) {
    expect(
      mateSignInStanding({ ...input, logins: [{ ...authorized, state, signedInBy: "owner" }] }),
    ).toMatchObject({ kind: "needs-sign-in", need: "sign-in-again" });
  }
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | !login.signingIn && → (login.state === "registering" || !login.signingIn) &&
it("ZV+14: A login still being registered holds the sign-in even after its signer arrives", () => {
  expect(
    mateSignInStanding({
      ...input,
      logins: [{ ...authorized, state: "registering", signingIn: true, signedInBy: "owner" }],
    }),
  ).toMatchObject({ kind: "signing-in", canSignIn: true });
});

// witness: packages/client-runtime/src/zerops/mateSignIn.ts | logins.some((login) => login.state === "registering" && !login.signingIn) → logins.every((login) => login.state === "registering" && !login.signingIn)
it("ZV+15: A provider check in progress leaves the sign-in standing unknown when no other login is usable", () => {
  const logins = [{ ...authorized, state: "registering" }, signedOut] as const;
  expect(mateSignInStanding({ ...input, logins })).toEqual({ kind: "unknown" });
});
