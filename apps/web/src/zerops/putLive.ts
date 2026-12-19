/**
 * How a project's *Put it live* stands: HQ's `put_live` operation on the application, as its
 * navigation shows it to every device (`putLiveOf`); what production's row holds in its one slot
 * (`productionSlotOf`), and where its presses go. Its sheet is asked for through `placeSheet.ts`.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  applicationEnvironments,
  NO_PRODUCTION_OFFER,
  type GroupFlowProduction,
  type ProductionOffer,
} from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { useAccountOrgId } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";
import { useOpenPutLive } from "./placeSheet";
import { useProjectRelease } from "./projectDoor";
import { useProductionPlace, useProjectFlows } from "./projectFlows";
import { useApplicationEnvironmentFacts } from "./useAddEnvironment";
import {
  productionReleaseOf,
  productionSlotOf,
  putLiveOf,
  type ProductionSlot,
  type PutLiveStanding,
  nextReleaseDoor,
} from "./putLive.logic";
import { useOpenReview } from "./review";
import { useZeropsSessionOptional } from "./sessionContext";
import { applicationOperationAtom } from "./useEnvironmentOperation";
import { usePersonNames } from "./useZeropsMateOwners";

/** How a project's *Put it live* stands at HQ, for the person signed in (`putLiveOf`). */
export function usePutLiveStanding(groupId: string): PutLiveStanding {
  return putLiveOf(useAtomValue(applicationOperationAtom(groupId)));
}

/**
 * What production's row holds for the reader now (`productionSlotOf`), the same on both doors, and
 * its presses: the sheet, the release's review, its maker's Continue (absent for anyone else).
 */
export function useProductionSlot(
  groupId: string,
  offer: ProductionOffer,
  /** Production as the caller's flow of the application says it (`GroupFlow.production`). */
  flowProduction: GroupFlowProduction,
): {
  readonly slot: ProductionSlot;
  readonly onOpen: () => void;
  readonly onReview: (from: HTMLElement) => void;
  readonly onContinue: (() => void) | undefined;
} {
  const standing = usePutLiveStanding(groupId);
  // Production's first release's steps, for the run's meter while it releases.
  const production = useProductionPlace(
    standing.kind === "going" && standing.releasing ? groupId : null,
  );
  const openPutLive = useOpenPutLive();
  const openReview = useOpenReview();
  const operations = useAccountOperationsOptional();
  const orgId = useAccountOrgId();
  // HQ's navigation of the release, which every surface reads, beside the flow the caller draws.
  const release = useProjectRelease(groupId);
  // Whose a run's review is: its maker's alone, by name to anyone else.
  const readerId = useZeropsSessionOptional()?.user?.id;
  const nameOf = usePersonNames(orgId === null ? undefined : orgId);
  return {
    slot: productionSlotOf({
      standing,
      offer,
      outside: flowProduction.kind === "outside",
      steps: production?.release?.steps,
      production: productionReleaseOf({
        production: flowProduction,
        inFlight: release.inFlight,
        failed: release.failed,
        rolledOut: release.rolledOut,
      }),
      readerId,
      nameOf,
    }),
    onOpen: () => openPutLive(groupId),
    onReview: (from) => openReview({ kind: "release", groupId }, { from }),
    onContinue:
      standing.kind === "waiting" && operations !== null && orgId !== null
        ? () => {
            void operations.submit({
              kind: "continue-operation",
              orgId,
              id: standing.id,
              appId: groupId,
            });
          }
        : undefined,
  };
}

/**
 * The one press of every door to the application's next release (`nextReleaseDoor`): Put it live
 * while it has no production, else the release's sheet, from the element pressed.
 */
export function useOpenNextRelease(groupId: string): (from?: HTMLElement) => void {
  const release = useProjectRelease(groupId);
  const openPutLive = useOpenPutLive();
  const openReview = useOpenReview();
  return (from) => {
    if (nextReleaseDoor(release) === "put-live") openPutLive(groupId);
    else openReview({ kind: "release", groupId }, { from });
  };
}

/** No production of the application's own, and none said to run outside Mate. */
const NO_PRODUCTION: GroupFlowProduction = { kind: "absent" };

/**
 * Production's slot where the application has none yet (`useProductionSlot`), from what HQ offers
 * the reader for it: the Release card's one door to *Put it live*, the same as production's row.
 */
export function useFirstProductionSlot(groupId: string) {
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const environmentFacts = useApplicationEnvironmentFacts();
  const offer =
    flow === undefined
      ? NO_PRODUCTION_OFFER
      : applicationEnvironments(environmentFacts(groupId, flow)).production;
  return useProductionSlot(groupId, offer, NO_PRODUCTION);
}
