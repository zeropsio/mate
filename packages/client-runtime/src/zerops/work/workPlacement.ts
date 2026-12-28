/**
 * Where a conversation's work cards stand: at the end of the work, under the Mate's latest words
 * about it, so the person's step follows what the Mate said of it. A change's card stands at the
 * turn that last left it (opened, pushed or described its Draft): a later turn that works on it
 * again carries it down, talk about something else leaves it where it is. The card of work with no
 * Draft yet stands at the latest turn that was not the crew's to ask for: the work stays open there
 * until a Draft holds it or it is dropped, and what a crew has its Mate do is no work the person
 * asked for. A Draft's work began at the earliest turn that changed files after the latest turn
 * before it that left a Draft, from the latest task's opening on: its Worked time counts from
 * there, so a turn that worked on an earlier Draft is never counted to a later one. A setup change
 * is its turn's own proposal: its work is the turn its card stands at alone, and it ends no Draft's
 * earlier work.
 * Whether a card exists is HQ's to say; placing only says where.
 */

/** A turn as placing reads it. */
export interface PlacementTurn {
  readonly key: string;
  /** Its Mate changed files in it (the runtime's file-change items, every driver's). */
  readonly changedFiles: boolean;
  /** A task's brief opened it: that task's chapter begins here. */
  readonly opensTask: boolean;
  /** A crew asked for it, or told of its run: its report opened it, never the person. */
  readonly ofCrew: boolean;
  /** The keys from `turnChangesByDraft`, in the order the turn left the changes. */
  readonly left: ReadonlyArray<string>;
  /** The setup changes among them: zcp's group-recipe proposed them. */
  readonly setup: ReadonlyArray<string>;
}

export interface WorkPlacement {
  /** Each change's card's turn, by change, in the order the changes were first left. */
  readonly changes: ReadonlyMap<string, string>;
  /** The turn each change's work began, by change: where its Worked time counts from. */
  readonly began: ReadonlyMap<string, string>;
  /** The turn that holds the card of work with no Draft yet; null where only a crew asked. */
  readonly draftless: string | null;
}

export function placeWork(turns: ReadonlyArray<PlacementTurn>): WorkPlacement {
  const firstLeft = new Map<string, number>();
  const lastLeft = new Map<string, number>();
  const setup = new Set(turns.flatMap((turn) => turn.setup));
  turns.forEach((turn, index) => {
    for (const key of turn.left) {
      if (!firstLeft.has(key)) firstLeft.set(key, index);
      lastLeft.set(key, index);
    }
  });
  // The earliest turn that changed files in (after, to], from the latest task's opening in it; else `to`.
  const beganIn = (after: number, to: number) => {
    const opening = turns.findLastIndex((turn, index) => index <= to && turn.opensTask);
    const from = Math.max(after + 1, opening);
    for (let index = from; index <= to; index += 1)
      if (turns[index]?.changedFiles === true) return index;
    return to;
  };
  const changes = new Map<string, string>();
  const began = new Map<string, string>();
  for (const [key, first] of firstLeft) {
    changes.set(key, turns[lastLeft.get(key)!]!.key);
    if (setup.has(key)) {
      began.set(key, turns[lastLeft.get(key)!]!.key);
      continue;
    }
    // The latest turn before its first that left a Draft: the work up to it was that Draft's.
    const left = turns.findLastIndex(
      (turn, index) => index < first && turn.left.some((change) => !setup.has(change)),
    );
    began.set(key, turns[beganIn(left, first)]!.key);
  }
  return { changes, began, draftless: turns.findLast((turn) => !turn.ofCrew)?.key ?? null };
}
