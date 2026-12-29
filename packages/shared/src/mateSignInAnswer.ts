import {
  agentIdForDriverKind,
  type ModelSelection,
  type ZeropsAgentAuth,
  type ZeropsLogin,
} from "@t3tools/contracts";

import { openCodeRunsOnKey, type OpenCodeProviderFields } from "./openCodeKeyProviders.ts";
import type { ReadState } from "./readState.ts";
import {
  classifyZeropsAgentAuth,
  isAgentWithoutSignInReady,
  mateLoginState,
} from "./zeropsAgentAuth.ts";

export type SignInSeat = "yes" | "no" | "pending";

type DefaultLogin = Pick<
  ZeropsAgentAuth,
  "state" | "credPresent" | "providerAuth" | "verification" | "authorizedBy"
>;
type ExtraLogin = Pick<ZeropsLogin, "state" | "kind" | "verification" | "signedInBy">;

/**
 * A personal login. Without a recorded signer it is "no", because its turn is refused
 * (`loginTurnRefusal`). The project token has its own seat.
 */
export function loginSeat(row: DefaultLogin | ExtraLogin): SignInSeat {
  if ("providerAuth" in row) {
    const auth = classifyZeropsAgentAuth(row);
    if (auth.kind !== "authorized" || auth.token) return "no";
    if (mateLoginState(auth.kind, false, row.authorizedBy?.subject) !== "authorized") return "no";
    // The owner retains a definite provider answer while refreshing the check.
    return row.verification?.status === "checking" && row.providerAuth === "unknown"
      ? "pending"
      : "yes";
  }
  const state = mateLoginState(row.state, false, row.signedInBy);
  if (state === "authorized") return "yes";
  return row.kind === "subscription" &&
    state === "registering" &&
    row.verification?.status === "checking"
    ? "pending"
    : "no";
}

export function tokenSeat(agent: Pick<ZeropsAgentAuth, "state" | "verification">): SignInSeat {
  if (agent.state !== "authorized-token") return "no";
  const status = agent.verification?.status;
  if (status === "checking") return "pending";
  return status === "authenticated" ? "yes" : "no";
}

/**
 * Whether an instance stands in for the person's sign-in, so a Mate may run on it before they
 * sign in to an agent of their own: a ready agent Mate signs nobody in to
 * (`isAgentWithoutSignInReady`), OpenCode only on a model key the person set (`openCodeRunsOnKey`)
 * or once they chose it as the Mate's default model. OpenCode's free models never stand in by
 * being there: they are listed with no account, sooner or later as OpenCode starts, and nothing
 * may start on them until the person chooses them. Every surface that says whether the Mate is
 * signed in reads the Mate's answer this feeds (`signInIdentity`), never this.
 */
export function standsInForSignIn(
  provider: OpenCodeProviderFields,
  /** The Mate's default model (its settings' `defaultModelSelection`). */
  defaultModel: Pick<ModelSelection, "instanceId"> | null | undefined,
): boolean {
  return (
    isAgentWithoutSignInReady(provider) &&
    (provider.driver !== "opencode" ||
      openCodeRunsOnKey([provider]) ||
      provider.instanceId === defaultModel?.instanceId)
  );
}

export function standInSeat(
  provider: OpenCodeProviderFields,
  probe: ReadState,
  defaultModel: Pick<ModelSelection, "instanceId"> | null | undefined,
): SignInSeat {
  if (agentIdForDriverKind(provider.driver) !== undefined || probe === "failed") return "no";
  if (probe === "pending") return "pending";
  return standsInForSignIn(provider, defaultModel) ? "yes" : "no";
}

type SignInIdentity =
  | { readonly signIn: "not-needed"; readonly runsWithoutSignIn?: boolean }
  | { readonly signIn: "needed"; readonly runsWithoutSignIn: false }
  | { readonly signIn?: never; readonly runsWithoutSignIn?: never };

/** An absent answer lets HQ keep its last observation. Alternatives are stand-ins and tokens. */
export function signInIdentity({
  logins,
  alternatives,
}: {
  readonly logins: ReadonlyArray<SignInSeat>;
  readonly alternatives: ReadonlyArray<SignInSeat>;
}): SignInIdentity {
  if (alternatives.includes("yes")) return { signIn: "not-needed", runsWithoutSignIn: true };
  const alternativePending = alternatives.includes("pending");
  if (logins.includes("yes")) {
    return alternativePending
      ? { signIn: "not-needed" }
      : { signIn: "not-needed", runsWithoutSignIn: false };
  }
  if (alternativePending || logins.includes("pending")) return {};
  return { signIn: "needed", runsWithoutSignIn: false };
}
