import { isZeropsAgentId, ZeropsAgentId, type ZeropsLoginState } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import type { OverviewIdentity, OverviewLogins } from "@t3tools/shared/mateLink";
import { ZEROPS_AGENT_NAMES } from "./agentSignIn.ts";

interface MateSignInLogin {
  readonly state?: ZeropsLoginState | undefined;
  readonly token: boolean;
  readonly signedInBy: string | null;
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

export type MateSignInStanding =
  | { readonly kind: "unknown" }
  | {
      readonly kind: "without-sign-in";
      readonly agentReady: boolean;
      readonly signedInAgents: readonly ZeropsAgentId[];
    }
  | {
      readonly kind: "signed-in";
      readonly viewerCanRun: boolean;
      readonly signedInAgents: readonly ZeropsAgentId[];
    }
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
  if (input.automated) return { kind: "without-sign-in", agentReady: false, signedInAgents: [] };
  const { signIn, runsWithoutSignIn } = input.identity ?? {};
  if (signIn === undefined) return UNKNOWN_MATE_SIGN_IN;

  const logins = Object.entries(input.logins ?? {});
  if (signIn === "not-needed" || runsWithoutSignIn === true) {
    const signedInAgents = logins.flatMap(([id, login]) =>
      isZeropsAgentId(id) && mateLoginSigner(login) !== null ? [id] : [],
    );
    if (runsWithoutSignIn === true)
      return { kind: "without-sign-in", agentReady: true, signedInAgents };
    return {
      kind: "signed-in",
      viewerCanRun: logins.some(
        ([, login]) => loginAuthorized(login) && (login.token || login.signedInBy === input.viewer),
      ),
      signedInAgents,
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

export function mateAgentSummary(standing: MateSignInStanding): string | undefined {
  if ("signedInAgents" in standing && standing.signedInAgents.length > 0) {
    const agents = standing.signedInAgents.map((id) => ZEROPS_AGENT_NAMES[id]);
    return `${AGENT_LIST.format(agents)} signed in`;
  }
  if (standing.kind === "without-sign-in" && standing.agentReady)
    return "Agent ready without sign-in";
  return undefined;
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
