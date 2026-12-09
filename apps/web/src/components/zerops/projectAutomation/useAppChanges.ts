import type { HqAppDetailRead } from "@t3tools/client-runtime/data";
import type { BoardChangesRead } from "@t3tools/client-runtime/data/projections/work";
import { boardChanges } from "@t3tools/client-runtime/data/projections/work/boardProjections";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { NO_MATE_ROWS, rowName } from "~/zerops/mateRowFallback";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { menuTreeAtom } from "~/zerops/menuRows";
import { useChangePlacement, useHqAddress } from "~/zerops/projectFlows";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHeldAppWork } from "~/zerops/useAppWork";

import type { BoardChangeMateOf, BoardView } from "./boardView";
import { boardStagesOf } from "./taskBoard.logic";

const READING_CHANGES = Atom.make<BoardChangesRead>("reading");

/**
 * The application's changes for this reader, as the Board draws them: their rows (`boardChanges`,
 * `"reading"` until HQ said the changes and the Work they stand in), where Stage stands with
 * each, and the face of the Mate each is by (`mateOf`).
 */
export function useAppChanges(
  groupId: string,
  detail: HqAppDetailRead,
  faceOf?: BoardView["faceOf"],
) {
  const orgId = useAccountOrgId();
  const hqAddress = useHqAddress();
  const sections = useProjection(
    boardChanges,
    useMemo(
      () => (orgId === null ? null : { orgId, appId: groupId, hqAddress }),
      [orgId, groupId, hqAddress],
    ),
    READING_CHANGES,
  );
  const placement = useChangePlacement(groupId);
  const { activeOrganization } = useZeropsSession();
  const members = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.members,
  );
  const mateRows = useProjection(orgMateRows, activeOrganization?.id ?? null, NO_MATE_ROWS);
  const mateOf: BoardChangeMateOf = useMemo(() => {
    const mates = new Map(
      members?.flatMap((member) => {
        if (member.kind !== "mate" || member.projectId === null || member.placement?.mate == null)
          return [];
        const face = faceOf?.(member.projectId);
        return [
          [
            member.projectId,
            {
              // Until its face is read: the Mate door's name of it, which a face's name is, so
              // the row never names the Mate two ways while it loads.
              name: face?.name ?? rowName(mateRows, member.projectId),
              tint: face?.tint,
              shape: face?.shape,
              automated: member.placement.mate.automated === true,
            },
          ] as const,
        ];
      }),
    );
    return (projectId: string) => mates.get(projectId);
  }, [faceOf, mateRows, members]);
  const changes = detail.changes;
  // The Board's own read holds the application's Work (`useTaskBoard`): its rows say which build
  // of a change runs or failed.
  const workRows = useHeldAppWork(groupId).rows;
  const stages = useMemo(
    () => boardStagesOf(changes, placement, workRows),
    [changes, placement, workRows],
  );
  return { sections, stages, mateOf };
}
