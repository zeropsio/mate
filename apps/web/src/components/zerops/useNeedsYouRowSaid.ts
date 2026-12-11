/**
 * What a Needs you row reads while it is drawn, beyond what its list hands it: a held task's
 * broken needs from its project's Board (`brokenNeedsOf`, said by `brokenWords` before the
 * project), and a crewmate's question in its own words from its Mate's crew feed
 * (`useCrewRowText`). Until either answers, the row says what its list said, on the same lines.
 */
import { useMemo } from "react";

import { useCrewRowText } from "~/zerops/crew/useCrew";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import {
  crewQuestionRowOf,
  needsYouRow,
  type NeedsYouRow,
  type WaitingItem,
} from "~/zerops/waiting.logic";

import { brokenNeedsOf, brokenWords } from "./projectAutomation/taskBoard.logic";

export function useNeedsYouRowSaid(
  item: WaitingItem,
  row: NeedsYouRow,
): Pick<NeedsYouRow, "title" | "place"> {
  const board = item.kind === "held" ? item.board : null;
  const { setting } = useAppTaskSource("hqAppTasks", board?.appId ?? null).read;
  const broke = useMemo(() => {
    if (board === null || setting.state !== "known") return undefined;
    const task = setting.held.find((each) => each.id === board.taskId);
    const broken = task === undefined ? [] : brokenNeedsOf(task, setting.held);
    return broken.length === 0 ? undefined : brokenWords(broken);
  }, [board, setting]);
  const question = useCrewRowText(crewQuestionRowOf(item)) ?? undefined;
  return broke === undefined && question === undefined
    ? row
    : needsYouRow(item, { broke, question });
}
