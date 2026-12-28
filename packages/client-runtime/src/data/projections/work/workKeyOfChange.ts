/**
 * Whose work reading a change by its number alone is read in.
 *
 * @module data/projections/work/workKeyOfChange
 */
import type { ProjectionReads } from "../../store.ts";
import { appOpenChanges } from "../appOpenChanges.ts";
import { hqAppDetail } from "../hqAppDetail.ts";
import { zeropsViewerId } from "../zeropsPeople.ts";
import type { WorkKey } from "./index.ts";

/**
 * The key of a change's own Mate's reading of it alone, for the reader; none until HQ lists the
 * application's changes, or where it lists the change nowhere.
 */
export function workKeyOfChange(
  read: ProjectionReads,
  {
    orgId,
    appId,
    number,
  }: { readonly orgId: string; readonly appId: string; readonly number: number },
  viewer: WorkKey["viewer"],
): WorkKey | undefined {
  const rows = read.derived(appOpenChanges, { orgId, appId });
  if (rows === undefined) return undefined;
  const same = (change: { readonly number: number }) => change.number === number;
  const listed = rows.find(same) ?? read.derived(hqAppDetail, { orgId, appId }).changes?.find(same);
  if (listed === undefined) return undefined;
  const userId = zeropsViewerId(read, orgId);
  return { orgId, appId, mateProjectId: listed.mateProjectId, changes: [number], userId, viewer };
}
