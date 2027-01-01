/**
 * crewRefusedStart — a start the Mate's crews refused, kept until the Mate's next turn hears it.
 *
 * A refusal answers the press, so it stands only on the screen of the person who pressed: asked why
 * the crew does not work, the Mate would answer that nothing holds it. The next turn of the
 * conversation the press came from hears each refused start once, beside the crews' open runs
 * (`OpenCrewRuns`); a start of that crew that takes, before that turn, is the end of it.
 *
 * Kept in memory: after a restart the person's screen no longer says it either, and the card offers
 * its start as before.
 *
 * @module crewRefusedStart
 */
import { crewRefusalSentence } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, CrewCommandError, CrewRunFrom } from "@t3tools/contracts";

/** Where the start among these presses came from; `undefined` with no start, or none from a chat. */
export const startGivenIn = (presses: ReadonlyArray<CrewCommand>): CrewRunFrom | undefined => {
  for (const press of presses) {
    const start = press._tag === "apply" ? press.start : press._tag === "start" ? press : undefined;
    if (start?.from !== undefined) return start.from;
  }
  return undefined;
};

/** What the Mate hears of one: what only the person's screen says, and what the Mate does with it. */
const refusedStartLine = (crew: string | null, why: string, taken: boolean): string =>
  // A Take's task is the Mate's own from there, and its card tells the person.
  taken
    ? `The task given to ${crew === null ? "a crew" : `the crew "${crew}"`} here was not taken by it, which the task's card says: ${why} Do the task yourself.`
    : `The start of ${crew === null ? "a crew" : `the crew "${crew}"`} given here was refused, which only the person's screen says: ${why} Tell them so, clear what you can yourself, then draw its card again with crew_card.`;

export interface RefusedStarts {
  /**
   * A start from `from` ended: refused, or under way (`null`), which ends an earlier refusal of its
   * crew. `taken`: HQ gave it a taken task, which is the Mate's own once the crew refuses.
   */
  readonly ended: (
    from: CrewRunFrom,
    crew: string | null,
    refused: Pick<CrewCommandError, "reason" | "detail"> | null,
    taken?: boolean,
  ) => void;
  /** The refused starts a conversation has not heard of, a line each; heard once. */
  readonly take: (conversationId: string) => ReadonlyArray<string>;
}

export const makeRefusedStarts = (): RefusedStarts => {
  const unheard = new Map<string, Map<string | null, string>>();
  return {
    ended: ({ conversationId }, crew, refused, taken = false) => {
      const here = unheard.get(conversationId) ?? new Map<string | null, string>();
      if (refused === null) here.delete(crew);
      else {
        const why = crewRefusalSentence(refused.reason, refused.detail);
        here.set(crew, refusedStartLine(crew, why, taken));
      }
      unheard.set(conversationId, here);
    },
    take: (conversationId) => {
      const here = [...(unheard.get(conversationId)?.values() ?? [])];
      unheard.delete(conversationId);
      return here;
    },
  };
};
