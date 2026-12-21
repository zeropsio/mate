/**
 * Why *Give it a task* gave nothing, as the crew's failure line says it: the source's own words
 * where it answered, else what stood in the way. Never nothing.
 *
 * Pure: no I/O.
 */
import {
  CREW_GIVE_REFUSED,
  crewNamingTheMate,
  crewRefusalSentence,
} from "@t3tools/client-runtime/zerops/crew/phrases";

import type { CrewGiveRefusal } from "../../../zerops/crew/useCrewGive";
import { crewPressFailedWords } from "../../../zerops/crew/useCrewCommand";

export function crewGiveRefusalWords(why: CrewGiveRefusal, mateName: string): string {
  switch (why.kind) {
    case "board":
      return why.words;
    case "unanswered":
      return CREW_GIVE_REFUSED.unanswered;
    case "take-unanswered":
      return CREW_GIVE_REFUSED.takeUnanswered;
    case "crew":
      return crewNamingTheMate(crewPressFailedWords(why.failure), mateName);
    case "task-gone":
      return CREW_GIVE_REFUSED.taskGone;
    case "board-unwritable":
      return CREW_GIVE_REFUSED.boardUnwritable;
    case "no-main":
      return CREW_GIVE_REFUSED.noMain(mateName);
    case "home-unreadable":
      return crewRefusalSentence("invalid-definition", null);
  }
}
