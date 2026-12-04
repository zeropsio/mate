import { ProviderDriverKind, ProviderInstanceId, type EnvironmentId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useCallback } from "react";

import { useKnownMate } from "~/zerops/useZeropsMates";

import { getDriverOption } from "./providerDriverMeta";

export type AgentSettingsTarget =
  | { readonly agents: "providers"; readonly instanceId?: ProviderInstanceId | undefined }
  | { readonly agents: "usage"; readonly instanceId?: never };

const isProviderInstanceId = Schema.is(ProviderInstanceId);

export function agentSettingsTarget(raw: Record<string, unknown>): AgentSettingsTarget | undefined {
  if (raw.agents === "usage") return { agents: "usage" };
  if (raw.agents !== "providers") return undefined;
  const instanceId = typeof raw.instanceId === "string" ? raw.instanceId.trim() : undefined;
  return isProviderInstanceId(instanceId)
    ? { agents: "providers", instanceId }
    : { agents: "providers" };
}

export function mateSettingsLocation(groupId: string, mate: string, target?: AgentSettingsTarget) {
  return {
    to: "/group/$groupId/flow",
    params: { groupId },
    search: { setup: "mates", mate, ...target },
  } as const;
}

export function environmentAgentSettingsLocation(
  environmentId: EnvironmentId,
  target: AgentSettingsTarget,
) {
  return {
    to: "/environments/$environmentId/agents",
    params: { environmentId },
    search: target,
  } as const;
}

export function agentSettingsInstanceLabel(instanceId: ProviderInstanceId | undefined) {
  if (instanceId === undefined) return undefined;
  return getDriverOption(ProviderDriverKind.make(instanceId))?.label ?? "Provider instance";
}

/** Chat and update notices both carry the environment that supplied their provider. */
export function useAgentSettingsLocation(environmentId: EnvironmentId | null) {
  const mate = useKnownMate(environmentId);
  const groupId = mate?.groupId;
  const projectId = mate?.projectId;
  return useCallback(
    (target: AgentSettingsTarget) => {
      if (groupId !== undefined && projectId !== undefined) {
        return mateSettingsLocation(groupId, projectId, target);
      }
      // Local servers and Mates outside an application still have their own provider settings.
      return environmentId === null
        ? null
        : environmentAgentSettingsLocation(environmentId, target);
    },
    [environmentId, groupId, projectId],
  );
}
