import { hasCompleteProviderWorkspaceSnapshot } from "@t3tools/client-runtime/providerSkills";
import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import { useEffect, useRef, useState } from "react";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { workspaceSnapshotAsk } from "./workspaceSnapshotRefresh.logic";

/** Asks the Mate's server once per workspace for its commands and skills, as
 * `workspaceSnapshotAsk` decides: once the conversation is in, or when the menu opens first. The
 * answer arrives as the provider's own event; a scan that comes back pending is completed by the
 * server itself, on the agent's next change or a session in that folder. Returns whether the
 * workspace's snapshot is complete and whether its scan is out. */
export function useWorkspaceSnapshotRefresh({
  environmentId,
  gitCwd,
  menuOpen,
  conversationIn,
  selectedProviderEntry,
  selectedProviderStatus,
}: {
  environmentId: EnvironmentId;
  gitCwd: string | null;
  menuOpen: boolean;
  /** The conversation's thread is live (or there is none to wait for, as in a draft). */
  conversationIn: boolean;
  selectedProviderEntry: ProviderInstanceEntry | undefined;
  selectedProviderStatus: ServerProvider | null;
}): { readonly snapshotComplete: boolean; readonly scanOut: boolean } {
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const askedKeysRef = useRef(new Set<string>());
  const [scansOut, setScansOut] = useState<ReadonlySet<string>>(() => new Set());
  const instanceId = selectedProviderEntry?.instanceId;
  const snapshotComplete = hasCompleteProviderWorkspaceSnapshot(selectedProviderStatus, gitCwd);
  useEffect(() => {
    const ask = workspaceSnapshotAsk({
      menuOpen,
      conversationIn,
      instanceId,
      cwd: gitCwd,
      snapshotComplete,
    });
    if (ask === null) return;
    const key = `${environmentId}:${ask.instanceId}:${ask.cwd}`;
    if (askedKeysRef.current.has(key)) return;
    askedKeysRef.current.add(key);
    setScansOut((out) => new Set(out).add(key));
    void refreshProviders({ environmentId, input: ask }).finally(() =>
      setScansOut((out) => {
        const next = new Set(out);
        next.delete(key);
        return next;
      }),
    );
  }, [
    conversationIn,
    environmentId,
    gitCwd,
    instanceId,
    menuOpen,
    refreshProviders,
    snapshotComplete,
  ]);
  const scanOut =
    instanceId !== undefined &&
    gitCwd !== null &&
    scansOut.has(`${environmentId}:${instanceId}:${gitCwd}`);
  return { snapshotComplete, scanOut };
}
