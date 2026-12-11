import { hasCompleteProviderWorkspaceSnapshot } from "@t3tools/client-runtime/providerSkills";
import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import { useEffect, useRef } from "react";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { workspaceSnapshotAsk } from "./workspaceSnapshotRefresh.logic";

/** Asks the Mate's server once per workspace for its commands and skills, as
 * `workspaceSnapshotAsk` decides. The answer arrives as the provider's own event; a scan that comes
 * back pending is completed by the server itself, on the agent's next change or a session in that
 * folder. */
export function useWorkspaceSnapshotRefresh({
  environmentId,
  gitCwd,
  menuOpen,
  selectedProviderEntry,
  selectedProviderStatus,
}: {
  environmentId: EnvironmentId;
  gitCwd: string | null;
  menuOpen: boolean;
  selectedProviderEntry: ProviderInstanceEntry | undefined;
  selectedProviderStatus: ServerProvider | null;
}): void {
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const askedKeysRef = useRef(new Set<string>());
  const instanceId = selectedProviderEntry?.instanceId;
  const snapshotComplete = hasCompleteProviderWorkspaceSnapshot(selectedProviderStatus, gitCwd);
  useEffect(() => {
    const ask = workspaceSnapshotAsk({ menuOpen, instanceId, cwd: gitCwd, snapshotComplete });
    if (ask === null) return;
    const key = `${environmentId}:${ask.instanceId}:${ask.cwd}`;
    if (askedKeysRef.current.has(key)) return;
    askedKeysRef.current.add(key);
    void refreshProviders({ environmentId, input: ask });
  }, [environmentId, gitCwd, instanceId, menuOpen, refreshProviders, snapshotComplete]);
}
