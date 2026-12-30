import {
  rollbackPlan,
  type RollbackPlanKey,
  type RollbackPlanRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useState } from "react";

import { useProjection } from "./accountData";
import { useSettingsReadHost } from "./accountSettingsReads";

const NOT_ASKED = Atom.make<RollbackPlanRead>({ state: "reading" });

/** What a rollback does to production, read while `key` names it (`rollbackPlanAsked`). */
export function useRollbackPlan(key: RollbackPlanKey | null) {
  const host = useSettingsReadHost("rollbackPlan");
  const [active, setActive] = useState<RollbackPlanKey | null>(null);
  useEffect(() => {
    setActive(key);
    if (host !== null && key !== null) return host.demand(key);
  }, [host, key]);
  const current = host !== null && active === key ? key : null;
  return {
    plan: useProjection(rollbackPlan, current, NOT_ASKED),
    retry: () => {
      if (current !== null) host?.again(current);
    },
  };
}
