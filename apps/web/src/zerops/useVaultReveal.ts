import type { VaultRevealed, VaultRevealTarget } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "./accountOperations";
import { useAccountDataOptional } from "./ZeropsAccountData";

/**
 * Shows a vault value to the person who asks, its receipt kept by `orgId`'s HQ. Every surface that
 * shows one uses it; `undefined` until the account and the project's organization are known.
 */
export function useVaultReveal(
  orgId: string | null,
): ((target: VaultRevealTarget) => Promise<VaultRevealed>) | undefined {
  const reveal = useAccountDataOptional()?.reveal?.reveal;
  const operations = useAccountOperationsOptional();
  return useMemo(() => {
    if (orgId === null || reveal === undefined || operations === null) return undefined;
    return (target) =>
      reveal(target, (receipt) =>
        operations.run(
          { kind: "record-reveal", orgId, reveal: receipt },
          { orgId, unobserved: HQ_UNFOLLOWED },
        ),
      );
  }, [operations, orgId, reveal]);
}
