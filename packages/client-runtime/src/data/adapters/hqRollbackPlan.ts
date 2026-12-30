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
  const target = (key: RollbackPlanKey) => ({
    family: "hqRollbackPlan" as const,
    id: rollbackPlanId(key),
    scope: rollbackPlanScope(key),
    link: rollbackPlanLink(key),
    read: (signal: AbortSignal) => options.api.rollbackPlan(key.appId, key.tag, signal),
  });
  return {
    demand: (key: RollbackPlanKey) => {
      const spec = target(key);
      const release = reads.demand(spec);
      reads.opened(spec);
      return release;
    },
    again: (key: RollbackPlanKey) => reads.again(target(key)),
    close: reads.close,
  };
}
