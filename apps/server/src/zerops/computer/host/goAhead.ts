// @effect-diagnostics globalDate:off
/**
 * The person's word that the Mate may click and type while they use this computer, as this program
 * holds it for the hands (`connector/app-hands.swift`), which alone go by it. The Mate's server hands
 * it on once it found it in what the person said, and says it again while what it was given for lasts;
 * here it ends by itself when nobody does. It counts from when the person said it: nothing said before
 * their last Stop, or before this program started, brings anything back.
 *
 * @module computer/host/goAhead
 */

import type { HandsAsked } from "../wire.ts";

const MOST_SECONDS = 120;
/** Whose a word is that was pressed on the page, for every conversation. */
const ALL = "";

export const makeGoAhead = (now: () => number = Date.now) => {
  const held = new Map<string, { readonly who: string; readonly until: number }>();
  /** Those the Mate ended: one of its words still on its way brings none back. */
  const over = new Set<string>();
  /** How often a word of each conversation ended: a command that runs then clicks no more. */
  const ended = new Map<string, number>();
  let endedAt = now();
  const drop = (id: string): void => {
    const one = held.get(id);
    if (one === undefined) return;
    held.delete(id);
    ended.set(one.who, (ended.get(one.who) ?? 0) + 1);
  };
  const dropAll = (): void => {
    for (const id of held.keys()) drop(id);
  };
  return {
    /** Whether it holds after this. */
    asked: ({ id, seconds, ago, conversation = ALL }: HandsAsked): boolean => {
      // Anything but a plain number of either is no word of theirs.
      if (seconds === 0) over.add(id);
      const holds = seconds > 0 && ago >= 0 && now() - ago > endedAt && !over.has(id);
      if (holds) {
        const until = now() + Math.min(seconds, MOST_SECONDS) * 1_000;
        held.set(id, { who: conversation, until });
      } else drop(id);
      return holds;
    },
    /** How often a word that let this conversation was ended. */
    ends: (conversation: string): number =>
      (ended.get(ALL) ?? 0) + (conversation === ALL ? 0 : (ended.get(conversation) ?? 0)),
    /** All of it, as the hands take it. */
    table: () => ({
      yes: [...held.values()]
        .map(({ who, until }) => ({ ...(who === ALL ? {} : { who }), ms: until - now() }))
        .filter(({ ms }) => ms > 0),
      ended: Object.fromEntries(ended),
    }),
    /** The Mate is out of reach, so its word of the end is too: it says again what still holds. */
    away: dropAll,
    /** The person's Stop, or their no to apps: every one ends, also one still on its way. */
    end: (): void => {
      dropAll();
      endedAt = now();
    },
  };
};
export type GoAhead = ReturnType<typeof makeGoAhead>;
