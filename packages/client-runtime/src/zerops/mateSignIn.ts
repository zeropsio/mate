import { ZeropsAgentId, type ZeropsLoginState } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import type { OverviewIdentity } from "@t3tools/shared/mateLink";

import { needsSignIn, SIGN_IN_WORDS } from "./signInWords.ts";

interface MateSignInLogin {
  readonly state?: ZeropsLoginState | undefined;
  readonly token: boolean;
  readonly present: boolean;
}

function loginAuthorized(login: MateSignInLogin): boolean {
  return login.state === "authorized";
}

/** Who signs each login in now, as HQ says it (`signedInNow`): API tokens and expired logins none. */
export type MateSigners = Readonly<Record<string, string>>;

export type RecordedAgentSignIn =
  | { readonly agentId: ZeropsAgentId; readonly kind: "key" }
  | { readonly agentId: ZeropsAgentId; readonly kind: "personal"; readonly signer: string };

/**
 * The agent sign-ins HQ can name while the Mate's own feed is unavailable: a key from its logins, a
 * person only as HQ's `signedInNow` names them.
 */
export function recordedAgentSignIns(
  logins: Readonly<Record<string, MateSignInLogin>> | undefined,
  signers: MateSigners | undefined,
) {
  return ZeropsAgentId.literals.flatMap<RecordedAgentSignIn>((agentId) => {
    const login = logins?.[agentId];
    if (login === undefined) return [];
    if (login.present && login.token) return [{ agentId, kind: "key" }];
    const signer = signers?.[agentId];
    return signer === undefined ? [] : [{ agentId, kind: "personal", signer }];
  });
}

interface SignInStandingBase {
  readonly canSignIn: boolean;
  readonly waitsOnViewer: boolean;
}

/** The agents a person signed in, and those that run on an API key, which is nobody's sign-in. */
interface MateAgentLogins {
  readonly signedInAgents: readonly ZeropsAgentId[];
  readonly keyAgents: readonly ZeropsAgentId[];
}

export type MateSignInStanding =
  /** The Mate has not given its verdict; HQ's login digest, once read, still names who signed in. */
  (
    | ({ readonly kind: "unknown" } & Partial<MateAgentLogins>)
    | ({ readonly kind: "without-sign-in"; readonly agentReady: boolean } & MateAgentLogins)
    | ({ readonly kind: "signed-in"; readonly viewerCanRun: boolean } & MateAgentLogins)
    | (SignInStandingBase & {
        readonly kind: "signing-in" | "needs-sign-in";
        readonly need: "first-sign-in" | "sign-in-again";
        /** The reader's own sign-in was accepted and the Mate finishes it (`finishesSignIn`). */
        readonly finishes?: true;
      })
  ) & {
    /**
     * `mate.asksViewerToSignIn`: its sign-in holds the reader now (`asksViewerToSignIn`), as the
     * `mateSignIn` projection answers it for every surface; absent where it does not.
     */
    readonly asksViewer?: true;
  };

export const UNKNOWN_MATE_SIGN_IN: MateSignInStanding = { kind: "unknown" };

/**
 * The Mate reports whether it needs a sign-in. HQ names the person, their entry, whether the Mate
 * is theirs (`mine`) and who signs each login in now (`signers`).
 */
export function mateSignInStanding(input: {
  readonly viewer: string | undefined;
  readonly entry: HqMateEntry | undefined;
  readonly mine: boolean | undefined;
  readonly signers: MateSigners | undefined;
  readonly everSignedIn: boolean;
  readonly automated: boolean;
  readonly identity: Pick<OverviewIdentity, "signIn" | "runsWithoutSignIn"> | undefined;
  readonly logins: Readonly<Record<string, MateSignInLogin>> | undefined;
  readonly signingIn: boolean;
  /** The reader's own sign-in was accepted and is being finished (`finishesSignIn`). */
  readonly finishes: boolean;
}): MateSignInStanding {
  const logins = Object.entries(input.logins ?? {});
  const recorded = recordedAgentSignIns(input.logins, input.signers);
  const agentLogins: MateAgentLogins = {
    signedInAgents: recorded.flatMap(({ agentId, kind }) => (kind === "personal" ? [agentId] : [])),
    keyAgents: recorded.flatMap(({ agentId, kind }) => (kind === "key" ? [agentId] : [])),
  };
  const { signIn, runsWithoutSignIn } = input.identity ?? {};
  // An automated Mate never asks for a person's sign-in; its agent is ready when the Mate says so.
  if (input.automated)
    return { kind: "without-sign-in", agentReady: runsWithoutSignIn === true, ...agentLogins };
  if (signIn === undefined)
    return input.logins === undefined ? UNKNOWN_MATE_SIGN_IN : { kind: "unknown", ...agentLogins };

  if (signIn === "not-needed" || runsWithoutSignIn === true) {
    if (runsWithoutSignIn === true)
      return { kind: "without-sign-in", agentReady: true, ...agentLogins };
    return {
      kind: "signed-in",
      viewerCanRun: logins.some(
        ([agentId, login]) =>
          (login.token && loginAuthorized(login)) ||
          (input.viewer !== undefined && input.signers?.[agentId] === input.viewer),
      ),
      ...agentLogins,
    };
  }

  const canSignIn = input.entry === "operates";
  const waitsOnViewer = input.mine === true;
  const need =
    input.everSignedIn ||
    logins.some(([, login]) => login.state === "needs-reauth" || login.state === "reconnect")
      ? "sign-in-again"
      : "first-sign-in";
  return {
    kind: input.signingIn ? "signing-in" : "needs-sign-in",
    canSignIn,
    waitsOnViewer,
    need,
    ...(input.finishes ? { finishes: true as const } : {}),
  };
}

export function mateSignInNeeded(
  standing: MateSignInStanding,
): standing is Extract<MateSignInStanding, { readonly kind: "signing-in" | "needs-sign-in" }> {
  return standing.kind === "needs-sign-in" || standing.kind === "signing-in";
}

/** It needs a sign-in, and the reader is the one to give it (HQ's `waitsOnViewer`). */
export function mateSignInWaitsOnViewer(standing: MateSignInStanding): boolean {
  return mateSignInNeeded(standing) && standing.waitsOnViewer;
}

/** A first sign-in takes the row's second line while no ask has taken it. */
export function mateSignInLine(standing: MateSignInStanding, asked: boolean): string | undefined {
  return mateSignInNeeded(standing) && (!asked || standing.need !== "first-sign-in")
    ? SIGN_IN_WORDS.needs
    : undefined;
}

/**
 * Whether no agent is signed in to a Mate: it waits for a sign-in, or it has not given its verdict
 * and HQ's login digest, once read, records no agent signed in or on an API key (a login with no
 * recorded signer counts as none). A Mate that runs without a personal sign-in always has one.
 */
export function mateNoAgentSignedIn(standing: MateSignInStanding): boolean {
  if (mateSignInNeeded(standing)) return true;
  return (
    standing.kind === "unknown" &&
    standing.signedInAgents !== undefined &&
    standing.signedInAgents.length === 0 &&
    (standing.keyAgents ?? []).length === 0
  );
}

/** The reason this Mate asks for a sign-in in places that show what needs the person's attention. */
export function mateSignInAttention(standing: MateSignInStanding, name: string) {
  if (!mateSignInNeeded(standing) || !standing.waitsOnViewer) return null;
  return {
    key: standing.need,
    severity: "attention" as const,
    text: `${needsSignIn(name)}.`,
    summary: standing.kind === "signing-in" ? "Finish sign-in" : SIGN_IN_WORDS.press,
    actionLabel: "Open",
  };
}
