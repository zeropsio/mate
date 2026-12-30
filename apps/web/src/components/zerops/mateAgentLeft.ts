import { useAtomValue } from "@effect/atom-react";
import { hqMateOverviewAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";

import { agentPlanLeft, useAgentLimitClock } from "~/components/chat/agentUsageLimit";
import { useThreadShell } from "~/state/entities";
import { useEnvironment } from "~/state/environments";

/**
 * What is left of the account the Mate's own conversation runs on ("38% left this week"): its
 * Agents door says it. None while its conversation, its agent or its quota is not read.
 */
export function useMateAgentLeft(
  environmentId: EnvironmentId | null,
  projectId: string,
): string | undefined {
  const environment = useEnvironment(environmentId);
  const mainId = useAtomValue(hqMateOverviewAtom(projectId), (answer) => answer?.main?.id);
  const main = useThreadShell(
    environmentId === null || mainId === undefined ? null : { environmentId, threadId: mainId },
  );
  const clock = useAgentLimitClock();
  const instance = main?.modelSelection.instanceId;
  const provider = environment?.serverConfig?.providers.find(
    ({ instanceId }) => instanceId === instance,
  );
  return provider === undefined ? undefined : agentPlanLeft(provider, clock)?.words;
}
