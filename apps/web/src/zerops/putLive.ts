/**
 * How a project's *Put live* stands: HQ's `put_live` operation on the application, as its
 * navigation shows it to every device (`putLiveOf`); what production's row holds in its one slot
 * (`productionSlotOf`), and where its presses go. Its sheet is asked for through `placeSheet.ts`.
 */
import { useAtomValue } from "@effect/atom-react";
import type { GroupFlowProduction, ProductionOffer } from "@t3tools/client-runtime/zerops";
import {
  appBeingDeleted,
  appEnvironments,
  hqOperationOf,
  type AppEnvironmentsRead,
  placeCreations,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";

import { releaseAskOf } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { hqOffer } from "@t3tools/shared/hqOffers";

import { useAccountOrgId, useProjection } from "./accountData";
import { useOpenPutLive } from "./placeSheet";
import { useProjectRelease } from "./projectDoor";
import { useProductionPlace } from "./projectFlows";
import {
  productionReleaseOf,
  productionSlotOf,
  putLiveOf,
  type ProductionSlot,
  type PutLiveStanding,
  nextReleaseDoor,
} from "./putLive.logic";
import { useOpenReview } from "./review";
import { useHqStructure } from "./useHqOffers";
import { useZeropsSessionOptional } from "./sessionContext";
import { applicationPlaceOperationsAtom } from "./useEnvironmentOperation";
import { useOperationPresses, type OperationPresses } from "./useOperationPresses";
import { usePersonNames } from "./useZeropsMateOwners";

const UNTOLD = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
  jobsWhole: false,
});

/**
 * How a project's *Put live* stands at HQ, for the person signed in (`putLiveOf`): Production's
 * own creation, its entry of HQ's `application.places`.
 */
export function usePutLiveStanding(groupId: string): PutLiveStanding {
  const places = useAtomValue(applicationPlaceOperationsAtom(groupId));
  return putLiveOf(placeCreations(places, "production").at(-1)?.operation);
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
  /** Its Continue as the press draws it: its working word, its hold, HQ's refusal. */
  readonly continuing: OperationPresses;
  /** The reader may say production already runs elsewhere (HQ's structure verb), its other way. */
  readonly elsewhere: "allowed" | "refused" | "unknown";
} {
  const standing = usePutLiveStanding(groupId);
  const structure = useHqStructure();
  // Production's first release's steps, for the run's meter while it releases.
  const production = useProductionPlace(
    (standing.kind === "going" && standing.releasing) || standing.kind === "review"
      ? groupId
      : null,
  );
  const openPutLive = useOpenPutLive();
  const openReview = useOpenReview();
  const orgId = useAccountOrgId();
  const continuing = useOperationPresses(
    standing.kind === "waiting" && orgId !== null
      ? { kind: "continue-operation", orgId, id: standing.id, appId: groupId }
      : undefined,
    undefined,
    standing.kind === "waiting" ? standing.press : undefined,
  );
  // HQ's navigation of the release, which every surface reads, beside the flow the caller draws.
  const release = useProjectRelease(groupId);
  // Whose a run's review is: its maker's alone, by name to anyone else.
  const readerId = useZeropsSessionOptional()?.user?.id;
  const nameOf = usePersonNames(orgId === null ? undefined : orgId);
  // Production's removal, as HQ's navigation shows it on its environment to every device.
  const environments = useProjection(
    appEnvironments,
    orgId === null ? null : { orgId, appId: groupId },
    UNTOLD,
  ).environments;
  const productionEnvironment = environments?.find((row) => row.tier === "production");
  const removing =
    productionEnvironment !== undefined &&
    hqOperationOf(productionEnvironment.operation, "production_removal").kind === "going";
  const app = structure?.apps.find(({ id }) => id === groupId);
  return {
    slot: productionSlotOf({
      standing,
      offer,
      ask: releaseAskOf(release, readerId),
      outside: flowProduction.kind === "outside",
      hidden: app?.hiddenEnvironments?.find(({ tier }) => tier === "production"),
      steps: production?.release?.steps,
      production: productionReleaseOf({
        production: flowProduction,
        inFlight: release.inFlight,
        failed: release.failed,
        rolledOut: release.rolledOut,
      }),
      readerId,
      nameOf,
      removing,
      deleting: flowProduction.kind === "absent" && appBeingDeleted(app),
    }),
    onOpen: () => openPutLive(groupId),
    elsewhere: hqOffer(app?.can, "structure").kind,
    onReview: (from) => openReview({ kind: "release", groupId }, { from }),
    onContinue: continuing.continue?.press,
    continuing,
  };
}

/**
 * The one press of every door to the application's next release (`nextReleaseDoor`): Put live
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
