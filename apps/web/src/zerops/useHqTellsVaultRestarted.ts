/**
 * Whether a Mate answers its ask for a value from HQ's `vault-restarted` delivery
 * (`capabilities.vaultRestartedTold`).
 *
 * The card then starts the restarts of the value's readers as HQ's operation, which tells the Mate
 * how they ended, so the ask's answer waits on no tab. An older Mate leaves that delivery unread,
 * and the card restarts the readers and tells it itself.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "~/state/environments";

export function useHqTellsVaultRestarted(environmentId: EnvironmentId): boolean {
  return (
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.vaultRestartedTold ===
    true
  );
}
