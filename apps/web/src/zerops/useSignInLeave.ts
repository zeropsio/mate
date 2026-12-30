/**
 * A person leaving a sign-in whose dialog they close: it ends (`leavingEnds`), and the Mate lets go
 * of an account added for it. Leaving for the provider's page, another tab or another conversation
 * is no close, and the sign-in runs on.
 */
import { leavingEnds } from "@t3tools/client-runtime/zerops/agentLogin";
import type { EnvironmentId, ZeropsAgentId, ZeropsAgentLoginState } from "@t3tools/contracts";
import { useCallback } from "react";

import { useAgentLoginCancel } from "./useAgentLoginCancel";
import { useZeropsSessionOptional } from "./ZeropsSessionProvider";

export function useSignInLeave(
  environmentId: EnvironmentId | null,
): (agentId: ZeropsAgentId, login: ZeropsAgentLoginState | undefined, loginId?: string) => void {
  const cancel = useAgentLoginCancel(environmentId);
  const viewer = useZeropsSessionOptional()?.user?.id;
  return useCallback(
    (agentId, login, loginId) => {
      if (leavingEnds(login, viewer)) cancel(agentId, loginId);
    },
    [cancel, viewer],
  );
}
