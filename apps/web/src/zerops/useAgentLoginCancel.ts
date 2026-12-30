import type { EnvironmentId, ZeropsAgentId } from "@t3tools/contracts";
import { useCallback } from "react";

import { zeropsCommands } from "../state/zeropsCommands";
import { useMateCommand } from "~/zerops/accountEnvironments";

export function useAgentLoginCancel(
  environmentId: EnvironmentId | null,
): (agentId: ZeropsAgentId, loginId?: string) => Promise<boolean> {
  const cancelLogin = useMateCommand(zeropsCommands.agentLoginCancel, "zerops agent login cancel");

  return useCallback(
    async (agentId: ZeropsAgentId, loginId?: string) => {
      if (environmentId === null) return false;
      const result = await cancelLogin({
        environmentId,
        input: { agentId, ...(loginId === undefined ? {} : { loginId }) },
      });
      return result._tag === "Success";
    },
    [environmentId, cancelLogin],
  );
}
