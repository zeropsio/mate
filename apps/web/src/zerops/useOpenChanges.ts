/** The named applications' open changes (`appOpenChanges`), by application. */
import { appsOpenChanges } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "./accountData";

const NO_OPEN_CHANGES = Atom.make<ReturnType<typeof appsOpenChanges.derive>>({});

export function useOpenChanges(appIds: ReadonlyArray<string>) {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null || appIds.length === 0 ? null : { orgId, appIds }),
    [appIds, orgId],
  );
  return useProjection(appsOpenChanges, key, NO_OPEN_CHANGES);
}
