import type { ZeropsLoginState } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import type { OverviewIdentity } from "@t3tools/shared/mateLink";

interface MateSignInLogin {
  readonly state?: ZeropsLoginState | undefined;
  readonly token: boolean;
  readonly signedInBy: string | null;
}

interface SignInStandingBase {
  readonly canSignIn: boolean;
  readonly waitsOnViewer: boolean;
  readonly line: string;
}

export type MateSignInStanding =
  | { readonly kind: "unknown" }
  | { readonly kind: "without-sign-in"; readonly agentReady: boolean }
  | { readonly kind: "signed-in"; readonly viewerCanRun: boolean }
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
  if (input.automated) return { kind: "without-sign-in", agentReady: false };
  const { signIn, runsWithoutSignIn } = input.identity ?? {};
  if (signIn === undefined) return UNKNOWN_MATE_SIGN_IN;
  if (runsWithoutSignIn === true) return { kind: "without-sign-in", agentReady: true };

  const logins = Object.values(input.logins ?? {});
  if (signIn === "not-needed")
    return {
      kind: "signed-in",
      viewerCanRun: logins.some(
        (login) =>
          login.state === "authorized" && (login.token || login.signedInBy === input.viewer),
      ),
    };

  const canSignIn = input.entry === "operates";
  const waitsOnViewer = input.viewer !== undefined && input.ownerUserId === input.viewer;
  const need =
    input.everSignedIn ||
    logins.some((login) => login.state === "needs-reauth" || login.state === "reconnect")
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
