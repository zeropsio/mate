/**
 * How a project's *Put it live* stands: HQ's `put_live` operation on the application, as its
 * navigation shows it to every device (`putLiveOf`); what production's row holds in its one slot
 * (`productionSlotOf`), and where its presses go. Its sheet is asked for through `placeSheet.ts`.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ProductionOffer } from "@t3tools/client-runtime/zerops";

import { useAccountOrgId } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";
import { useOpenPutLive } from "./placeSheet";
import { useProductionPlace } from "./projectFlows";
import {
  productionSlotOf,
  putLiveOf,
  type ProductionSlot,
  type PutLiveStanding,
} from "./putLive.logic";
import { useOpenReview } from "./review";
import { applicationOperationAtom } from "./useEnvironmentOperation";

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
  return {
    slot: productionSlotOf({ standing, offer, steps: production?.release?.steps }),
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
