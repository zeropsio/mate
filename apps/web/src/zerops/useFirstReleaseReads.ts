/**
 * What the *Put live* window's answer stands on: the setup files, what is merged, what HQ offers,
 * the limits of each service's type, and HQ's review of the first release. The project's page
 * holds the same reads while it offers Put live (`FirstReleaseAhead`), so the window opens on an
 * answer and not on its wait.
 */
import { applicationEnvironments, recipeTierRunning } from "@t3tools/client-runtime/zerops";
import { appWideOperation, placeStartHeld } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useMemo } from "react";

import { limitsOf } from "./productionPlan.logic";
import { useCompactProjectFlows } from "./projectFlows";
import { useProjectInventoryEntry } from "./projectsInventory";
import { usePutLiveStanding } from "./putLive";
import {
  firstReviewWanted,
  putLivePlanServices,
  putLiveServices,
  putLiveShapes,
  type PutLiveShapeChoice,
  type PutLiveStanding,
} from "./putLive.logic";
import { SETUP_TOO_LARGE, SETUP_UNREADABLE } from "./addStage.logic";
import { useApplicationEnvironmentFacts, useEnvironmentOffers } from "./useAddEnvironment";
import { useAppWork } from "./useAppWork";
import { applicationOperationAtom } from "./useEnvironmentOperation";
import { useReleaseServicePlan } from "./useReleaseServicePlan";
import { useServiceTypeLimits } from "./useServiceTypeLimits";
import { useZeropsGroupRecipe } from "./useZeropsGroupRecipe";

const NOTHING_ON_MAIN = "Nothing is merged yet, so there is nothing to release.";
const RECIPE_READING = "Reading how the project runs…";
const SETUP_MISSING =
  "The project has no setup files for production yet: ask the Mate to add them.";
const READING_WHAT_GOES_LIVE = "Reading what goes live…";

/** No setup files to read an answer from: nothing is asked, their own sentence says why. */
const NO_ANSWERS: ReadonlyArray<PutLiveShapeChoice> = [];

export function useFirstReleaseReads(
  groupId: string,
  {
    standing,
    picked,
    refused,
    ahead = false,
  }: {
    readonly standing: PutLiveStanding;
    /** How production runs, as the person picked it; Standard until they do. */
    readonly picked?: PutLiveShapeChoice["shape"] | undefined;
    /** Why HQ refused the start pressed here, where that holds the press. */
    readonly refused?: string | undefined;
    /** Asked by the page before the window opens: only what its answer stands on. */
    readonly ahead?: boolean;
  },
) {
  const entry = useProjectInventoryEntry(groupId);
  const flow = useCompactProjectFlows(useMemo(() => [groupId], [groupId])).flows.get(groupId);
  const environmentFacts = useApplicationEnvironmentFacts();
  const environments = useMemo(
    () => applicationEnvironments(environmentFacts(groupId, flow)),
    [groupId, environmentFacts, flow],
  );
  const offers = useEnvironmentOffers()(groupId);
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier: "production", enabled: true });
  const operation = useAtomValue(applicationOperationAtom(groupId));
  const work = useAppWork(groupId);
  const release = flow?.release;
  const yaml = recipe.tier?.yaml;
  const creates = useMemo(() => (yaml === undefined ? undefined : putLiveServices(yaml)), [yaml]);
  const shapes = useMemo(
    () =>
      yaml !== undefined
        ? putLiveShapes(yaml)
        : recipe.state === "loading"
          ? undefined
          : NO_ANSWERS,
    [recipe.state, yaml],
  );
  const shape = picked ?? (shapes !== undefined && shapes.length > 0 ? "small" : undefined);
  // Each service within what Zerops lets this organization set its type to.
  const planTypes = useMemo(
    () => (yaml === undefined ? [] : (recipeTierRunning(yaml) ?? []).map(({ type }) => type)),
    [yaml],
  );
  const typeLimits = useServiceTypeLimits(planTypes, { tier: !ahead });
  const planServices = useMemo(
    () =>
      yaml === undefined
        ? []
        : putLivePlanServices(yaml, (type) => limitsOf(typeLimits.of(type), typeLimits.freeTier)),
    [yaml, typeLimits],
  );
  const placed = environments.tiers.production || release?.releaseTarget !== undefined;
  // HQ's admission, as every press reads it (`placeStartHeld`): the project's rename or deletion
  // refuses this start (`operation_in_flight`); a Stage being created goes on beside it. Its own
  // put-live is the window's run (`standing`), never its hold.
  const otherSetup = placeStartHeld(
    { appName: entry?.group.name, places: [], appOperation: appWideOperation({ operation }) },
    { act: "put-live" },
  );
  // Read once what main holds is: no head, or none of its entries merged.
  const read = work.answer !== undefined && flow !== undefined;
  const noneMerged = release?.groupHead === undefined || release.entries.length === 0;
  const hold =
    recipe.state === "loading"
      ? RECIPE_READING
      : recipe.state === "absent"
        ? SETUP_MISSING
        : recipe.state === "unreadable"
          ? SETUP_UNREADABLE
          : recipe.state === "too_large"
            ? SETUP_TOO_LARGE
            : (otherSetup ??
              (!read ? READING_WHAT_GOES_LIVE : noneMerged ? NOTHING_ON_MAIN : refused));
  const offered =
    environments.production.kind === "offered" ||
    // Again after a stop: HQ's Put live verdict itself, never the Git setup offered beside it.
    (standing.kind === "failed" && (offers?.zerops?.production ?? offers?.production) === true);
  // HQ's review of the first release, before anything is set up: production is set up only for a
  // release that can go out. Asked while Put live could be offered, with who it is for.
  const wanted = firstReviewWanted({ standing, placed, offered, hold });
  const firstReview = useReleaseServicePlan(
    flow,
    release?.suggestion,
    wanted,
    work.answer?.release?.candidate ?? undefined,
    { shape },
  );
  return {
    entry,
    flow,
    offers,
    recipe,
    work,
    creates,
    shapes,
    shape,
    planServices,
    /** Every type's limits were read, or could not be: no price moves after this. */
    limitsRead: typeLimits.read,
    placed,
    hold,
    /** `hold` is a read still on its way. */
    reading: hold === RECIPE_READING || hold === READING_WHAT_GOES_LIVE,
    nothingMerged: read && noneMerged,
    offered,
    wanted,
    firstReview,
  };
}

/** Held by a page whose Put live stands to be pressed: the window then opens on what these read. */
export function FirstReleaseAhead({ groupId }: { readonly groupId: string }) {
  useFirstReleaseReads(groupId, { standing: usePutLiveStanding(groupId), ahead: true });
  return null;
}
