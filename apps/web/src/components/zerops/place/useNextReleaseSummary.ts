import { workForRelease } from "@t3tools/client-runtime/zerops/work/mergedGate";
/**
 * The next release as every place sums it up (`nextReleaseSummary`): where it runs
 * (`nextReleaseLinksOf`), the version its slide makes, how many changes HQ's offer carries
 * (`releaseOfferRows`) and the faces of the Mates who made them. The project page and Production's page read this one answer.
 */
import {
  nextReleaseLinksOf,
  type NextReleaseLinks,
} from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useProjectRelease } from "~/zerops/projectDoor";
import { useMakerFaces } from "~/zerops/releaseMakers";
import { useAppWork } from "~/zerops/useAppWork";
import { releaseOfferRows } from "~/zerops/useReleaseSheet";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { nextReleaseSummary, type NextReleaseSummary } from "./releaseSummary.logic";

const READING = Atom.make<NextReleaseLinks>({
  standing: undefined,
  where: { kind: "none", reading: true },
});

/** The next release summed up: where it runs, what it says, and who made its changes. */
export interface NextReleaseSummed {
  readonly where: NextReleaseLinks["where"];
  readonly summary: NextReleaseSummary;
  readonly faces: ReadonlyArray<ZeropsReviewMate>;
}

/** The next release of an application, summed up; reading while its application is not known. */
export function useNextReleaseSummary(groupId: string): NextReleaseSummed {
  const orgId = useAccountOrgId();
  const viewer = useZeropsSession().activeOrganization ?? undefined;
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, viewer }),
    [groupId, orgId, viewer],
  );
  const { standing, where } = useProjection(nextReleaseLinksOf, key, READING);
  const work = useAppWork(groupId);
  const { suggestion, reading } = useProjectRelease(groupId);
  const tag = suggestion ?? undefined;
  const release = workForRelease(work.answer?.release, tag, reading);
  const faces = useMakerFaces(groupId);
  return useMemo(() => {
    const summary = nextReleaseSummary({
      standing,
      carries: release === undefined ? [] : (releaseOfferRows(work, undefined) ?? []),
      tag,
    });
    return { where, summary, faces: faces(summary.kind === "waits" ? summary.makers : []) };
  }, [faces, standing, tag, where, work, release]);
}
