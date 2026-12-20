/**
 * Where the next release can be opened, wherever it is summed up: Stage's tiles under Stage's
 * name, or, once the application is known to have no Stage, the missing Stage (`StageMissing`)
 * with its way to add one; nothing while that is read. Never a Mate's main preview: only Stage runs
 * the next release. It reads where the next release runs as the release's seat does
 * (`nextReleaseLinksOf`'s `where`).
 */
import type { NextReleaseLinks } from "@t3tools/client-runtime/data/projections/work";

import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useOpenAddStage } from "~/zerops/placeSheet";
import { useProjectOffers } from "~/zerops/projectDoor";

import { Text } from "../../ui/text";
import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";
import { StageMissing } from "./StageMissing";

export const STAGE_SEAT_WORDS = { stage: "Stage" } as const;

/** Props: `groupId`; `where` (where the next release runs: `useNextReleaseSummary`'s). */
export function StageSeat({
  groupId,
  where,
}: {
  readonly groupId: string;
  readonly where: NextReleaseLinks["where"];
}) {
  const offers = useProjectOffers(groupId);
  const openAddStage = useOpenAddStage();
  // Only the project's rename or deletion holds a Stage's add; another Stage being created holds none.
  const { held, adding } = useEnvironmentCreationActivity();
  if (where.kind === "none")
    return where.reading ? null : (
      <StageMissing
        adding={adding.get(groupId) === "stage"}
        blocked={held.has(groupId)}
        onAdd={offers.addStage ? () => openAddStage(groupId) : undefined}
      />
    );
  // A Stage on Git has no tiles: its name alone says where the next release runs.
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2" data-zerops-stage-seat="">
      <Text variant="label">{STAGE_SEAT_WORDS.stage}</Text>
      {where.sites === undefined ? null : (
        <ChangeSiteTiles parts={where.sites.changed} place={where.sites.place} />
      )}
    </span>
  );
}
