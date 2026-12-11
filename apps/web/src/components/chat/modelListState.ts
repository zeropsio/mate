/**
 * Whether an agent's models can be used or shown, and the press that has the Mate read them again:
 * one answer for the composer's and a crewmate's model pickers, the composer's availability note
 * and the agent's settings row.
 */
import type { EnvironmentId, ProviderInstanceId, ServerProvider } from "@t3tools/contracts";
import { useCallback } from "react";

import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

/**
 * What the model picker shows in place of an agent's models, and its settings row says:
 * `unreachable` when the Mate could not read its model list (it reads it again on its own; Try
 * again asks now), `loading` while its first read has not answered and there are no models to show
 * yet. `null` when its models are what there is to show.
 */
export type ModelListState = "unreachable" | "loading";

export function modelListState(status: ServerProvider): ModelListState | null {
  if (!status.enabled || !status.installed) return null;
  if (status.inventory === "unreachable") return "unreachable";
  return status.inventory === "pending" && status.models.length === 0 ? "loading" : null;
}

/**
 * Whether an agent's models can be used: `usable` when the picker lists them to pick, `loading` and
 * `unreachable` as {@link modelListState} says, `unusable` when the agent cannot run (signed out,
 * failing, no model provider): the picker marks it and its settings row says so. `null` for an agent
 * that is disabled or not installed, which no picker offers.
 */
export type AgentModels = ModelListState | "usable" | "unusable";

export function agentModels(status: ServerProvider): AgentModels | null {
  if (!status.enabled || !status.installed) return null;
  const listed = modelListState(status);
  if (listed !== null) return listed;
  return status.status === "ready" && status.availability !== "unavailable" ? "usable" : "unusable";
}

/** Try again: has the Mate probe the agent now, its model list included. */
export function useRetryModelList(
  environmentId: EnvironmentId,
): (instanceId: ProviderInstanceId) => Promise<unknown> {
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders);
  return useCallback(
    (instanceId) => refreshProviders({ environmentId, input: { instanceId } }),
    [environmentId, refreshProviders],
  );
}
