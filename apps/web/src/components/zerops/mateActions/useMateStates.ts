/**
 * The one assembler of a Mate's facts (`mateState`) from what the account holds: its listing row,
 * its container's level, its arrival (a shared birth's coming carries it), HQ's deletion of it,
 * HQ's placement and offers, the verbs HQ takes on its container, the person's reach on a placed Mate (HQ's), their role on a project HQ
 * holds no Mate for, and their visibility. The menu and the Mate's page read each Mate's state through it.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  hqMateLinks,
  mateContainerVerbs,
  readerReaches,
  type MateState,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateState } from "@t3tools/client-runtime/data/mateState";
import {
  hqWritesAway,
  mateDeletionOfProject,
  mateGoing,
  shownMateVisibilitiesAtom,
} from "@t3tools/client-runtime/data";
import { resolveMateProjectRole } from "@t3tools/client-runtime/zerops/mateAccess";
import type { MateContainerLevel } from "@t3tools/client-runtime/zerops/environments";
import { handsOverMates } from "@t3tools/shared/zeropsRoles";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { hqPlacementKnownAtom } from "~/zerops/platformProjects";
import { useMateOffers } from "~/zerops/useHqOffers";
import { useMateComingOf } from "~/zerops/useMenuMateReadings";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

const NO_VERBS_TAKEN = Atom.make<ReturnType<typeof mateContainerVerbs.derive>>({});
const NOT_AWAY = Atom.make<string | null>(null);
const NONE_TAKEN: ReadonlyArray<string> = [];
const NO_REACHES = Atom.make<ReturnType<typeof readerReaches.derive>>({});
const NO_LINKS = Atom.make<ReturnType<typeof hqMateLinks.derive>>({});

/** Each Mate's state, from its container levels by target key (`useZeropsContainers().levels`). */
export function useMateStates(
  levels: ReadonlyMap<string, MateContainerLevel>,
  /** The Mate a page is about, which the listing may not have read yet. */
  pageProjectId?: string,
): (candidate: ZeropsCandidatePresentation) => MateState {
  const { activeOrganization, user } = useZeropsSession();
  const candidates = useHeldZeropsDetailCandidates(pageProjectId);
  const comingOf = useMateComingOf(candidates);
  const placementKnown = useAtomValue(hqPlacementKnownAtom);
  const offersOf = useMateOffers();
  const orgId = useAccountOrgId();
  // What the person may do on each Mate HQ places, as HQ's entry and role decide it (`mateReach`).
  const reaches = useProjection(readerReaches, orgId, NO_REACHES);
  const links = useProjection(hqMateLinks, orgId, NO_LINKS);
  const taken = useProjection(mateContainerVerbs, orgId, NO_VERBS_TAKEN);
  const hqAway = useProjection(hqWritesAway, orgId, NOT_AWAY);
  // Whether each Mate opens for the person, as HQ says it (`person.entry`); one not judged yet
  // is absent.
  const visibilities = useAtomValue(
    shownMateVisibilitiesAtom(candidates.map((candidate) => candidate.project.id).join(",")),
  );
  const viewer = useMemo(
    () =>
      activeOrganization === null || user === null
        ? null
        : {
            id: activeOrganization.id,
            membershipId: activeOrganization.membershipId,
            roleCode: activeOrganization.roleCode,
            canCreateProjects: activeOrganization.canCreateProjects,
          },
    [activeOrganization, user],
  );
  return useCallback(
    (candidate) => {
      const projectId = candidate.project.id;
      const reach = reaches[projectId];
      return mateState({
        candidate,
        link: links[projectId] ?? null,
        level: levels.get(candidate.key),
        coming: comingOf(candidate),
        deletionGoing: mateGoing(mateDeletionOfProject(candidate.project)),
        placementKnown,
        taken: taken[projectId] ?? NONE_TAKEN,
        hqAway,
        viewer:
          viewer === null
            ? null
            : {
                role: resolveMateProjectRole({ project: candidate.project, viewer }),
                works: reach?.said === true ? reach.doors.work : undefined,
                visibility: visibilities[projectId],
                offers: offersOf(projectId),
                handsOver: handsOverMates(viewer),
              },
      });
    },
    [
      comingOf,
      hqAway,
      levels,
      links,
      offersOf,
      placementKnown,
      reaches,
      taken,
      user,
      viewer,
      visibilities,
    ],
  );
}
