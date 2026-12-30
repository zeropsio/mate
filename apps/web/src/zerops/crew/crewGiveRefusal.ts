/**
 * Why *Give it a task* gave nothing, as the crew's failure line says it: the source's own words
 * where it answered, else what stood in the way. Never nothing.
 *
 * Pure: no I/O.
 */
import { CREW_GIVE_REFUSED } from "@t3tools/client-runtime/zerops/crew/phrases";

import type { CrewGiveRefusal } from "./useCrewGive";

export function crewGiveRefusalWords(why: CrewGiveRefusal): string {
  switch (why.kind) {
    case "board":
      return why.words;
    case "take-unanswered":
      return CREW_GIVE_REFUSED.takeUnanswered;
    case "task-gone":
      return CREW_GIVE_REFUSED.taskGone;
    case "board-unwritable":
      return CREW_GIVE_REFUSED.boardUnwritable;
  }
}
