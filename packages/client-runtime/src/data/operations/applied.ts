import { outOfSight } from "../projections/operationEnd.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { committedReached } from "./committed.ts";

export { committedReached, hqDeliveryKey } from "./committed.ts";

/**
 * Follows an accepted receipt on the account store's publications until the account holds every
 * HQ delivery it names. The owner's bound ends it, never a clock: a receipt without cursors, an
 * accepted write whose HQ link or detail stops observing (`outOfSight`), or the account's close
 * leaves the write accepted with its reflection unconfirmed.
 */
export function waitForOperationApplied(
  store: AccountStore,
  requestId: string,
): Promise<"applied" | "unconfirmed"> {
  return new Promise((resolve) => {
    let finished = false;
    let stopClose: (() => void) | undefined;
    const finish = (answer: "applied" | "unconfirmed") => {
      if (finished) return;
      finished = true;
      stopListening();
      stopClose?.();
      resolve(answer);
    };
    const check = () => {
      const state = store.state();
      const operation = state.operations.get(requestId);
      const receipt = operation?.receipt;
      if (operation === undefined || receipt == null) return;
      const { acceptance } = receipt;
      if (
        acceptance.kind !== "accepted" ||
        acceptance.committed === undefined ||
        !("orgId" in operation.intent)
      ) {
        finish("unconfirmed");
        return;
      }
      const { orgId } = operation.intent;
      const read = readsOfState(state);
      if (committedReached(read, orgId, acceptance.committed)) finish("applied");
      else if (outOfSight(read, operation, receipt, orgId)) finish("unconfirmed");
    };
    const stopListening = store.subscribe(check);
    stopClose = store.onClose(() => finish("unconfirmed"));
    if (!finished) check();
  });
}
