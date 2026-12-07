/**
 * Where a conversation's work cards stand: one rule for a change's card and for the card of work
 * with no Draft yet, so nothing moves when the Draft opens. A card stands at the earliest turn that
 * changed files after the previous card's turn, from the latest task's opening on, up to the turn
 * that left its change (work with no Draft: up to the latest turn); where no turn in that span
 * changed files, at the span's latest. A task's work begins in its own turns: a Mate back on
 * earlier work before it took the task never holds the task's card.
 * Whether a card exists is HQ's to say; a note written early can place a card a turn early, never
 * make one.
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
  /** The turn that holds the card of work with no Draft yet; null with no turns. */
  readonly draftless: string | null;
}

export function placeWork(turns: ReadonlyArray<PlacementTurn>): WorkPlacement {
  const firstLeft = new Map<string, number>();
  turns.forEach((turn, index) => {
    for (const key of turn.left) if (!firstLeft.has(key)) firstLeft.set(key, index);
  });
  // The earliest turn that changed files in (after, to], from the latest task's opening in it; else `to`.
  const anchorIn = (after: number, to: number) => {
    const opening = turns.findLastIndex((turn, index) => index <= to && turn.opensTask);
    const from = Math.max(after + 1, opening);
    for (let index = from; index <= to; index += 1)
      if (turns[index]?.changedFiles === true) return index;
    return to;
  };
  const changes = new Map<string, string>();
  let previous = -1;
  for (const [key, left] of firstLeft) {
    const at = anchorIn(previous, left);
    changes.set(key, turns[at]!.key);
    previous = Math.max(previous, at);
  }
  const last = turns.length - 1;
  return { changes, draftless: last < 0 ? null : turns[anchorIn(previous, last)]!.key };
}
