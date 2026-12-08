import { isZeropsAgentId, ZeropsAgentId, type ZeropsLoginState } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import type { OverviewIdentity, OverviewLogins } from "@t3tools/shared/mateLink";
import { ZEROPS_AGENT_NAMES } from "./agentSignIn.ts";

interface MateSignInLogin {
  readonly state?: ZeropsLoginState | undefined;
  readonly token: boolean;
  readonly signedInBy: string | null;
  /** Its credential is there (`LoginDigest.present`); a row that does not say counts as there. */
  readonly present?: boolean | undefined;
}

function loginAuthorized(login: MateSignInLogin): boolean {
  return login.state === "authorized";
}

export function mateLoginSigner(login: MateSignInLogin): string | null {
  return !login.token && loginAuthorized(login) ? login.signedInBy : null;
}

export type RecordedAgentSignIn =
  | { readonly agentId: ZeropsAgentId; readonly kind: "key" }
  | { readonly agentId: ZeropsAgentId; readonly kind: "personal"; readonly signer: string };

/** The agent sign-ins HQ can name while the Mate's own feed is unavailable. */
export function recordedAgentSignIns(logins: OverviewLogins | undefined) {
  return ZeropsAgentId.literals.flatMap<RecordedAgentSignIn>((agentId) => {
    const login = logins?.[agentId];
    if (login === undefined) return [];
    if (login.present && login.token) return [{ agentId, kind: "key" }];
    const signer = mateLoginSigner(login);
    return signer === null ? [] : [{ agentId, kind: "personal", signer }];
  });
}

interface SignInStandingBase {
  readonly canSignIn: boolean;
  readonly waitsOnViewer: boolean;
  readonly line: string;
}

/** The agents a person signed in, and those that run on an API key, which is nobody's sign-in. */
interface MateAgentLogins {
  readonly signedInAgents: readonly ZeropsAgentId[];
  readonly keyAgents: readonly ZeropsAgentId[];
}

export type MateSignInStanding =
  /** The Mate has not given its verdict; HQ's login digest, once read, still names who signed in. */
  | ({ readonly kind: "unknown" } & Partial<MateAgentLogins>)
  | ({ readonly kind: "without-sign-in"; readonly agentReady: boolean } & MateAgentLogins)
  | ({ readonly kind: "signed-in"; readonly viewerCanRun: boolean } & MateAgentLogins)
  | (SignInStandingBase & {
      readonly kind: "signing-in" | "needs-sign-in";
      readonly need: "first-sign-in" | "sign-in-again";
    });

export const UNKNOWN_MATE_SIGN_IN: MateSignInStanding = { kind: "unknown" };

/** The Mate reports whether it needs a sign-in. HQ names the person and their entry. */
export function mateSignInStanding(input: {
  readonly viewer: string | undefined;
  readonly entry: HqMateEntry | undefined;
  readonly ownerUserId: string | null | undefined;
  readonly everSignedIn: boolean;
  readonly automated: boolean;
  readonly identity: Pick<OverviewIdentity, "signIn" | "runsWithoutSignIn"> | undefined;
  readonly logins: Readonly<Record<string, MateSignInLogin>> | undefined;
  readonly signingIn: boolean;
}): MateSignInStanding {
  const logins = Object.entries(input.logins ?? {});
  const agents = (holds: (login: MateSignInLogin) => boolean) =>
    logins.flatMap(([id, login]) => (isZeropsAgentId(id) && holds(login) ? [id] : []));
  const agentLogins: MateAgentLogins = {
    signedInAgents: agents((login) => mateLoginSigner(login) !== null),
    keyAgents: agents((login) => login.token && login.present !== false),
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
        ([, login]) => loginAuthorized(login) && (login.token || login.signedInBy === input.viewer),
      ),
      ...agentLogins,
    };
  }

  const canSignIn = input.entry === "operates";
  const waitsOnViewer = input.viewer !== undefined && input.ownerUserId === input.viewer;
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
    line: waitsOnViewer
      ? "Waiting for your sign-in"
      : input.ownerUserId == null
        ? "Nobody has signed in yet"
        : "Waiting for sign-in",
  };
}

export function mateSignInNeeded(
  standing: MateSignInStanding,
): standing is Extract<MateSignInStanding, { readonly line: string }> {
  return standing.kind === "needs-sign-in" || standing.kind === "signing-in";
}

/** A first sign-in takes the row's second line while no ask has taken it. */
export function mateSignInLine(standing: MateSignInStanding, asked: boolean): string | undefined {
  return mateSignInNeeded(standing) && (!asked || standing.need !== "first-sign-in")
    ? standing.line
    : undefined;
}

const AGENT_LIST = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * The agents a Mate runs on, in a few words: those a person signed in, those on an API key, an
 * agent ready without a sign-in, or none signed in while it needs a sign-in or has not given its
 * verdict; nothing while HQ's logins are unread or a working login is no agent's.
 */
export function mateAgentSummary(standing: MateSignInStanding): string | undefined {
  if (mateSignInNeeded(standing)) return "No agent signed in";
  const { signedInAgents, keyAgents = [] } = standing;
  if (signedInAgents === undefined) return undefined;
  const named = (ids: readonly ZeropsAgentId[]) =>
    AGENT_LIST.format(ids.map((id) => ZEROPS_AGENT_NAMES[id]));
  const parts = [
    signedInAgents.length > 0 ? `${named(signedInAgents)} signed in` : undefined,
    keyAgents.length > 0 ? `${named(keyAgents)} on an API key` : undefined,
  ].filter((part) => part !== undefined);
  if (parts.length > 0) return parts.join(", ");
  if (standing.kind === "without-sign-in" && standing.agentReady)
    return "Agent ready without sign-in";
  return standing.kind === "unknown" ? "No agent signed in" : undefined;
}

/** The reason this Mate asks for a sign-in in places that show what needs the person's attention. */
export function mateSignInAttention(standing: MateSignInStanding, name: string) {
  if (!mateSignInNeeded(standing) || !standing.waitsOnViewer) return null;
  const text =
    standing.need === "sign-in-again"
      ? `${name}'s coding agent needs you to sign in again.`
      : `${name} needs a sign-in to start.`;
  return {
    key: standing.need,
    severity: "attention" as const,
    text,
    summary: standing.kind === "signing-in" ? "Finish sign-in" : "Sign in",
    actionLabel: "Open",
  };
}
