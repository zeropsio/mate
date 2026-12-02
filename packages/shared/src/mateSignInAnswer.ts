import {
  agentIdForDriverKind,
  type ModelSelection,
  type ZeropsAgentAuth,
  type ZeropsLogin,
} from "@t3tools/contracts";

import { standsInForSignIn, type OpenCodeProviderFields } from "./openCodeKeyProviders.ts";
import type { ReadState } from "./readState.ts";
import { classifyZeropsAgentAuth } from "./zeropsAgentAuth.ts";

export type SignInSeat = "yes" | "no" | "pending";

type DefaultLogin = Pick<
  ZeropsAgentAuth,
  "state" | "credPresent" | "providerAuth" | "verification"
>;
type ExtraLogin = Pick<ZeropsLogin, "state" | "kind" | "verification">;

/** A personal login. The project token has its own seat. */
export function loginSeat(row: DefaultLogin | ExtraLogin): SignInSeat {
  if ("providerAuth" in row) {
    const auth = classifyZeropsAgentAuth(row);
    if (auth.kind !== "authorized" || auth.token) return "no";
    // The owner retains a definite provider answer while refreshing the check.
    return row.verification?.status === "checking" && row.providerAuth === "unknown"
      ? "pending"
      : "yes";
  }
  if (row.state === "authorized") return "yes";
  return row.kind === "subscription" &&
    row.state === "registering" &&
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
