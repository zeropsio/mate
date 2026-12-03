/**
 * Work a Mate gives the crew it has, as a `crew-run` fence: a goal, written as a crew ask's
 * (`crewAsk.logic.ts`), that its card's press saves as the crew's brief and starts the crew on.
 * The crew's latest run names the card whose press started it (`CrewRun.ask`), so the card reads
 * what became of its press from the crew, never from the press (`crewRunCard`). Once that run
 * ends, the crew's report arrives in the card's conversation (`crewReportOf`).
 */
import type {
  CrewCommand,
  CrewRunDraftKey,
  CrewRunFrom,
  ExecutionEnvironmentCapabilities,
} from "@t3tools/contracts";
import type { MateOpenDraft } from "@t3tools/client-runtime/zerops/projectFlow";
import { CREW_REPORT_OPENER, isCrewReport } from "@t3tools/shared/userAsk";

import type { ChapterTask } from "../chat/chapterTask";
import { crewGoalTitleOf } from "../zerops/crew/CrewGoal.logic";
import { askKeyOf } from "./ask.logic";
import { crewAskDraftOf, crewAskGoalLead } from "./crewAsk.logic";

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
  /** The open Draft its fence names; none leaves it to the conversation's own (`crewRunDraftOf`). */
  readonly draft: CrewRunDraftKey | undefined;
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
  const draft = crewAskDraftOf(fields.draft);
  if (title === undefined || goal === undefined || draft === null) return null;
  return { key: askKeyOf(source.trim()), title, why: text(fields.why, LONGEST_TEXT), goal, draft };
}

/**
 * The Draft a card's run works in: the one its fence names, else the conversation's own — the
 * newest of the Mate's open Drafts its runs left (`changesLeftIn`, as `repo#number`) — so work the
 * conversation already holds in a Draft goes on there where the Mate forgot to name it; none
 * builds on main. `chosen`: the card chose it, and the person may build on main instead.
 */
export function crewRunDraftOf(
  named: CrewRunDraftKey | undefined,
  /** The Mate's open Drafts; `null` while HQ has not said them. */
  open: ReadonlyArray<MateOpenDraft> | null,
  left: ReadonlySet<string>,
): { readonly draft: CrewRunDraftKey | undefined; readonly chosen: boolean } {
  if (named !== undefined) return { draft: named, chosen: false };
  const own = [...left].findLast((key) =>
    open?.some((draft) => `${draft.repo}#${draft.number}` === key),
  );
  const draft = open?.find((open) => `${open.repo}#${open.number}` === own);
  return draft === undefined
    ? { draft: undefined, chosen: false }
    : { draft: { repo: draft.repo, number: draft.number }, chosen: true };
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
 * for a card standing in a taken Board task's chapter, that task, which the run's Mate then tells
 * HQ its progress on. Only a server that keeps the task (`crewRunTask`) is sent it: an older one
 * drops it, so the card says the run is for the task only there (`forTask`).
 */
export function crewRunFrom(
  conversationId: string,
  chapter: ChapterTask | null,
  capabilities: Pick<ExecutionEnvironmentCapabilities, "crewRunTask">,
): { readonly from: CrewRunFrom; readonly forTask: ChapterTask | null } {
  if (chapter === null || capabilities.crewRunTask !== true) {
    return { from: { conversationId }, forTask: null };
  }
  return { from: { conversationId, task: chapter.taskId }, forTask: chapter };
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
