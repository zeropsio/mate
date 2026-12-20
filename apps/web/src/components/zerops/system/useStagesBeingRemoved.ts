import { stagesBeingRemoved } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";

const NONE = Atom.make<Readonly<Record<string, number | null>>>({});

/** The application's Stages HQ removes now, by HQ environment id, with when HQ accepted each (ms). */
export function useStagesBeingRemoved(appId: string): Readonly<Record<string, number | null>> {
  const orgId = useAccountOrgId();
  return useProjection(stagesBeingRemoved, orgId === null ? null : { orgId, appId }, NONE);
}
