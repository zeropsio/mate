/**
 * Who made the changes a release carries, as the left menu draws each Mate: its name and face, by
 * its Mate project (`makersOf`). Whole or none: where one maker is not a Mate of the application
 * the reader knows, no face is shown, never a sample.
 */
import { useCallback } from "react";

import { useAccountOrgId } from "./accountData";
import { usePersonNames } from "./useZeropsMateOwners";
import { useZeropsReviewMates, type ZeropsReviewMate } from "./useZeropsReviewMates";

/** The Mates who made a release's changes, by their projects, as their faces: `makerFaces(ids)`. */
export function useMakerFaces(
  groupId: string,
): (makers: ReadonlyArray<string>) => ReadonlyArray<ZeropsReviewMate> {
  const mates = useZeropsReviewMates(groupId);
  return useCallback(
    (makers) => {
      const faces = makers.flatMap((id) => {
        const mate = mates.get(id);
        return mate === undefined ? [] : [mate];
      });
      return faces.length === makers.length ? faces : [];
    },
    [mates],
  );
}

/**
 * Who asked for a release (`FlowReleaseRow.by`, a Zerops user id), as the organization's members
 * are named; none for somebody it does not hold.
 */
export function useReleaseAsker(): (by: string) => string | undefined {
  return usePersonNames(useAccountOrgId() ?? undefined);
}
