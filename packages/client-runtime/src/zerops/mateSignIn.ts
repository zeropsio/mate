import { isZeropsAgentId, type ZeropsAgentId, type ZeropsLoginState } from "@t3tools/contracts";
import type { HqMateEntry } from "@t3tools/shared/hqStream";
import { ZEROPS_AGENT_NAMES } from "./agentSignIn.ts";

const providerList = new Intl.ListFormat("en", { type: "conjunction" });

export function terminalSignInLine(providers: ReadonlyArray<string>): string {
  return `${providerList.format(providers)} ${providers.length === 1 ? "was" : "were"} signed in from a terminal.`;
}

export interface MateSignInLogin {
  readonly key: string;
  readonly state?: ZeropsLoginState | undefined;
  readonly present: boolean;
  readonly token: boolean;
  readonly signedInBy?: string | null | undefined;
  readonly signingIn?: boolean;
}

interface SignInStandingBase {
  readonly canSignIn: boolean;
  readonly waitsOnViewer: boolean;
  readonly replace: ReadonlyArray<ZeropsAgentId>;
  readonly line: string;
}

export type MateSignInStanding =
  | { readonly kind: "unknown" }
  | { readonly kind: "without-sign-in"; readonly agentReady: boolean }
  | { readonly kind: "signed-in"; readonly viewerCanRun: boolean }
  | (SignInStandingBase & {
      readonly kind: "signing-in" | "needs-sign-in";
      readonly need: "first-sign-in" | "sign-in-again";
    })
  | (SignInStandingBase & {
      readonly kind: "signed-in-outside-mate";
      readonly need: "outside-mate";
    });

export const UNKNOWN_MATE_SIGN_IN: MateSignInStanding = { kind: "unknown" };

/** A personal provider credential is usable in Mate only with a recorded signer. */
export function mateSignInStanding(input: {
  readonly viewer: string | undefined;
  readonly entry: HqMateEntry | undefined;
  readonly awaitedBy: string | null | undefined;
  readonly signers: Readonly<Record<string, string>> | undefined;
  readonly everSignedIn: boolean;
  readonly automated: boolean;
  readonly agentReady: boolean;
  readonly logins: ReadonlyArray<MateSignInLogin> | undefined;
}): MateSignInStanding {
  if (input.automated || input.agentReady)
    return { kind: "without-sign-in", agentReady: !input.automated };
  if (input.logins === undefined || input.logins.length === 0) return UNKNOWN_MATE_SIGN_IN;

  const logins = input.logins.map((login) => ({
    ...login,
    signer: login.signedInBy ?? input.signers?.[login.key],
    state: login.state ?? (login.present ? "authorized" : "not-authorized"),
  }));
  const usable = logins.filter(
    (login) =>
      !login.signingIn &&
      (login.state === "authorized" || login.state === "registering") &&
      (login.token || login.signer !== undefined),
  );
  if (usable.length > 0)
    return {
      kind: "signed-in",
      viewerCanRun: usable.some((login) => login.token || login.signer === input.viewer),
    };
  // HQ may still supply a personal login's signer. An unfinished provider check also says
  // nothing about who needs to act.
  if (
    input.viewer === undefined ||
    input.signers === undefined ||
    input.entry === undefined ||
    logins.some((login) => login.state === "registering" && !login.signingIn)
  )
    return UNKNOWN_MATE_SIGN_IN;

  const replace = logins.flatMap((login) =>
    login.state === "authorized" &&
    login.present &&
    login.signer === undefined &&
    !login.token &&
    isZeropsAgentId(login.key) &&
    !login.signingIn
      ? [login.key]
      : [],
  );
  const canSignIn = input.entry === "operates";
  const waitsOnViewer = canSignIn && input.awaitedBy === input.viewer;
  if (replace.length > 0)
    return {
      kind: "signed-in-outside-mate",
      canSignIn,
      waitsOnViewer,
      need: "outside-mate",
      replace,
      line: terminalSignInLine(replace.map((id) => ZEROPS_AGENT_NAMES[id])),
    };
  const need =
    input.everSignedIn ||
    logins.some((login) => login.state === "needs-reauth" || login.state === "reconnect")
      ? "sign-in-again"
      : "first-sign-in";
  return {
    kind: logins.some((login) => login.signingIn) ? "signing-in" : "needs-sign-in",
    canSignIn,
    waitsOnViewer,
    need,
    replace,
    line: waitsOnViewer
      ? "Waiting for your sign-in"
      : input.awaitedBy == null
        ? "Nobody has signed in yet"
        : "Waiting for sign-in",
  };
}

export function mateSignInNeeded(
  standing: MateSignInStanding,
): standing is Extract<MateSignInStanding, { readonly line: string }> {
  return (
    standing.kind === "needs-sign-in" ||
    standing.kind === "signing-in" ||
    standing.kind === "signed-in-outside-mate"
  );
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
    standing.kind === "signed-in-outside-mate"
      ? `${standing.line} Sign in here to make it yours.`
      : standing.need === "sign-in-again"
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
