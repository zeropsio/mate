import type { mateActions } from "@t3tools/client-runtime/data";
import type { ZeropsAgentId } from "@t3tools/contracts";

type RetainedAction = Pick<
  ReturnType<typeof mateActions.derive>[number],
  "action" | "target" | "pending" | "error"
>;

/** How the last sign-out or removal of a login stands. */
export interface LoginActStatus {
  readonly act?: "sign-out" | "remove" | undefined;
  readonly pending: boolean;
  readonly error: string | undefined;
}

const NO_ACT: LoginActStatus = { pending: false, error: undefined };

/**
 * The last sign-out or removal asked of a login, an agent's own where `loginId` is undefined.
 * A sign-in started after it clears its failure. `actions` come newest first (`mateActions`).
 */
export function lastLoginAct(
  actions: ReadonlyArray<RetainedAction>,
  agentId: ZeropsAgentId,
  loginId?: string,
): LoginActStatus | undefined {
  for (const { action, target, pending, error } of actions) {
    const same = target.agentId === agentId && target.loginId === loginId;
    if (action === "agentLoginStart" && same && error === null) return NO_ACT;
    const act =
      action === "agentSignOut" && same
        ? "sign-out"
        : action === "loginRemove" && loginId !== undefined && target.id === loginId
          ? "remove"
          : undefined;
    if (act !== undefined) return { act, pending, error: error ?? undefined };
  }
  return undefined;
}
