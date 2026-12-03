import { useMemo } from "react";

import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNowMs } from "~/zerops/useNowMs";

import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardLanes } from "../projectAutomation/taskBoard.logic";
import { useAppChanges } from "../projectAutomation/useAppChanges";
import { workPhases, type WorkPhaseTrack } from "./work.logic";

/** Read one app for both the bubble and the sidebar. The caller supplies its kept Mine value. */
export function useWorkPhases(groupId: string, track: WorkPhaseTrack | undefined, mine: boolean) {
  const { board } = useAppBoard(groupId);
  const detail = useHqAppDetail(groupId);
  const { sections, stages, mateOf } = useAppChanges(groupId, detail, board.faceOf);
  const nowMs = useNowMs(false);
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
