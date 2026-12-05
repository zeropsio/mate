import type { CanonicalGroup } from "@t3tools/client-runtime/zerops";
import type { HqOfferState } from "@t3tools/shared/hqOffers";

import type { PoolMate } from "~/components/zerops/projectAutomation/ProjectAutomation";
import { projectDeleteOnOverview } from "~/components/zerops/projects/emptyApps.logic";
import type { AppMergers } from "~/zerops/useAppMergers";

/** Match the usage report to each Mate by its Platform project. An unread report has no amount. */
export function automationRows(
  mates: ReadonlyArray<PoolMate>,
  spend: ReadonlyMap<string, number> | undefined,
) {
  return mates.map((mate) => ({
    mate,
    spentUsd: spend === undefined ? undefined : (spend.get(mate.projectId) ?? 0),
  }));
}

export interface GeneralFacts {
  readonly group: CanonicalGroup | undefined;
  readonly rename: HqOfferState["kind"];
  readonly deletion: HqOfferState["kind"];
  readonly merging: Pick<AppMergers, "people" | "editable">;
}

/** The General rows use the same name and offers as the project page. */
export function generalRows({ group, rename, deletion, merging }: GeneralFacts) {
  const { people, editable } = merging;
  return {
    name: group?.nameSource === "hq" ? group.name : undefined,
    rename: rename === "refused" ? undefined : rename === "allowed" && group !== undefined,
    mergers: people,
    mergingAction:
      people === undefined
        ? undefined
        : editable === true
          ? "edit"
          : editable === false && people !== null
            ? "view"
            : undefined,
    deletion: group === undefined ? undefined : projectDeleteOnOverview(group, deletion),
  } as const;
}
