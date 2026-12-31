/**
 * Work a Mate gives the crew it has, as a `crew-run` fence: a goal, written as a crew ask's
 * (`crewAsk.logic.ts`), that its card's press saves as the crew's brief and starts the crew on.
 * The crew's latest run names the card whose press started it (`CrewRun.ask`), so the card reads
 * what became of its press from the crew, never from the press (`crewRunCard`). Once that run
 * ends, the crew's report arrives in the card's conversation (`crewReportOf`).
 */
import type { CrewCommand, CrewRunFrom, CrewSnapshot } from "@t3tools/contracts";
import { agentCard, askKeyOf, type CrewRunAsk } from "@t3tools/shared/agentCards";
import { CREW_REPORT_OPENER, isCrewReport } from "@t3tools/shared/userAsk";

import { crewGoalTitleOf } from "../zerops/crew/CrewGoal.logic";
import { crewAskGoalLead } from "./crewAsk.logic";
import type { CrewReportEnd } from "./crewReport.logic";

/**
 * The crew a task's card is for, as the conversation tells its cards apart: the name its fence
 * gives (a crew ask's own crew, a crew run's crew), in any case; `""` for one that names none.
 */
export const crewCardCrew = (name: string | undefined): string => (name ?? "").trim().toLowerCase();

/**
 * A task's card, told apart from every other: the text of its fence (`askKeyOf`) and the
 * conversation's item it stands in. The Mate may propose the same crew for the same goal again, in
 * the same words: that is a card of its own, which no run of the first one holds. A card outside a
 * conversation's timeline (`item` `null`) has its text alone.
 */
export const crewCardKeyAt = (text: string, item: string | null): string =>
  item === null ? text : `${text}.${item}`;

/** A crew as the key of a card reads it: what of it names the card pressed, and where it stood. */
type CrewKeyChoice = {
  readonly snapshot: Pick<
    CrewSnapshot,
    "crew" | "run" | "starting" | "upNext" | "missedTurn"
  > | null;
};

/**
 * The key a card is known by. A card pressed before cards had their place in their key left its
 * text alone on its crew: the one card that crew's press names by its item keeps that key, and so
 * does a card of that text where nothing says which one was pressed and no report ended it on
 * another (`reported`). Every other card of the same text has its own.
 */
export function crewCardKeyOf(
  card: { readonly text: string; readonly item: string | null },
  crews: ReadonlyArray<CrewKeyChoice>,
  /** An end report in the conversation names the text alone (`crewRunEndsOf`). */
  reported: boolean,
): string {
  const { text, item } = card;
  const own = crewCardKeyAt(text, item);
  const pressedHere = crews.some(({ snapshot }) => {
    if (snapshot === null) return false;
    const presses = [snapshot.run, snapshot.upNext, snapshot.missedTurn].filter(
      (press) => press?.ask === text,
    );
    const items = presses.flatMap((press) => press?.from?.item ?? []);
    if (items.length > 0) return item !== null && items.includes(item);
    return (
      !reported &&
      (presses.length > 0 || snapshot.starting?.ask === text || snapshot.crew?.ask === text)
    );
  });
  return pressedHere ? text : own;
}

/** A crew fence in the Mate's words: `ChatMarkdown` draws each whole one as a task's card. */
const CREW_FENCES = /^[ \t]*```[ \t]*crew-(ask|run)\b[^\n]*\n([\s\S]*?)^[ \t]*```/gmu;

const NO_CREWS: ReadonlyArray<string> = [];

/** The texts (`askKeyOf`) of the task's cards one of the Mate's answers holds, in its order. */
export function crewCardTexts(text: string): ReadonlyArray<string> {
  if (!text.includes("crew-")) return NO_CREWS;
  return [...text.matchAll(CREW_FENCES)].map(([, , source = ""]) => askKeyOf(source.trim()));
}

/**
 * The crews (`crewCardCrew`) of the task's cards one of the Mate's answers holds, in its order.
 * The newest answer holding a card for a crew holds its live one: an earlier card for that crew is
 * the same proposal drawn again, and once nobody started it, it offers nothing
 * (`crewTaskCardHold`). Words still being written hold no card.
 */
export function crewCardCrews(text: string): ReadonlyArray<string> {
  if (!text.includes("crew-")) return NO_CREWS;
  const crews: string[] = [];
  for (const [, kind, source = ""] of text.matchAll(CREW_FENCES)) {
    if (kind === "ask") {
      const ask = agentCard("crew-ask", source);
      if (ask !== null) crews.push(crewCardCrew(ask.name));
    } else {
      const run = agentCard("crew-run", source);
      if (run !== null) crews.push(crewCardCrew(run.crew));
    }
  }
  return crews.length === 0 ? NO_CREWS : crews;
}

/** The answers holding a card for each crew, by the conversation's order of answers: its newest last. */
export function crewCardAnswers(
  answers: Iterable<{ readonly id: string; readonly crews: ReadonlyArray<string> }>,
): ReadonlyMap<string, ReadonlyArray<string>> {
  const held = new Map<string, string[]>();
  for (const { id, crews } of answers)
    for (const crew of new Set(crews)) held.set(crew, [...(held.get(crew) ?? []), id]);
  return held;
}

/**
 * A card was proposed again: a later answer in its conversation holds a card for its crew. A card
 * outside a conversation's timeline (`item` `null`) never is, nor one whose own answer is not among
 * them yet: its Mate is still writing it, so it is the newest.
 */
export function crewCardProposedAgain(
  held: ReadonlyMap<string, ReadonlyArray<string>>,
  card: { readonly crew: string; readonly item: string | null },
): boolean {
  const answers = held.get(card.crew) ?? NO_CREWS;
  return card.item !== null && answers.includes(card.item) && answers.at(-1) !== card.item;
}

/**
 * Whether a card's room stands in its place (`CrewCardRoom`): on a fresh open, while its crew is
 * `unread`. A card once drawn (`stood`) stays drawn, and a run its report says left nothing needs no
 * crew read; what a stopped one left for the reader, only its crew says.
 */
export const crewCardInRoom = (card: {
  readonly unread: boolean | undefined;
  readonly stood: boolean;
  readonly end: Pick<CrewReportEnd, "tone"> | null;
}): boolean =>
  card.unread === true && !card.stood && (card.end === null || card.end.tone === "stopped");

/** The brief the press saves: titled, as the goal's editor titles one, by its first sentence. */
export function crewRunBrief(ask: Pick<CrewRunAsk, "goal">): {
  readonly title: string;
  readonly text: string;
} {
  return { title: crewGoalTitleOf(crewAskGoalLead(ask.goal)), text: `${ask.goal}\n` };
}

/**
 * Where Start says the run comes from: the card's conversation, which the run reports to, and the
 * Board task it is for (`useCrewCardTask`), so the Mate reports the run's progress on it to HQ.
 */
export function crewRunFrom(
  conversationId: string,
  task: string | null,
  /** The conversation's item the card stands in (`WordsItemContext`), which it keeps in view. */
  item: string | null,
): CrewRunFrom {
  return {
    conversationId,
    ...(task === null ? {} : { task }),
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
