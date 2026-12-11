import {
  providerWorkspaceSnapshotState,
  type ProviderWorkspaceSnapshotState,
} from "@t3tools/client-runtime/providerSkills";
import type { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useEffect, useRef } from "react";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { workspaceSnapshotAsk } from "./workspaceSnapshotRefresh.logic";

/** Asks the Mate's server once per workspace for its commands and skills, as
 * `workspaceSnapshotAsk` decides: once the conversation is in, or when the menu opens first. The
 * answer arrives as the provider's own event; a scan that comes back pending is completed by the
 * server itself, on the agent's next change or a session in that folder. An ask that fails (no
 * socket, a refused session) is asked again when the menu next opens or the conversation is in
 * again. Returns the folder's snapshot as the Mate states it. */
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
}): { readonly snapshot: ProviderWorkspaceSnapshotState } {
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const askedKeysRef = useRef(new Set<string>());
  const instanceId = selectedProviderEntry?.instanceId;
  const snapshot = providerWorkspaceSnapshotState(selectedProviderStatus, gitCwd);
  const ask = workspaceSnapshotAsk({
    menuOpen,
    conversationIn,
    instanceId,
    cwd: gitCwd,
    snapshotComplete: snapshot === "complete",
  });
  const askKey = ask === null ? null : `${environmentId}:${ask.instanceId}:${ask.cwd}`;
  useEffect(() => {
    // Each opening of the menu and each coming in of the conversation runs this again, so an ask
    // that failed and was forgotten is asked again then.
    if (!menuOpen && !conversationIn) return;
    if (askKey === null || instanceId === undefined || gitCwd === null) return;
    if (askedKeysRef.current.has(askKey)) return;
    askedKeysRef.current.add(askKey);
    const forget = () => askedKeysRef.current.delete(askKey);
    void refreshProviders({
      environmentId,
      input: { instanceId, cwd: gitCwd, providersOnFeed: true },
    }).then((result) => {
      if (!AsyncResult.isSuccess(result)) forget();
    }, forget);
  }, [askKey, conversationIn, environmentId, gitCwd, instanceId, menuOpen, refreshProviders]);
  return { snapshot };
}
