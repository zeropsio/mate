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
 * `unreachable` when the Mate could not read its model list. The Mate reads it again on its own;
 * Try again asks now. `null` when its models are what there is to show.
 */
export type ModelListState = "unreachable";

export function modelListState(status: ServerProvider): ModelListState | null {
  if (!status.enabled || !status.installed) return null;
  return status.inventory === "unreachable" ? "unreachable" : null;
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
