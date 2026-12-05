/** Crew header presentation and the local presses it renders. */
import {
  CREW_BOARD_TASK_UNREAD,
  CREW_BRIEF_EMPTY_WORD,
  CREW_BUILDS_ON_MAIN,
  crewBriefPlainText,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewAccess, CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import type { CrewDetailedStanding } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { CrewRun, CrewSummary } from "@t3tools/contracts";
import { CREW_BRIEF_TEMPLATE } from "@t3tools/shared/crewTemplates";

import type { CrewDraftLine } from "../../ask/crewAsk.logic";

type CrewModePress = NonNullable<CrewDetailedStanding["mode"]["press"]>;
export type CrewModePressKind = CrewModePress["kind"];

export interface CrewModeLine {
  readonly words: string;
  readonly progress: string | null;
  readonly limits: string;
  readonly press: CrewModePress | null;
}

export function crewHeadMode(standing: CrewDetailedStanding): CrewModeLine {
  return {
    ...standing.mode,
    progress: standing.progress?.words ?? null,
    limits: standing.limits.words,
  };
}

/** Where the crew builds, on the head's one line for it, and the Board task its run is for. */
export interface CrewWhereLine {
  readonly words: string;
  /** The Board task the run that is on is for, by its title in quotes; `null` for none. */
  readonly task: string | null;
}

/**
 * The head's where line, in every state with a crew so the head never changes height: the Draft
 * the run that is on works in, or where the next run would build, as the crew card says it
 * (`crewDraftLine`), else on main; and, while its run is for one, the Board task — by its title,
 * or as its Board task while the Board is unread.
 */
export function crewWhereLine(
  draft: CrewDraftLine | null,
  task: { readonly title: string | null } | null,
): CrewWhereLine {
  return {
    words: draft?.words ?? CREW_BUILDS_ON_MAIN,
    task: task === null ? null : task.title === null ? CREW_BOARD_TASK_UNREAD : `“${task.title}”`,
  };
}

/**
 * What the mode line's press meets for this viewer, by what it sends: *Stop*
 * is every member's — a runaway crew on somebody's account never waits for
 * them — while *Keep going…* and *Try again* resume the run and *Let it work
 * on its own…* starts one, each reaching the whole crew.
 */
export function crewModePressLock(
  kind: CrewModePressKind,
  run: Pick<CrewRun, "id"> | null,
  access: Pick<CrewAccess, "command" | "crew">,
): CrewLock | null {
  switch (kind) {
    case "stop":
      return run === null ? access.crew : access.command({ _tag: "stop", runId: run.id });
    case "keepGoing":
    case "tryAgain":
      return run === null ? access.crew : access.command({ _tag: "resume", runId: run.id });
    case "letItWork":
      return access.crew;
  }
}

interface CrewGoalTitle {
  /** The goal's title, or the question it answers while it has none. */
  readonly title: string;
  readonly placeholder: boolean;
  /** Its first lines, on hover; `null` while there are none worth reading. */
  readonly hover: string | null;
}

const TEMPLATE_TITLE = "New brief";
const TEMPLATE_OPENING = crewBriefPlainText(CREW_BRIEF_TEMPLATE).split("\n")[0];

/** The head's title: the goal's own, never the template's placeholder. */
export function crewGoalTitle(
  crew: Pick<CrewSummary, "briefTitle" | "briefExcerpt">,
): CrewGoalTitle {
  const plain = crewBriefPlainText(crew.briefExcerpt);
  const hover = plain === "" || plain.split("\n")[0] === TEMPLATE_OPENING ? null : plain;
  const title = crew.briefTitle.trim();
  return title === "" || title === TEMPLATE_TITLE
    ? { title: CREW_BRIEF_EMPTY_WORD, placeholder: true, hover }
    : { title, placeholder: false, hover };
}
