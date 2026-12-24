import {
  rollbackPlan,
  type RollbackPlanKey,
  type RollbackPlanRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect } from "react";

import { useProjection } from "./accountData";
import { useSettingsReadHost } from "./accountSettingsReads";

const NOT_ASKED = Atom.make<RollbackPlanRead>({ state: "reading" });

/** What a rollback does to production, read while `key` names it (`rollbackPlanAsked`). */
export function useRollbackPlan(key: RollbackPlanKey | null): RollbackPlanRead {
  const host = useSettingsReadHost("rollbackPlan");
  useEffect(() => (host === null || key === null ? undefined : host.demand(key)), [host, key]);
  return useProjection(rollbackPlan, key, NOT_ASKED);
}
