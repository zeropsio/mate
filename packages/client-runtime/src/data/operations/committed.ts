/**
 * Whether the account holds the HQ deliveries a write's receipt names: read by projections and by
 * kinds' settlements alike, so it imports nothing that imports the kinds.
 *
 * @module data/operations/committed
 */
import { hqScopeKey, type HqCommitScope } from "@t3tools/shared/hqStream";
import type { OperationReceipt } from "../model.ts";
import type { ProjectionReads } from "../store.ts";

export type Committed = NonNullable<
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
