/**
 * Where a conversation's work cards stand: at the end of the work, under the Mate's latest words
 * about it, so the person's step follows what the Mate said of it. A change's card stands at the
 * turn that last left it (opened, pushed or described its Draft): a later turn that works on it
 * again carries it down, talk about something else leaves it where it is. The card of work with no
 * Draft yet stands at the latest turn: the work stays open there until a Draft holds it or it is
 * dropped. A change's work began at the earliest turn that changed files after the previous
 * change's began, from the latest task's opening on: its Worked time counts from there.
 * A change more than one turn left has its card under a later version than its first (`again`).
 * Whether a card exists is HQ's to say; placing only says where.
 */

/** A turn as placing reads it. */
export interface PlacementTurn {
  readonly key: string;
  /** Its Mate changed files in it (the runtime's file-change items, every driver's). */
  readonly changedFiles: boolean;
  /** A task's brief opened it: that task's chapter begins here. */
  readonly opensTask: boolean;
  /** The changes it left, "repository#number", in the order it left them. */
  readonly left: ReadonlyArray<string>;
}

export interface WorkPlacement {
  /** Each change's card's turn, by change, in the order the changes were first left. */
  readonly changes: ReadonlyMap<string, string>;
  /** The turn each change's work began, by change: where its Worked time counts from. */
  readonly began: ReadonlyMap<string, string>;
  /** The turn that holds the card of work with no Draft yet; null with no turns. */
  readonly draftless: string | null;
  /** The changes an earlier turn left too: their card stands under a version after their first. */
  readonly again: ReadonlySet<string>;
}

export function placeWork(turns: ReadonlyArray<PlacementTurn>): WorkPlacement {
  const firstLeft = new Map<string, number>();
  const lastLeft = new Map<string, number>();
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
  let previous = -1;
  for (const [key, first] of firstLeft) {
    const start = beganIn(previous, first);
    changes.set(key, turns[lastLeft.get(key)!]!.key);
    began.set(key, turns[start]!.key);
    previous = Math.max(previous, start);
  }
  const again = new Set(
    [...firstLeft].filter(([key, first]) => lastLeft.get(key)! > first).map(([key]) => key),
  );
  return { changes, began, draftless: turns.at(-1)?.key ?? null, again };
}
