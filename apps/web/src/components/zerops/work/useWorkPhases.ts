import { useMemo } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNowMs } from "~/zerops/useNowMs";

import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardItems } from "../projectAutomation/taskBoard.logic";
import { useAppChanges } from "../projectAutomation/useAppChanges";
import { releaseOfferRows } from "../review/ZeropsReview.logic";
import { workPhases, type WorkPhaseTrack } from "./work.logic";
import { formatWorkTime } from "./workTime";

/** The bubble and sidebar share the app's Board and its kept Work preference. */
export function useWorkPhases(groupId: string, track?: WorkPhaseTrack) {
  const mine = useRightPanelStore((state) => state.workByGroupId[groupId]?.mine ?? false);
  const { board } = useAppBoard(groupId);
  const detail = useHqAppDetail(groupId);
  const { sections, stages, mateOf } = useAppChanges(groupId, detail, board.faceOf, formatWorkTime);
  const nowMs = useNowMs();
  const items = useMemo(
    () => boardItems(board.read, sections, nowMs, stages),
    [board.read, nowMs, sections, stages],
  );
  const release = useMemo(
    () => releaseOfferRows({ carried: detail.releaseChanges, known: detail.changes }),
    [detail.releaseChanges, detail.changes],
  );
  const work = useMemo(
    () => workPhases(items, track, { mateOf }, mine, release),
    [items, track, mateOf, mine, release],
  );
  return { ...work, board, detail, items, stages, mateOf, readingRelease: release === undefined };
}
