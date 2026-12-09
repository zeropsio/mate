import { devWorkOf, type DevWorkFacts } from "@t3tools/client-runtime/data/devWork";
import { devWork } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useApplicationAddresses } from "./useApplicationAddresses";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

const NO_DEV_WORK = Atom.make<DevWorkFacts | undefined>(undefined);

/**
 * Dev's work (`devWork`) joined to the application's addresses (`useApplicationAddresses`), or one
 * Mate's alone (`onlyMate`, its project): the Overview's Dev and a Mate's page read it.
 */
export function useProjectDevWork(
  groupId: string,
  application: Parameters<typeof useApplicationAddresses>[1],
  onlyMate?: string,
) {
  const orgId = useAccountOrgId();
  const { addresses, read } = useApplicationAddresses(groupId, application);
  const facts = useProjection(devWork, orgId === null ? null : { orgId, groupId }, NO_DEV_WORK);
  return useMemo(
    () => devWorkOf(facts, { read, list: addresses }, onlyMate),
    [facts, read, addresses, onlyMate],
  );
}
