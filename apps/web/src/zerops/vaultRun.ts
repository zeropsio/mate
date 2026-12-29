/**
 * One account operation run to its end, said as a Vault write's outcome: what the Vault's own
 * presses await, and a press that must see its work end (a result row's Restart). A vault write
 * whose answer was lost is looked for in the vault before it is said not known.
 */
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { useMemo } from "react";

import {
  useAccountOperations,
  useAccountOperationsOptional,
  type AccountOperations,
} from "./accountOperations";
import { vaultOutcome } from "./useReleaseSheet";
import { useAccountDataOptional } from "./ZeropsAccountData";

type Outcome = NonNullable<ReturnType<typeof vaultOutcome>> & {
  /** HQ's restarts as the mark that their values are written found them. */
  readonly operation?: HqOperation | undefined;
};
type Intent = Parameters<AccountOperations["submit"]>[0] & { readonly orgId: string };

/** How many times the vault is read after a lost answer, and the wait between two reads. */
const LOOK_MS = 5_000;
const LOOKS = 6;

/**
 * A write whose answer was lost, read off the vault itself: read again (`lookAgain`, resolved once
 * that read ended) and the write asked about by what it shows, never sent again, until the vault
 * shows it or `LOOKS` reads did not; then it is still not known.
 */
export async function readWhetherItStands(
  operations: Pick<AccountOperations, "askAgain" | "readProgress">,
  requestId: string,
  lost: Outcome,
  lookAgain: () => Promise<unknown>,
  wait: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, LOOK_MS)),
): Promise<Outcome> {
  let outcome = lost;
  for (let look = 0; look < LOOKS && !outcome.ok && outcome.unsure === true; look++) {
    if (look > 0) await wait();
    await lookAgain();
    await operations.askAgain(requestId);
    outcome = vaultOutcome(operations.readProgress(requestId)) ?? outcome;
  }
  return outcome;
}

function useRunOn<Held extends AccountOperations | null>(operations: Held) {
  const account = useAccountDataOptional();
  const revalidate = account?.revalidate;
  const readDetail = account?.readDetail;
  return useMemo(() => {
    const run =
      (held: AccountOperations) =>
      async (intent: Intent): Promise<Outcome> => {
        const { requestId, progress } = await held.submit(intent);
        const outcome = vaultOutcome(progress) ??
          vaultOutcome(await held.untilEnd(requestId, intent.orgId)) ?? { ok: true };
        if (intent.kind === "mark-restarts-written")
          return { ...outcome, operation: held.restartsMarked(requestId) };
        if (intent.kind !== "vault-write") return outcome;
        const { projectId, scope } = intent;
        const vault = {
          family: scope.kind === "shared" ? "projectVariables" : "serviceVariable",
          ownerId: projectId,
        } as const;
        // Zerops may push the change minutes late: the vault is read, not waited for.
        return readWhetherItStands(held, requestId, outcome, async () => {
          revalidate?.(vault);
          await readDetail?.(vault);
        });
      };
    return (operations === null ? null : run(operations)) as Held extends null
      ? null
      : ReturnType<typeof run>;
  }, [operations, revalidate, readDetail]);
}

/** Runs an operation to its end; `null` where no account is signed in. */
export const useVaultRun = () => useRunOn(useAccountOperationsOptional());

/** `useVaultRun` under a signed-in account. */
export const useSignedInVaultRun = () => useRunOn(useAccountOperations());
