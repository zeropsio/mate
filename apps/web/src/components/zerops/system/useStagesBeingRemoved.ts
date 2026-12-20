import { removalHeld, stagesBeingRemoved } from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";

const NONE = Atom.make<Readonly<Record<string, number | null>>>({});
const NOT_HELD = Atom.make<string | null>(null);

/** The application's Stages HQ removes now, by HQ environment id, with when HQ accepted each (ms). */
export function useStagesBeingRemoved(appId: string): Readonly<Record<string, number | null>> {
  const orgId = useAccountOrgId();
  return useProjection(stagesBeingRemoved, orgId === null ? null : { orgId, appId }, NONE);
}

/**
 * Which other change holds the application while this place's removal is asked (`removalHeld`):
 * its dialog says it before anything is typed and holds its press; `undefined` where none runs.
 */
export function useRemovalHeld(
  appId: string,
  environmentId: string,
  subject: "Stage" | "Production",
): string | undefined {
  const orgId = useAccountOrgId();
  const held = useProjection(
    removalHeld,
    orgId === null ? null : { orgId, appId, environmentId, subject },
    NOT_HELD,
  );
  return held ?? undefined;
}
