import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { type EnvironmentId, type ZeropsAgentId, ZeropsAgentLoginError } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useCallback } from "react";

import { useMateCommand } from "~/zerops/accountEnvironments";
import { zeropsCommands } from "../state/zeropsCommands";

const isLoginRefusal = Schema.is(ZeropsAgentLoginError);

/**
 * Start on the Mate; its live attempt carries the terminal address and sign-in steps. Resolves
 * `null` once it started, else that it did not, with the Mate's own reason where it gave one: no
 * attempt will come to say so.
 */
export function useAgentLogin(
  environmentId: EnvironmentId | null,
): (
  agentId: ZeropsAgentId,
  loginId?: string,
) => Promise<{ readonly why: string | undefined } | null> {
  const startLogin = useMateCommand(zeropsCommands.agentLoginStart, "zerops agent login start");
  return useCallback(
    async (agentId: ZeropsAgentId, loginId?: string) => {
      if (environmentId === null) return { why: undefined };
      const result = await startLogin({
        environmentId,
        input: { agentId, ...(loginId === undefined ? {} : { loginId }) },
      });
      if (result._tag === "Success") return null;
      const failure = squashAtomCommandFailure(result);
      return { why: isLoginRefusal(failure) ? failure.detail : undefined };
    },
    [environmentId, startLogin],
  );
}
