/** A rollback's plan, read while its sheet offers it, under the common retry and refusal policy. */
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  rollbackPlanId,
  rollbackPlanLink,
  rollbackPlanScope,
  type RollbackPlanKey,
} from "../families/hqRollbackPlan.ts";
import type { AccountStore } from "../store.ts";
import { makeSettingsReads } from "./hqSettingsReads.ts";

export function makeRollbackPlans(options: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "rollbackPlan">;
}) {
  const reads = makeSettingsReads(options.store);
  return {
    /** Reads the plan while demanded; the returned call releases it. */
    demand: (key: RollbackPlanKey): (() => void) =>
      reads.demand({
        family: "hqRollbackPlan",
        id: rollbackPlanId(key),
        scope: rollbackPlanScope(key),
        link: rollbackPlanLink(key),
        read: (signal) => options.api.rollbackPlan(key.appId, key.tag, signal),
      }),
    close: reads.close,
  };
}
