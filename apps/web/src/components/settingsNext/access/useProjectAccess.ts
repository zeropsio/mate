import type { ProjectAccessFacts } from "@t3tools/client-runtime/data/projectAccess";
import { projectOffers } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import { useProjectAccessFacts } from "~/components/zerops/projects/ProjectPeople";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { UNREAD_PROJECT_OFFERS } from "~/zerops/projectFallback";
import { useAppMergers } from "~/zerops/useAppMergers";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";

/**
 * The reads `projectAccess` answers from that every surface of a project's access shares: its
 * people and places, HQ's access offer and who merges. Nobody is counted while HQ has not named
 * the project's places, since the organization's roles alone would be a count its grants take back.
 */
export function useProjectAccessReads(groupId: string) {
  const merging = useAppMergers(groupId);
  const { base, projects, hidden } = useProjectAccessFacts(groupId);
  const { loading } = useZeropsRegistry();
  const orgId = useAccountOrgId();
  const { editAccess } = useProjection(
    projectOffers,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_PROJECT_OFFERS,
  );
  const structure = useHqStructure();
  const known = structure?.apps.some(({ id }) => id === groupId);
  const places = useMemo(() => [...projects, ...hidden], [hidden, projects]);
  const availability: ProjectAccessFacts["availability"] =
    structure === null || loading ? "reading" : known === true ? "known" : "unavailable";
  return {
    orgId,
    merging,
    base,
    places,
    availability,
    editAccess,
  };
}
