import type {
  ServerProvider,
  ServerProviderVersionAdvisory,
  ServerProviderCompatibilityAdvisory,
} from "@t3tools/contracts";

import type { BadgeTone } from "../ui/badge";

/**
 * Each server-reported provider status as a Badge tone. Centralized so the
 * default-driver card and per-instance cards share the same language.
 */
export const PROVIDER_STATUS_TONE = {
  checking: "neutral",
  disabled: "neutral",
  error: "danger",
  ready: "success",
  warning: "warning",
} as const satisfies Record<string, BadgeTone>;

export type ProviderStatusKey = keyof typeof PROVIDER_STATUS_TONE;

/**
 * Whether an agent's CLI is there: `checking` until its first check answers, whatever its snapshot
 * says (a Mate reports an enabled agent as not installed until then), then `installed` or
 * `missing`, and `unread` where that check broke off without an answer. The one answer for its
 * settings card, the model picker and Send.
 */
export type AgentInstall = "checking" | "installed" | "missing" | "unread";

export function agentInstall(provider: {
  readonly installed: boolean;
  readonly inventory?: "pending" | "unreachable";
}): AgentInstall {
  if (provider.inventory === "pending") return "checking";
  if (provider.installed) return "installed";
  return provider.inventory === "unreachable" ? "unread" : "missing";
}

const CHECKING = {
  status: "checking" as const,
  headline: "Checking",
  detail: "Finding out whether it is installed and signed in.",
};

/** Whether the Mate is installing another version of this agent now, or waits its turn to. */
export function agentUpdating(provider: {
  readonly updateState?: { readonly status: string } | undefined;
}): boolean {
  const update = provider.updateState?.status;
  return update === "queued" || update === "running";
}

/**
 * Derive the headline + detail copy shown under a provider's name in the
 * settings page. Prefers `provider.message` for server-supplied detail and
 * falls back to generic phrasing when the server has not yet reported any
 * state — which happens before the first probe or when an instance names a
 * driver this build does not ship.
 */
export function getProviderSummary(provider: ServerProvider | undefined) {
  if (!provider) return CHECKING;
  if (!provider.enabled) {
    return {
      status: "disabled" as const,
      headline: "Disabled",
      detail: provider.message ?? "This coding agent is installed but turned off.",
    };
  }
  const install = agentInstall(provider);
  if (install === "checking") return CHECKING;
  // What its old version could not do is what the update ends, so nobody is asked to upgrade it.
  if (agentUpdating(provider)) {
    return { status: "checking" as const, headline: "Updating", detail: null };
  }
  const { status } = provider;
  if (install === "unread") {
    return { status, headline: "Check failed", detail: provider.message ?? null };
  }
  if (install === "missing") {
    return {
      status,
      headline: "Not found",
      detail: provider.message ?? "CLI not detected on PATH.",
    };
  }
  if (provider.auth.status === "authenticated") {
    const authLabel = provider.auth.label ?? provider.auth.type;
    return {
      status,
      headline: authLabel ? `Signed in · ${authLabel}` : "Signed in",
      detail: provider.message ?? null,
    };
  }
  if (provider.auth.status === "unauthenticated") {
    return {
      status,
      headline: "Not signed in",
      detail: provider.message ?? null,
    };
  }
  if (provider.status === "warning") {
    return {
      status,
      headline: "Needs attention",
      detail: provider.message ?? "It is installed, but its check did not fully pass.",
    };
  }
  if (provider.status === "error") {
    return {
      status,
      headline: "Unavailable",
      detail: provider.message ?? "It failed the check made when it starts.",
    };
  }
  return {
    status,
    headline: "Available",
    detail: provider.message ?? "Installed and ready, but authentication could not be verified.",
  };
}

/**
 * Normalize a version string for display. Adds the `v` prefix when the
 * driver reported a bare version (e.g. `1.2.3`) so cards render
 * consistently regardless of driver.
 */
export function getProviderVersionLabel(version: string | null | undefined) {
  if (!version) return null;
  // Only bare semver-like versions get a `v` prefix. Other tags are shown as-is.
  return /^\d/.test(version) ? `v${version}` : version;
}

const COMPATIBILITY_TITLES = {
  graceful: "Limited support",
  unsupported: "Unsupported version",
  broken: "Known broken version",
} as const;

/** Compatibility guidance shares the version popover, with safe install actions. */
export function getProviderVersionAdvisoryPresentation(
  advisory: ServerProviderVersionAdvisory | undefined,
  compatibility?: ServerProviderCompatibilityAdvisory | undefined,
  showCompatibility = true,
): {
  readonly title: string;
  readonly detail: string;
  readonly updateCommand: string | null;
  readonly emphasis: "normal" | "strong";
  readonly targetVersion: string | null;
} | null {
  const latestIsIncompatible =
    compatibility?.latestVersionStatus === "broken" ||
    compatibility?.latestVersionStatus === "unsupported";
  if (
    showCompatibility &&
    compatibility &&
    (compatibility.status === "graceful" ||
      compatibility.status === "unsupported" ||
      compatibility.status === "broken")
  ) {
    const targetVersion = compatibility.recommendedVersion;
    const recommendation = getProviderVersionLabel(targetVersion) ?? compatibility.recommendedRange;
    return {
      title: COMPATIBILITY_TITLES[compatibility.status],
      detail:
        compatibility.message ??
        (recommendation ? `Use ${recommendation} for full support.` : "Update for full support."),
      updateCommand:
        targetVersion || latestIsIncompatible ? null : (advisory?.updateCommand ?? null),
      emphasis: compatibility.status === "graceful" ? "normal" : "strong",
      targetVersion,
    };
  }
  if (
    !advisory ||
    advisory.status === "current" ||
    advisory.status === "unknown" ||
    latestIsIncompatible
  ) {
    return null;
  }

  const label = "Update available";
  const version = advisory.latestVersion;
  const versionLabel = getProviderVersionLabel(version);

  return {
    title: label,
    detail:
      advisory.message ??
      (versionLabel
        ? `${label}: install ${versionLabel}.`
        : `${label}: install the latest version.`),
    updateCommand: advisory.updateCommand,
    emphasis: "normal" as const,
    targetVersion: null,
  };
}
