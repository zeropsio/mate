import { useMemo } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNowMs } from "~/zerops/useNowMs";

import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardLanes } from "../projectAutomation/taskBoard.logic";
import { useAppChanges } from "../projectAutomation/useAppChanges";
import { workPhases, type WorkPhaseTrack } from "./work.logic";

/** The bubble and sidebar share the app's Board and its kept Work preference. */
export function useWorkPhases(groupId: string, track?: WorkPhaseTrack) {
  const mine = useRightPanelStore((state) => state.workByGroupId[groupId]?.mine ?? false);
  const { board } = useAppBoard(groupId);
  const detail = useHqAppDetail(groupId);
  const { sections, stages, mateOf } = useAppChanges(groupId, detail, board.faceOf);
  const nowMs = useNowMs();
  const lanes = useMemo(
    () => boardLanes(board.read, sections, "work", nowMs, stages),
    [board.read, nowMs, sections, stages],
  );
  const work = useMemo(
    () => workPhases(lanes, track, { mateOf }, mine),
    [lanes, track, mateOf, mine],
  );
  return { ...work, board, detail, lanes, stages, mateOf };
}
