import { hqScopeKey, type HqCommitScope } from "@t3tools/shared/hqStream";
import type { AccountStore } from "../store.ts";

export const hqDeliveryKey = (orgId: string, scope: HqCommitScope): string =>
  JSON.stringify([
    orgId,
    hqScopeKey(scope.kind === "app-work" ? { kind: scope.kind, appId: scope.appId } : scope),
  ]);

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
      const applied = acceptance.committed.every(({ scope, cursor }) => {
        const held = state.hqDeliveries.get(hqDeliveryKey(orgId, scope))?.cursor;
        return held !== undefined && BigInt(held) >= BigInt(cursor);
      });
      if (applied) finish("applied");
    };
    const stopListening = store.subscribe(check);
    signal.addEventListener("abort", cancel, { once: true });
    stopClose = store.onClose(cancel);
    if (!finished) check();
  });
}
