import { useAtomValue } from "@effect/atom-react";
import {
  hqMateOverviewAtom,
  resolveZeropsProviderAvailability,
} from "@t3tools/client-runtime/data";
import { SIGN_IN_WORDS } from "@t3tools/client-runtime/zerops/signInWords";
import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import { mainThreadOf } from "@t3tools/shared/hqMates";
import { accountLimits } from "@t3tools/shared/usageLimits";
import { useCallback } from "react";

import { agentPlanLeft, useAgentLimitClock } from "~/components/chat/agentUsageLimit";
import { useThreadShell } from "~/state/entities";
import { useEnvironment } from "~/state/environments";
import { environmentPresentations } from "~/state/presentation";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";

/**
 * An account's limits wherever a Mate's page says them: the newest readable read of the same
 * account on any of the reader's connected Mates (`accountLimits`), as Usage and the model selector
 * read it, so a Mate whose own read is not in yet still says what is left.
 */
export function useAccountLimits(): (provider: ServerProvider) => ReturnType<typeof accountLimits> {
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  return useCallback(
    (provider: ServerProvider) => accountLimits(presentations, provider),
    [presentations],
  );
}

/**
 * What is left of the account the Mate's own conversation runs on ("38% left this week"): its
 * Agents door says it. Until its conversation is read, the account it is signed in to; none while
 * no account's quota is read. An account whose sign-in ended has nothing to run on, whatever it had
 * left: it says it needs one.
 */
export function useMateAgentLeft(
  environmentId: EnvironmentId | null,
  projectId: string,
): string | undefined {
  const environment = useEnvironment(environmentId);
  const mainId = useAtomValue(hqMateOverviewAtom(projectId), mainThreadOf);
  const main = useThreadShell(
    environmentId === null || mainId === undefined ? null : { environmentId, threadId: mainId },
  );
  const clock = useAgentLimitClock();
  const limitsOf = useAccountLimits();
  const agentAuth = useZeropsAgentAuth(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const providers = environment?.serverConfig?.providers ?? [];
  const instance = main?.modelSelection.instanceId;
  const provider =
    providers.find(({ instanceId }) => instanceId === instance) ??
    providers.find(({ auth }) => auth.status === "authenticated" && auth.email !== undefined);
  if (provider === undefined) return undefined;
  const entry = { instanceId: provider.instanceId, driverKind: provider.driver };
  const signIn = resolveZeropsProviderAvailability({
    entries: [entry],
    agentAuth,
    viewerSubject,
  });
  if (signIn?.get(provider.instanceId)?.kind === "needs-sign-in") return SIGN_IN_WORDS.needs;
  const limits = limitsOf(provider);
  return limits === undefined || limits === "unreadable"
    ? undefined
    : agentPlanLeft({ usageLimits: limits }, clock)?.words;
}
