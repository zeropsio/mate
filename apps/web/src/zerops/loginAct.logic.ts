import type { mateActions } from "@t3tools/client-runtime/data";
import type { MateLoginRow } from "@t3tools/client-runtime/zerops/logins";
import type { ZeropsAgentId, ZeropsLogin, ZeropsUserId } from "@t3tools/contracts";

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

/** How the last act on a further login stands, by its row. */
export type LoginActOf = (login: MateLoginRow) => LoginActStatus;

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

/**
 * Whether a further login's row offers Sign out: to its signer, or anyone where none is recorded.
 * A sign-out that failed can be pressed again even when the credential is already gone.
 */
export function extraLoginSignsOut(
  login: Pick<ZeropsLogin, "kind" | "state" | "signedInBy">,
  viewer: ZeropsUserId | undefined,
  status: LoginActStatus | undefined,
): boolean {
  // A subscription with its credential in this container holds a login, whatever its check says;
  // reconnect names a login the project had that this container lacks (ZeropsTurnAdmission).
  const holds =
    login.kind === "subscription" &&
    login.state !== "not-authorized" &&
    login.state !== "reconnect";
  const failed = status?.act === "sign-out" && status.error !== undefined;
  return (holds || failed) && (login.signedInBy === undefined || login.signedInBy === viewer);
}
