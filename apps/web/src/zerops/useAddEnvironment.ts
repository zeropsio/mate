/**
 * What every door to *Add a Stage* and *Put it live* asks: which tiers HQ offers this person to add
 * to an application (`environmentOffersOf`), and the facts its environments are told from. Each
 * door opens its sheet over the page it stands on (`placeSheet.ts`).
 */
import { useAtomValue } from "@effect/atom-react";
import { NOT_READ_INVENTORY } from "@t3tools/client-runtime/data";
import {
  listedEnvironmentsOf,
  type ApplicationEnvironmentFacts,
  type HeldEnvironment,
} from "@t3tools/client-runtime/zerops";
import { useCallback, useMemo } from "react";

import { hqNavigationAtom } from "../state/zerops";
import { environmentOffersOf } from "@t3tools/client-runtime/zerops/addEnvironment";
import { useHeldInventory } from "./inventoryContext";
import { comingMember, menuTreeAtom } from "./menuRows";
import type { ZeropsProjectFlow } from "./projectFlows";

/**
 * The stages of each application being set up, as the menu's tree holds them (`menuTree`): its
 * Mates being made that are also the stage (`comingMember`'s `devstage`).
 */
function usePendingEnvironments(): ReadonlyMap<string, ReadonlyArray<HeldEnvironment>> {
  const menu = useAtomValue(menuTreeAtom);
  return useMemo(
    () =>
      new Map(
        menu.groups.map((group) => [
          group.id,
          group.members.flatMap((member): ReadonlyArray<HeldEnvironment> => {
            if (member.kind !== "mate" || member.placement !== null) return [];
            const coming = comingMember(member);
            return coming.kind === "devstage" ? [{ id: coming.projectId, tier: "stage" }] : [];
          }),
        ]),
      ),
    [menu],
  );
}

/**
 * What HQ's flow of an application tells its environments' facts, with its outside production
 * (`ZeropsProjectFlow.outside`), which leaves no production to add, and what a first release would
 * carry as navigation counts it (`release.summary`), which is what *Put it live* puts live.
 */
type ApplicationEnvironmentReads = Pick<
  ApplicationEnvironmentFacts,
  "environments" | "recipeRead" | "recipeTiers"
> &
  Pick<ZeropsProjectFlow, "outside"> & {
    readonly release: Pick<ZeropsProjectFlow["release"], "summary" | "summaryRead">;
  };

/**
 * Every fact an application's environments are told from (`applicationEnvironments`), gathered
 * once for every surface: HQ's offers to this person, the account's projects of the application
 * placed as a tier or as a Mate that is also the stage, creations under way, and what the
 * surface's flow read of HQ's environments, the recipe and the application's changes.
 */
export function useApplicationEnvironmentFacts(): (
  groupId: string,
  reads: ApplicationEnvironmentReads | undefined,
) => ApplicationEnvironmentFacts {
  const offers = useEnvironmentOffers();
  const projects = useHeldInventory()?.projects ?? NOT_READ_INVENTORY.projects;
  const pending = usePendingEnvironments();
  return useCallback(
    (groupId, reads) => ({
      environments: reads?.environments ?? [],
      ...listedEnvironmentsOf(groupId, projects),
      pending: pending.get(groupId) ?? [],
      recipeRead: reads?.recipeRead === true,
      recipeTiers: reads?.recipeTiers ?? [],
      offered: offers(groupId),
      codeMerged: codeMergedOf(reads?.release),
      productionOutside: reads?.outside !== undefined,
    }),
    [offers, pending, projects],
  );
}

/**
 * Whether `main` holds merged code a first release would carry, as HQ's navigation counts it:
 * `undefined` until it is read (`summaryRead` pending, or no offer said).
 */
function codeMergedOf(
  release: ApplicationEnvironmentReads["release"] | undefined,
): boolean | undefined {
  if (release?.summary === undefined || release.summaryRead === "pending") return undefined;
  return release.summary.changeCount > 0;
}

/**
 * The tiers HQ offers this person to add to an application, by its id (`environmentOffersOf`);
 * `null` while HQ has not said of it.
 */
export function useEnvironmentOffers(): (
  groupId: string,
) => ReturnType<typeof environmentOffersOf> {
  const navigation = useAtomValue(hqNavigationAtom);
  return useCallback(
    (groupId) =>
      environmentOffersOf(navigation.structure?.apps.find((app) => app.id === groupId)?.can),
    [navigation],
  );
}
