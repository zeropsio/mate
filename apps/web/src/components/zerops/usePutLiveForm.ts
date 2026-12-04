import { applicationEnvironments, productionProjectOf } from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useAtomValue } from "@effect/atom-react";
import { hqOperationOf } from "@t3tools/client-runtime/data";
import { useMemo, useState } from "react";

import { randomUUID } from "~/lib/utils";
import {
  HQ_UNFOLLOWED,
  useAccountOperations,
  type AccountOperations,
} from "~/zerops/accountOperations";
import { useCompactProjectFlows } from "~/zerops/projectFlows";
import { useProjectsInventory } from "~/zerops/projectsInventory";
import {
  putLiveCorePackage,
  putLiveDisabled,
  putLiveOf,
  putLiveServices,
  putLiveShapes,
  putLiveSheet,
  putLiveSheetNow,
} from "~/zerops/putLive.logic";
import type { ProductionShape } from "@t3tools/shared/hqRelease";
import { useApplicationEnvironmentFacts, useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import { applicationOperationAtom } from "~/zerops/useEnvironmentOperation";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useZeropsGroupRecipe } from "~/zerops/useZeropsGroupRecipe";
import { writeTrouble } from "~/zerops/zeropsWrite";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { releaseOfferRows, type ReleaseChangeRow } from "./review/ZeropsReview.logic";
import { useDraftPeople } from "./projects/ProjectPeople";
import {
  PEOPLE_UNREADABLE,
  proposedEnvironmentName,
  READING_PEOPLE,
} from "./ZeropsEnvironmentCreationDialog.logic";

import { putLiveExcludedWorks } from "./work/mergedStep.logic";

const BY_NAME = { order: "name" } as const;

/** The project as the menu's tree draws it (`useProjectsInventory`): its name, and its environments. */
function useGroupEntry(groupId: string) {
  const { listing } = useZeropsCandidates();
  const candidates = useMemo(() => heldCandidates(listing).rows, [listing]);
  const { groups } = useProjectsInventory(candidates, BY_NAME);
  return useMemo(
    () => groups.find((candidate) => candidate.group.groupId === groupId),
    [groupId, groups],
  );
}

const NOTHING_ON_MAIN = "The project has nothing on main to put live yet.";

type PutLiveIntent = Extract<
  Parameters<AccountOperations["submit"]>[0],
  { kind: "start-put-live" }
>;
interface PutLivePlan {
  readonly intent: PutLiveIntent;
  readonly changes: ReadonlyArray<ReleaseChangeRow> | undefined;
  readonly excluded: ReturnType<typeof putLiveExcludedWorks>;
}
type PutLivePress =
  | { readonly kind: "idle" }
  | ({ readonly kind: "sending" | "accepted" } & PutLivePlan)
  | ({ readonly kind: "uncertain"; readonly reason: string } & PutLivePlan)
  | { readonly kind: "refused"; readonly reason: string };

/** The first production step reads HQ’s proposal and sends one start for every door. */
export function usePutLiveForm(groupId: string) {
  const entry = useGroupEntry(groupId);
  const recipe = useZeropsGroupRecipe({ appId: groupId, tier: "production", enabled: true });
  const flow = useCompactProjectFlows(useMemo(() => [groupId], [groupId])).flows.get(groupId);
  const offers = useEnvironmentOffers()(groupId);
  const environmentFacts = useApplicationEnvironmentFacts();
  // What the application holds of each tier, the one answer every door reads.
  const held = useMemo(
    () =>
      applicationEnvironments(
        environmentFacts(
          groupId,
          flow === undefined
            ? undefined
            : {
                environments: flow.environmentInputs,
                recipeRead: flow.recipeRead,
                recipeTiers: flow.recipeTiers,
                merged: flow.merged,
                pullRequests: flow.pullRequests,
                outside: flow.outside,
              },
        ),
      ).tiers,
    [groupId, environmentFacts, flow],
  );
  const operations = useAccountOperations();
  // Production gets the project's people at their level there, as a stage added from it does.
  const people = useDraftPeople(groupId, "production");
  const operation = useAtomValue(applicationOperationAtom(groupId));
  const standing = putLiveOf(operation);
  // Another operation HQ runs on the application refuses this start (`operation_in_flight`).
  const otherSetup =
    operation !== undefined &&
    operation.kind !== "put_live" &&
    hqOperationOf(operation, operation.kind).kind === "going";
  const [press, setPress] = useState<PutLivePress>({ kind: "idle" });
  // Who production is for: never picked for the person.
  const [shape, setShape] = useState<ProductionShape | undefined>(undefined);
  const orgId = useZeropsSession().activeOrganization?.id;
  const project = entry?.group.name ?? "The project";
  const detail = useHqAppDetail(groupId);
  const work = useAppWork(groupId);
  const current = useMemo(() => releaseOfferRows(work), [work]);
  const changes = "changes" in press ? press.changes : current;
  const excluded = "excluded" in press ? press.excluded : putLiveExcludedWorks(work);
  const only = changes?.length === 1 ? changes[0] : undefined;
  const onlyChange = only?.change;
  const body =
    onlyChange === undefined
      ? undefined
      : detail.changes?.find(
          ({ repo, number }) => repo === onlyChange.repository && number === onlyChange.number,
        )?.body;
  const creates = useMemo(
    () => (recipe.tier === undefined ? undefined : putLiveServices(recipe.tier.yaml)),
    [recipe.tier],
  );
  const shapes = useMemo(
    () => (recipe.tier === undefined ? undefined : putLiveShapes(recipe.tier.yaml)),
    [recipe.tier],
  );
  const model = putLiveSheet({
    project,
    changes: only === undefined ? changes : [{ title: only.title, description: body }],
    recipe: recipe.state,
    creates,
    shapes,
    shape,
    stageHeld:
      flow?.ladder.stageHeld === undefined ? undefined : flow.ladder.stageHeld || held.stages > 0,
  });
  const release = flow?.release;
  const waits =
    release?.groupHead === undefined || release.entries.length === 0
      ? flow === undefined
        ? "Reading what goes live…"
        : NOTHING_ON_MAIN
      : people.kind === "failed"
        ? PEOPLE_UNREADABLE
        : people.kind === "reading"
          ? READING_PEOPLE
          : undefined;
  const sheet = putLiveSheetNow(model, {
    pressedHere: press.kind === "sending",
    going: standing.kind === "going",
    // HQ's record of production, a Git branch's included, whichever device's press made it.
    placed: held.production || release?.releaseTarget !== undefined,
    otherSetup,
    zeropsProduction: offers?.zerops?.production,
    setUpOffered: work.releaseAction === "put-live",
    waits,
    refused: press.kind === "uncertain" || press.kind === "refused" ? press.reason : undefined,
  });
  const start = async () => {
    if (orgId === undefined || entry === undefined || putLiveDisabled(sheet) || sheet.placed)
      return false;
    if (people.kind !== "ready" || release?.groupHead === undefined) return false;
    const { group, environments } = entry;
    // A lost answer is sent again with its original id and plan.
    const intent: PutLiveIntent =
      press.kind === "uncertain"
        ? press.intent
        : {
            kind: "start-put-live",
            orgId,
            appId: groupId,
            start: {
              id: randomUUID(),
              production: {
                name: proposedEnvironmentName({
                  groupName: group.name,
                  roleLabel: "production",
                  taken: environments.flatMap(({ item }) =>
                    item === undefined ? [] : [item.project.name],
                  ),
                }),
                access: people.userRoles,
                ...(shape === undefined ? {} : { corePackage: putLiveCorePackage(shape) }),
              },
              release: {
                tag: release.suggestion,
                groupHead: release.groupHead,
                entries: release.entries.map(({ service, commit }) => ({ service, sha: commit })),
                ...(shape === undefined ? {} : { shape }),
              },
              // HQ ends at the release's review if it creates a service the proposal did not name.
              approves: model.where.creates?.map((service) => service.hostname) ?? [],
            },
          };
    const plan = { intent, changes, excluded };
    setPress({ kind: "sending", ...plan });
    const requestId = intent.start.id;
    try {
      if (press.kind === "uncertain") await operations.askAgain(requestId);
      const { progress, evidence } = await operations.submit(intent, requestId);
      const trouble = writeTrouble(progress, evidence);
      if (trouble === null) {
        setPress({ kind: "accepted", ...plan });
        return true;
      }
      setPress(
        progress.stage === "uncertain"
          ? { kind: "uncertain", ...plan, reason: trouble }
          : { kind: "refused", reason: trouble },
      );
    } catch {
      setPress({ kind: "uncertain", ...plan, reason: HQ_UNFOLLOWED });
    }
    return false;
  };
  const attempt =
    "intent" in press
      ? { id: press.intent.start.id, tag: press.intent.start.release.tag, stage: press.kind }
      : undefined;
  return {
    sheet,
    project,
    changes,
    excluded,
    setShape,
    start,
    attempt,
    operation,
    standing,
    release,
    releases: flow?.releases,
    productionProject: flow === undefined ? undefined : productionProjectOf(flow.environments),
  };
}
