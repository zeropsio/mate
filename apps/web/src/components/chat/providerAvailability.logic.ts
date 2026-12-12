import type { ProviderInstanceId, ServerProvider } from "@t3tools/contracts";
import { agentLimitTitle, type AgentLimitClock } from "./agentUsageLimit";
import { formatProviderDriverKindLabel } from "../../providerModels";
import { modelListState } from "./modelListState";

/**
 * Why the conversation's agent may not answer as it should: the dot on the composer's model
 * control, and what its menu says. It stands while the status does; there is nothing to dismiss.
 */
export interface ProviderAvailability {
  readonly instanceId: ProviderInstanceId;
  readonly tone: "warning" | "error";
  /** What the dot is named and the menu's note heads with. */
  readonly title: string;
  /** Why, when it says more than the title; null when the title is all there is. */
  readonly message: string | null;
}

/** Unsupported and broken versions fail mid-turn, so they warn even when ready. */
function getIncompatibleVersion(status: ServerProvider) {
  const compatibility = status.compatibilityAdvisory;
  return compatibility?.status === "broken" ||
    (status.status === "ready" && compatibility?.status === "unsupported")
    ? compatibility
    : null;
}

/** The agent's name as people see it: its display name, else its driver's. */
export function providerNameOf(status: ServerProvider): string {
  return status.displayName?.trim() || formatProviderDriverKindLabel(status.driver);
}

/** Broken-version guidance takes precedence over startup failures it can cause. */
export function getProviderStatusMessage(status: ServerProvider): string {
  if (status.compatibilityAdvisory?.status === "broken" && status.compatibilityAdvisory.message) {
    return status.compatibilityAdvisory.message;
  }
  if (status.message) return status.message;
  const providerName = providerNameOf(status);
  return status.status === "ready"
    ? "No models are available for this coding agent."
    : status.status === "error"
      ? `${providerName} is unavailable.`
      : `${providerName} has limited availability.`;
}

/**
 * What the agent's status says of its availability, or null when it says nothing is wrong. An
 * agent whose account its provider reports used up (`agentLimitTitle`) says so, with its reset,
 * wherever it is offered, whichever conversation it was last offered in.
 */
export function providerAvailability(
  status: ServerProvider | null,
  clock?: AgentLimitClock,
): ProviderAvailability | null {
  if (!status || status.status === "disabled") return null;
  // Its own words, as the picker says them: what went wrong is the Mate's to retry, not the person's.
  if (modelListState(status) === "unreachable") {
    return {
      instanceId: status.instanceId,
      tone: status.status === "error" ? "error" : "warning",
      title: `Couldn't reach ${providerNameOf(status)}`,
      message: null,
    };
  }
  const incompatible = getIncompatibleVersion(status);
  if (incompatible === null && status.status === "ready") {
    const limited =
      clock === undefined
        ? null
        : agentLimitTitle({ name: providerNameOf(status), usageLimits: status.usageLimits }, clock);
    return limited === null
      ? null
      : { instanceId: status.instanceId, tone: "warning", title: limited, message: null };
  }
  const providerName = providerNameOf(status);
  const tone =
    incompatible?.status === "broken" || (incompatible === null && status.status === "error")
      ? "error"
      : "warning";
  const title = incompatible
    ? `${providerName}${status.version ? ` ${status.version}` : ""} is ${incompatible.status === "broken" ? "known to be broken" : "unsupported"}`
    : tone === "error"
      ? `${providerName} is unavailable`
      : `${providerName} has limited availability`;
  const message = incompatible?.message ?? getProviderStatusMessage(status);
  return {
    instanceId: status.instanceId,
    tone,
    title,
    message: message.trim() === `${title}.` ? null : message,
  };
}
