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
  // Folders whose ask went out and has not been answered, and those answered: an ask decided on
  // but not yet sent (the frame before its effect runs) counts as out.
  const [scans, setScans] = useState<ReadonlyMap<string, "out" | "answered">>(() => new Map());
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
    setScans((current) => new Map(current).set(key, "out"));
    void refreshProviders({ environmentId, input: ask }).finally(() =>
      setScans((current) => new Map(current).set(key, "answered")),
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
  const scan =
    instanceId !== undefined && gitCwd !== null
      ? scans.get(`${environmentId}:${instanceId}:${gitCwd}`)
      : undefined;
  const askDue =
    workspaceSnapshotAsk({
      menuOpen,
      conversationIn,
      instanceId,
      cwd: gitCwd,
      snapshotComplete,
    }) !== null;
  const scanOut = scan === "out" || (scan === undefined && askDue);
  return { snapshotComplete, scanOut };
}
