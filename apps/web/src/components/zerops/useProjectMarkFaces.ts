/**
 * The project's mark: its Mates' faces as the menu's project row wears them, read where the menu
 * is not drawn (the app bar's project part, the release sheet's head).
 */
import {
  mateShapeOf,
  projectNameInApp,
  readZeropsMembership,
} from "@t3tools/client-runtime/zerops";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { NO_MATE_ROWS, rowTint } from "~/zerops/mateRowFallback";
import { clusterFaces, groupLead, leadReading } from "@t3tools/client-runtime/zerops/groupLead";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useMemo } from "react";

import { useSidebarReveal } from "~/zerops/sidebarReveal";
import { useMateRowActivity } from "~/zerops/useMenuMateReadings";
import { useMatesActivity } from "~/zerops/useZeropsAgentActivity";
import { useWaitsOnViewer } from "~/zerops/useZeropsMateOwners";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";

import { useCrewRows } from "./crew/SidebarCrewMinis";
import type { ClusterFace } from "./SidebarProjectCluster";
import { mateAutomation } from "./SidebarMateRow.logic";

/** The face the Mate of the conversation wears: its own state, not its reading. */
export interface OwnFace {
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
  readonly state: MateMarkState;
}

/**
 * The project's Mates as the menu's project row wears them, for the pill's project mark: in the
 * menu's order (`mateOrder`), the one in front chosen as the menu chooses it (`leadReading`,
 * `groupLead`, `clusterFaces`), past three how many more. The Mate whose conversation this is wears
 * its own face's state; the others the state their reading says.
 */
export function useProjectMarkFaces(
  groupId: string | null,
  /** The Mate whose conversation it stands over, wearing its own face's state; none on a sheet. */
  own?: { readonly projectId: string | undefined; readonly face: OwnFace } | undefined,
): { readonly faces: ReadonlyArray<ClusterFace>; readonly more: number } {
  const { listing } = useZeropsCandidates();
  const rows = useMemo(() => heldCandidates(listing).rows, [listing]);
  const order = useSidebarReveal((state) => state.mateOrder);
  const activityOf = useMateRowActivity(useMatesActivity(true));
  const waitsOnViewer = useWaitsOnViewer();
  const mateRows = useProjection(orgMateRows, useAccountOrgId(), NO_MATE_ROWS);
  const members = useMemo(() => {
    const place = (projectId: string) => {
      const at = order.indexOf(projectId);
      return at === -1 ? Number.MAX_SAFE_INTEGER : at;
    };
    return rows
      .filter((row) => groupId !== null && readZeropsMembership(row.project).groupId === groupId)
      .sort((left, right) => place(left.project.id) - place(right.project.id));
  }, [groupId, order, rows]);
  const crewRows = useCrewRows(
    useMemo(
      () =>
        members.map((row) => ({
          projectId: row.project.id,
          mine: waitsOnViewer(row.project.id),
          read: undefined,
        })),
      [members, waitsOnViewer],
    ),
  );
  const readings = members.map((row) =>
    leadReading({
      projectId: row.project.id,
      activity: activityOf(row),
      waitsOnViewer: waitsOnViewer(row.project.id),
      crewAsks: crewRows.get(row.project.id)?.asks === true,
      freeAutomated: mateAutomation(row.project.hq?.mate)?.task === null,
    }),
  );
  const cluster = clusterFaces(
    members.map((row) => row.project.id),
    groupLead(readings).lead,
  );
  const faces = cluster.shown.flatMap((projectId): ReadonlyArray<ClusterFace> => {
    const row = members.find((member) => member.project.id === projectId);
    const reading = readings.find((each) => each.projectId === projectId);
    if (row === undefined || reading === undefined) return [];
    const tint = rowTint(mateRows, row.project.id);
    const mine = own !== undefined && projectId === own.projectId;
    return [
      {
        projectId,
        name: projectNameInApp(row.project),
        tint: mine ? own.face.tint : tint,
        shape: mine
          ? (own.face.shape ?? mateShapeOf(row.project, tint))
          : mateShapeOf(row.project, tint),
        state: mine
          ? own.face.state
          : reading.asksViewer
            ? "needs"
            : reading.working
              ? "working"
              : "idle",
        known: true,
        badge: null,
      },
    ];
  });
  return { faces, more: cluster.more };
}
