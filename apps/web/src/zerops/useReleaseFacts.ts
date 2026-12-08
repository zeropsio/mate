/**
 * What a change's release lines read from its application, for its sheet: the next release HQ
 * plans with that release's meter in production while it is on its way (`nextRelease`), and the
 * releases that ended (`releasesEnded`).
 */
import { nextRelease } from "@t3tools/client-runtime/data/projections/work";
import type { WorkNextRelease } from "@t3tools/client-runtime/zerops/work/workCard";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "./accountData";
import { useAppReleaseEnded } from "./useZeropsChangeLandedEvents";

const NO_NEXT_RELEASE = Atom.make<WorkNextRelease>({});

export function useReleaseFacts(appId: string | null) {
  const orgId = useAccountOrgId();
  const next = useProjection(
    nextRelease,
    orgId === null || appId === null ? null : { orgId, appId },
    NO_NEXT_RELEASE,
  );
  const releasesEnded = useAppReleaseEnded(appId ?? undefined);
  return { nextRelease: next, releasesEnded };
}
