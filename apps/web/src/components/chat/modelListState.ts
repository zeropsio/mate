/**
 * Whether an agent's models can be used or shown, what its place in a model picker shows instead,
 * and the press that has the Mate read them again: one answer for the composer's and a crewmate's
 * model pickers, the composer's availability note and the agent's settings row.
 */
import type { ZeropsAgentAvailability } from "@t3tools/client-runtime/zerops/agentAvailability";
import {
  agentIdForDriverKind,
  type EnvironmentId,
  type ProviderInstanceId,
  type ServerProvider,
  type ZeropsAgentId,
} from "@t3tools/contracts";
import { useCallback } from "react";

import { serverEnvironment } from "../../state/server";
import { agentInstall } from "../settings/providerStatus";
import { useAtomCommand } from "../../state/use-atom-command";

/**
 * What the model picker shows in place of an agent's models, and its settings row says, so an
 * agent that cannot be used says why: `updating` while the Mate updates it; `unreachable` when the
 * Mate could not read its model list, or its first check broke off (it reads it again on its own; Try again asks now); `loading`
 * while its first read has not answered and there are no models to show yet; `none` when it is
 * signed in and its list answered empty (Check again asks now). `null` when its models are what
 * there is to show, or it is not signed in, which its own panel says.
 */
export type ModelListState = "updating" | "unreachable" | "loading" | "none";

/**
 * How long a first read of an agent's models may take, from when the Mate began it (its
 * snapshot's `checkedAt`), before the picker stops saying it loads and offers Try again.
 */
const MODEL_LIST_WAIT_MS = 30_000;

/**
 * `nowMs`: the reader's clock, where the surface follows one; a first read still unanswered
 * {@link MODEL_LIST_WAIT_MS} after it began reads as `unreachable` then, so loading has a bound.
 */
export function modelListState(status: ServerProvider, nowMs?: number): ModelListState | null {
  if (!status.enabled || agentInstall(status) === "missing") return null;
  const update = status.updateState?.status;
  if (update === "queued" || update === "running") return "updating";
  if (status.inventory === "unreachable") return "unreachable";
  if (status.models.length > 0) return null;
  if (status.inventory === "pending")
    return nowMs !== undefined && nowMs - Date.parse(status.checkedAt) > MODEL_LIST_WAIT_MS
      ? "unreachable"
      : "loading";
  return status.status === "ready" ? "none" : null;
}

/**
 * What an agent's place in a model picker shows in place of its models, the composer's and a
 * crewmate's alike: its sign-in while the Mate's sign-in facts say it cannot run (`availability`,
 * `resolveZeropsProviderAvailability`), whatever its model list says; the models at hand while those
 * facts are still read; else its model list's state
 * (`modelListState`); `null` where its models are what there is to show.
 */
export type AgentPanel =
  | {
      readonly kind: "sign-in";
      readonly agentId: ZeropsAgentId;
      readonly availability: Exclude<ZeropsAgentAvailability, { readonly kind: "ready" }>;
    }
  | { readonly kind: "models" }
  | null;

export function agentPanel(
  entry: { readonly driverKind: string; readonly snapshot: ServerProvider },
  availability: ZeropsAgentAvailability | undefined,
): AgentPanel {
  const agentId = agentIdForDriverKind(entry.driverKind);
  // A sign-in still being read takes no list away: Send waits for it.
  const reading = availability?.kind === "unknown" && availability.read.state !== "failed";
  if (reading && entry.snapshot.models.length > 0) return null;
  if (availability !== undefined && availability.kind !== "ready" && agentId !== undefined)
    return { kind: "sign-in", agentId, availability };
  return modelListState(entry.snapshot) === null ? null : { kind: "models" };
}

/**
 * Whether an agent's models can be used: `usable` when the picker lists them to pick, `loading` and
 * `unreachable` as {@link modelListState} says, `unusable` when the agent cannot run (signed out,
 * failing, no model provider): the picker lists it standing off with its Mate's reason, and its
 * settings row says so. `null` for an agent that is disabled or checked as not installed, which no
 * picker offers.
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
