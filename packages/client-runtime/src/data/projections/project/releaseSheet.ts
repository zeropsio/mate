/**
 * The release sheet's answer for an application (docs/architecture/project-board.md §2): HQ's
 * `releaseChanges` and its Work answer, decided by `releaseSheetOf`.
 *
 * @module data/projections/project/releaseSheet
 */
import { releaseSheetOf, type ReleaseSheetRead } from "../../../zerops/work/releaseSheet.ts";
import type { Projection } from "../../store.ts";
import { appWork } from "../appWork.ts";
import { sameValue } from "../equal.ts";
import { hqAppDetail, type HqAppKey } from "../hqAppDetail.ts";
import { workStageMark } from "../stageStanding.ts";

/** `hqAppDetail.releaseChanges`, `work.release` · the release sheet's changes (`releaseSheetOf`). */
export const sheetOfRelease: Projection<HqAppKey, ReleaseSheetRead> = {
  name: "releaseSheet",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const work = appWork.derive(read, key);
    return releaseSheetOf(
      hqAppDetail.derive(read, key).releaseChanges,
      work.answer?.release,
      (change) => {
        const row = work.rows.get(change);
        return row === undefined
          ? undefined
          : { mate: row.mate ?? null, mergedAt: row.updatedAt, stage: workStageMark(row) };
      },
    );
  },
  equals: sameValue,
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};
