import { useAtomValue } from "@effect/atom-react";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useRightPanelStore } from "~/rightPanelStore";
import { mateRunningChatsAtom } from "~/zerops/mateActivityAtoms";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";

import { useAppBoard } from "../projectAutomation/ProjectAutomation";
import { boardItems } from "../projectAutomation/taskBoard.logic";
import { useAppChanges } from "../projectAutomation/useAppChanges";
import { releaseOfferRows } from "../review/ZeropsReview.logic";
import {
  workPhases,
  workingChatsWithoutRows,
  type RunningWorkChat,
  type WorkPhaseTrack,
} from "./work.logic";
import { formatWorkTime } from "./workTime";

const appRunningChatsAtom = Atom.family((groupId: string) =>
  Atom.make((get): ReadonlyArray<RunningWorkChat> => {
    const app = get(menuTreeAtom).groups.find(({ id }) => id === groupId);
    return (app?.members ?? []).flatMap(({ kind, projectId }) => {
      if (kind !== "mate" || projectId === null) return [];
      return get(mateRunningChatsAtom(projectId)).flatMap((chat) =>
        chat.title === undefined ? [] : [{ ...chat, projectId, title: chat.title }],
      );
    });
  }).pipe(Atom.withEquality((a, b) => shareEqual(a, b) === a)),
);

/** The bubble and sidebar share the app's Board and its kept Work preference. */
export function useWorkPhases(groupId: string, track?: WorkPhaseTrack) {
  const mine = useRightPanelStore((state) => state.workByGroupId[groupId]?.mine ?? false);
  const { board } = useAppBoard(groupId);
  const detail = useHqAppDetail(groupId);
  const running = useAtomValue(appRunningChatsAtom(groupId));
  const reports = useHqAppMateWork(groupId);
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
    () =>
      workPhases(
        items,
        track,
        {
          mateOf,
          working: (projectId) => running.some((chat) => chat.projectId === projectId),
        },
        mine,
        release,
        workingChatsWithoutRows(running, items, reports),
      ),
    [items, track, mateOf, mine, release, running, reports],
  );
  return { ...work, board, detail, items, stages, mateOf, readingRelease: release === undefined };
}
