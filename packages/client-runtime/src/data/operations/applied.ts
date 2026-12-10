import { hqScopeKey, type HqCommitScope } from "@t3tools/shared/hqStream";
import type { OperationReceipt } from "../model.ts";
import { readsOfState, type AccountStore, type ProjectionReads } from "../store.ts";

type Committed = NonNullable<
  Extract<OperationReceipt["acceptance"], { readonly kind: "accepted" }>["committed"]
>;

export const hqDeliveryKey = (orgId: string, scope: HqCommitScope): string =>
  JSON.stringify([
    orgId,
    hqScopeKey(scope.kind === "app-work" ? { kind: scope.kind, appId: scope.appId } : scope),
  ]);

/** Whether the account holds every HQ delivery an accepted receipt names. */
export const committedReached = (
  read: ProjectionReads,
  orgId: string,
  committed: Committed,
): boolean =>
  committed.every(({ scope, cursor }) => {
    const held = read.delivery(hqDeliveryKey(orgId, scope));
    return held !== undefined && BigInt(held) >= BigInt(cursor);
  });

/**
 * Follows an accepted receipt on the account store's publications. The caller supplies its
 * deadline and cancellation. An answer without cursors, or a wait that ends before every
 * cursor is reached, leaves the write accepted with its reflection unconfirmed.
 */
export function waitForOperationApplied(
  store: AccountStore,
  requestId: string,
  signal: AbortSignal,
): Promise<"applied" | "unconfirmed"> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve("unconfirmed");
      return;
    }

    let finished = false;
    let stopClose: (() => void) | undefined;
    const finish = (answer: "applied" | "unconfirmed") => {
      if (finished) return;
      finished = true;
      stopListening();
      stopClose?.();
      signal.removeEventListener("abort", cancel);
      resolve(answer);
    };
    const cancel = () => finish("unconfirmed");
    const check = () => {
      const state = store.state();
      const operation = state.operations.get(requestId);
      const acceptance = operation?.receipt?.acceptance;
      if (acceptance === undefined) return;
      if (
        acceptance.kind !== "accepted" ||
        acceptance.committed === undefined ||
        operation === undefined ||
        !("orgId" in operation.intent)
      ) {
        finish("unconfirmed");
        return;
      }

      const { orgId } = operation.intent;
      if (committedReached(readsOfState(state), orgId, acceptance.committed)) finish("applied");
    };
    const stopListening = store.subscribe(check);
    signal.addEventListener("abort", cancel, { once: true });
    stopClose = store.onClose(cancel);
    if (!finished) check();
  });
}
