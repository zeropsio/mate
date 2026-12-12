/**
 * Work a Mate gives the crew it has, as a `crew-run` fence: a goal, written as a crew ask's
 * (`crewAsk.logic.ts`), that its card's press saves as the crew's brief and starts the crew on.
 * The crew's latest run names the card whose press started it (`CrewRun.ask`), so the card reads
 * what became of its press from the crew, never from the press (`crewRunCard`). Once that run
 * ends, the crew's report arrives in the card's conversation (`crewReportOf`).
 */
import type { CrewCommand, CrewRunFrom } from "@t3tools/contracts";
import {
  type CrewFenceBase,
  crewFenceBaseOf,
} from "@t3tools/client-runtime/zerops/crew/crewRunBase";
import { CREW_REPORT_OPENER, isCrewReport } from "@t3tools/shared/userAsk";

import type { ChapterTask } from "../chat/chapterTask";
import { crewGoalTitleOf } from "../zerops/crew/CrewGoal.logic";
import { askKeyOf } from "./ask.logic";
import { crewAskGoalLead } from "./crewAsk.logic";

const LONGEST_TITLE = 240;
const LONGEST_TEXT = 4000;

export interface CrewRunAsk {
  /** The ask's name in its conversation: the same fence is the same ask. */
  readonly key: string;
  /** A verb and its subject: "Run the crew on the entry count". */
  readonly title: string;
  readonly why: string | undefined;
  /** The crew's new brief: what it builds and why, then its binding decisions and when it is done. */
  readonly goal: string;
  /** What its run builds on, as the fence says it (`crewRunBase`). */
  readonly draft: CrewFenceBase;
  /** The crew its fence names, by the name the person sees; none leaves it to `crewRunCrewOf`. */
  readonly crew: string | undefined;
}

function text(value: unknown, longest: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed.slice(0, longest);
}

/** The work a `crew-run` fence gives the crew, or `null` for words that give it none. */
export function parseCrewRunAsk(source: string): CrewRunAsk | null {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const fields = raw as Record<string, unknown>;
  const title = text(
    typeof fields.title === "string" ? fields.title.replace(/\s+/gu, " ") : fields.title,
    LONGEST_TITLE,
  );
  const goal = text(fields.goal, LONGEST_TEXT);
  const draft = crewFenceBaseOf(fields.draft);
  if (title === undefined || goal === undefined || draft === null) return null;
  return {
    key: askKeyOf(source.trim()),
    title,
    why: text(fields.why, LONGEST_TEXT),
    goal,
    draft,
    crew: text(fields.crew, LONGEST_TITLE),
  };
}

/** The brief the press saves: titled, as the goal's editor titles one, by its first sentence. */
export function crewRunBrief(ask: Pick<CrewRunAsk, "goal">): {
  readonly title: string;
  readonly text: string;
} {
  return { title: crewGoalTitleOf(crewAskGoalLead(ask.goal)), text: `${ask.goal}\n` };
}

/**
 * Where Start says the run comes from: the card's conversation, which the run reports to, and,
 * for a card standing in a taken Board task's chapter, that task, so the Mate reports the run's
 * progress on it to HQ.
 */
export function crewRunFrom(
  conversationId: string,
  chapter: Pick<ChapterTask, "taskId"> | null,
  /** The conversation's item the card stands in (`WordsItemContext`), which it keeps in view. */
  item: string | null,
): CrewRunFrom {
  return {
    conversationId,
    ...(chapter === null ? {} : { task: chapter.taskId }),
    ...(item === null ? {} : { item }),
  };
}

/**
 * What Start tells the crew once its run is on: the goal, for its lead to plan. A run's start
 * wakes a lead only for the reviews and questions already waiting, so without it the crew's run
 * is on and nobody works.
 */
export function crewRunTell(ask: Pick<CrewRunAsk, "goal">): CrewCommand {
  return {
    _tag: "tell",
    text: `Plan and run the crew's new goal: ${crewRunBrief(ask).title}`,
    mentions: [],
  };
}

/**
 * The crew's report on a run the card started, as the conversation draws it: the crew's words
 * without their opener, or `null` for a message that is no report. The report is sent as a user
 * message (`CREW_REPORT_OPENER`), so without this it would read as the person's.
 */
export function crewReportOf(text: string): string | null {
  if (!isCrewReport(text)) return null;
  return text.trimStart().slice(CREW_REPORT_OPENER.length).trim();
}
