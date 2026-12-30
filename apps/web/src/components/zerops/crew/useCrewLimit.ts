/**
 * A crewmate held by its plan's usage limit, for this reader on this Mate: the logins its work can
 * go on with now (`crewOpenLogins`), and the press that continues it on one (`continueOn`), which
 * the crew card, the app bar and the crewmate's own conversation share.
 */
import {
  isZeropsInstanceRunnable,
  resolveZeropsProviderAvailability,
} from "@t3tools/client-runtime/data";
import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useCallback, useMemo } from "react";

import { noticeDoor } from "~/lib/notices";
import { useServerConfigs } from "~/state/entities";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { crewCommands } from "~/zerops/crew/crewCommands";
import { crewFailureSentence } from "~/zerops/crew/useCrewCommand";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useAgentLimitClock } from "../../chat/agentUsageLimit";
import { crewOpenLogins, type CrewOpenLogin } from "./crewLimit.logic";

const NO_PROVIDERS: ReadonlyArray<ServerProvider> = [];

export function useCrewOpenLogins(
  environmentId: EnvironmentId | null,
): ReadonlyArray<CrewOpenLogin> {
  const configs = useServerConfigs();
  const providers =
    (environmentId === null ? undefined : configs.get(environmentId)?.providers) ?? NO_PROVIDERS;
  const agentAuth = useZeropsAgentAuth(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const clock = useAgentLimitClock();
  return useMemo(() => {
    const availability = resolveZeropsProviderAvailability({
      entries: providers.map((provider) => ({
        instanceId: provider.instanceId,
        driverKind: provider.driver,
      })),
      agentAuth,
      viewerSubject,
    });
    return crewOpenLogins(
      providers,
      (instanceId) => isZeropsInstanceRunnable(availability, instanceId),
      clock.now,
    );
  }, [agentAuth, clock.now, providers, viewerSubject]);
}

/**
 * *Continue on* a login, for a crewmate of `crewId` its usage limit holds (`continueOn`): a
 * refusal says itself in a notice.
 */
export function useCrewContinueOn(
  environmentId: EnvironmentId | null,
): (crewId: string, handle: string, login: string) => void {
  const run = useMateCommand(crewCommands.command, { reportFailure: false });
  return useCallback(
    (crewId, handle, login) => {
      if (environmentId === null) return;
      void run({ environmentId, input: { _tag: "continueOn", crewId, handle, login } }).then(
        (result) => {
          if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
          noticeDoor.add(
            noticeDoor.stacked({
              type: "error",
              title: "Couldn't continue on the other login",
              description: crewFailureSentence(squashAtomCommandFailure(result)),
            }),
          );
        },
      );
    },
    [environmentId, run],
  );
}
