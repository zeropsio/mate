/**
 * One account operation run to its end, said as a Vault write's outcome: what a press that must
 * see its work end (a result row's Restart) awaits, `null` where no account is signed in.
 */
import { useMemo } from "react";

import { useAccountOperationsOptional, type AccountOperations } from "./accountOperations";
import { vaultOutcome } from "./useReleaseSheet";

type Outcome = NonNullable<ReturnType<typeof vaultOutcome>>;

export function useVaultRun() {
  const operations = useAccountOperationsOptional();
  return useMemo(
    () =>
      operations === null
        ? null
        : async (
            intent: Parameters<AccountOperations["submit"]>[0] & { readonly orgId: string },
          ): Promise<Outcome> => {
            const { requestId, progress } = await operations.submit(intent);
            return (
              vaultOutcome(progress) ??
              vaultOutcome(await operations.untilEnd(requestId, intent.orgId)) ?? { ok: true }
            );
          },
    [operations],
  );
}
