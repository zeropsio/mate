/**
 * Who may act on a login (D6, `ZeropsProjectSigners`): a personal login acts for its person
 * alone. The member this server saw sign a login in alone checks it, registers it again, signs it
 * out or removes it; the member who started a sign-in still running on it alone cancels it or
 * enters its code. Another member's own sign-in there ends the one its starter left running. A
 * login nobody signed in through Mate (a project token, no record) names nobody, and stays every
 * member's.
 *
 * One table, read by the services that own each act (`ZeropsAgentAuth` and `ZeropsLogins`
 * check, `ZeropsSignOut` signs out and removes, `ZeropsAgentLogin` cancels and takes a code),
 * so the transport only passes the asking session on.
 *
 * @module loginActs
 */
import {
  type SessionSubject,
  ZeropsAgentLoginError,
  type ZeropsUserId,
  zeropsUserIdOf,
} from "@t3tools/contracts";

export type LoginAct = "check" | "sign-out" | "remove" | "cancel" | "enter-code";

/** The server's own act on a login (offboarding, a sign-out ending its sign-in): no person asks. */
export const BY_SERVER: unique symbol = Symbol("loginActs/server");

/**
 * The server ending what some people leave behind (offboarding). It signs their login out, but a
 * sign-in still running on it is its starter's: only one started by a person it `ends` ends too.
 */
export interface Offboarder {
  readonly ends: (person: ZeropsUserId) => boolean;
  /**
   * Given, only the sessions an earlier sign-out left are stopped, those opened before this
   * (ISO 8601): the credential and the later ones may be another person's.
   */
  readonly sessionsBefore?: string;
}

/** Who asks for an act: a session, by its subject, or the server itself. */
export type LoginAsker = SessionSubject | typeof BY_SERVER | Offboarder;

export const isOffboarder = (asker: LoginAsker): asker is Offboarder => typeof asker === "object";

/** The people a login names: who signed it in, and who started the sign-in still running on it. */
export interface LoginHolders {
  readonly signer?: ZeropsUserId | undefined;
  readonly starter?: ZeropsUserId | undefined;
}

const LOGIN_ACTS: Record<
  LoginAct,
  { readonly holder: keyof LoginHolders; readonly detail: string }
> = {
  check: {
    holder: "signer",
    detail: "Only the member who signed this login in can check or register it again.",
  },
  "sign-out": {
    holder: "signer",
    detail: "Only the member who signed this login in can sign it out.",
  },
  remove: { holder: "signer", detail: "Only the member who signed this login in can remove it." },
  cancel: { holder: "starter", detail: "Only the member who started this sign-in can cancel it." },
  "enter-code": {
    holder: "starter",
    detail: "Only the member who started this sign-in can enter its code.",
  },
};

/** The refusal of `act` to `asker`, or none where the act is theirs. */
export const loginActRefusal = (
  act: LoginAct,
  holders: LoginHolders,
  asker: LoginAsker,
): ZeropsAgentLoginError | undefined => {
  if (asker === BY_SERVER || isOffboarder(asker)) return undefined;
  const rule = LOGIN_ACTS[act];
  const holder = holders[rule.holder];
  return holder === undefined || holder === zeropsUserIdOf(asker)
    ? undefined
    : new ZeropsAgentLoginError({ reason: "invalid-login", detail: rule.detail });
};
