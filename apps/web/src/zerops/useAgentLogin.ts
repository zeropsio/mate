import type { EnvironmentId, ZeropsAgentId } from "@t3tools/contracts";
import { useCallback } from "react";

import { useAtomCommand } from "../state/use-atom-command";
import { zeropsCommands } from "../state/zeropsCommands";

/** Start on the Mate; its live attempt carries the terminal address and sign-in steps. */
export function useAgentLogin(
  environmentId: EnvironmentId | null,
): (agentId: ZeropsAgentId, loginId?: string) => void {
  const startLogin = useAtomCommand(zeropsCommands.agentLoginStart, "zerops agent login start");
  return useCallback(
    (agentId: ZeropsAgentId, loginId?: string) => {
      if (environmentId === null) return;
      void startLogin({
        environmentId,
        input: { agentId, ...(loginId === undefined ? {} : { loginId }) },
      });
    },
    [environmentId, startLogin],
  );
}
