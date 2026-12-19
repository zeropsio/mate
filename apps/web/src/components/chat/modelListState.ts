/**
 * Whether an agent's models can be used or shown, and the press that has the Mate read them again:
 * one answer for the composer's and a crewmate's model pickers, the composer's availability note
 * and the agent's settings row.
 */
import type { EnvironmentId, ProviderInstanceId, ServerProvider } from "@t3tools/contracts";
import { useCallback } from "react";

import { serverEnvironment } from "../../state/server";
import { agentInstall } from "../settings/providerStatus";
import { useAtomCommand } from "../../state/use-atom-command";

/**
 * What the model picker shows in place of an agent's models, and its settings row says, so an
 * agent that cannot be used says why: `updating` while the Mate updates it; `unreachable` when the
 * Mate could not read its model list (it reads it again on its own; Try again asks now); `loading`
 * while its first read has not answered and there are no models to show yet; `none` when it is
 * signed in and its list answered empty (Check again asks now). `null` when its models are what
 * there is to show, or it is not signed in, which its own panel says.
 */
export type ModelListState = "updating" | "unreachable" | "loading" | "none";

export function modelListState(status: ServerProvider): ModelListState | null {
  if (!status.enabled || agentInstall(status) === "missing") return null;
  const update = status.updateState?.status;
  if (update === "queued" || update === "running") return "updating";
  if (status.inventory === "unreachable") return "unreachable";
  if (status.models.length > 0) return null;
  if (status.inventory === "pending") return "loading";
  return status.status === "ready" ? "none" : null;
}

/**
 * Whether an agent's models can be used: `usable` when the picker lists them to pick, `loading` and
 * `unreachable` as {@link modelListState} says, `unusable` when the agent cannot run (signed out,
 * failing, no model provider): the picker marks it and its settings row says so. `null` for an agent
 * that is disabled or checked as not installed, which no picker offers.
 */
export type AgentModels = ModelListState | "usable" | "unusable";

export function agentModels(status: ServerProvider): AgentModels | null {
  if (agentInstall(status) === "missing" || !status.enabled) return null;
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
