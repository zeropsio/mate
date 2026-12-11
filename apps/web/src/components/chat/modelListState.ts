/**
 * Whether an agent's models can be shown, and the press that has the Mate read them again: one
 * answer for the model picker, the composer's availability note and the agent's settings row.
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
