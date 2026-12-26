/**
 * The schedules a conversation proposes and which of them the person set aside: one reading for the
 * card in the conversation and for the Mate, which tells HQ what still waits.
 *
 * Pure: no I/O.
 */
import { agentCard, type ScheduleAsk } from "./agentCards.ts";

const FENCE = /```schedule-ask[^\n]*\n([\s\S]*?)```/gu;

/** The schedules an agent's message proposes, a card that does not read left out. */
export const scheduleAsksIn = (text: string): ReadonlyArray<ScheduleAsk> =>
  [...text.matchAll(FENCE)].flatMap((match) => agentCard("schedule-ask", match[1] ?? "") ?? []);

/** What the Mate is told of a Not now: the schedule it proposed, by its name. */
export function scheduleAskNotNowWords(ask: Pick<ScheduleAsk, "name">): string {
  return `${SCHEDULE_NOT_NOW}${ask.name}”.`;
}

/** How every Not now opens. */
export const SCHEDULE_NOT_NOW = "Not now: no schedule for “";

/** The proposals of a conversation as read so far. */
export interface ScheduleAsksRead<Ask> {
  /** Those the person did not set aside, the oldest first; the same name asked again stands once. */
  readonly open: ReadonlyArray<Ask>;
  /** The keys of those they did. */
  readonly setAside: ReadonlyArray<string>;
}

type Named = Pick<ScheduleAsk, "key" | "name">;

/** After an agent's message that proposes `asks`. */
export const withScheduleAsks = <Ask extends Named>(
  { open, setAside }: ScheduleAsksRead<Ask>,
  asks: ReadonlyArray<Ask>,
): ScheduleAsksRead<Ask> => ({
  open: [
    ...open.filter((held) => !asks.some((ask) => ask.name === held.name)),
    ...asks.filter((ask) => !setAside.includes(ask.key)),
  ],
  setAside,
});

/**
 * After a person's message: one that opens with the words the card sends sets that ask aside, and
 * writing about anything else keeps every ask open.
 */
export function withPersonsWords<Ask extends Named>(
  read: ScheduleAsksRead<Ask>,
  text: string,
): ScheduleAsksRead<Ask> {
  const first = text.trim().split("\n", 1)[0];
  const refused = read.open.filter((ask) => scheduleAskNotNowWords(ask) === first);
  if (refused.length === 0) return read;
  return {
    open: read.open.filter((ask) => !refused.includes(ask)),
    setAside: [...read.setAside, ...refused.map((ask) => ask.key)],
  };
}
