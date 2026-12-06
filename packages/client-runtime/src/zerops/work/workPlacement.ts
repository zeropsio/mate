/**
 * Where a conversation's work cards stand: one rule for a change's card and for the card of work
 * with no Draft yet, so nothing moves when the Draft opens. A card stands at the earliest turn that
 * changed files after the previous card's turn, up to the turn that left its change (work with no
 * Draft: up to the latest turn); where no turn in that span changed files, at the span's latest.
 * Whether a card exists is HQ's to say; a note written early can place a card a turn early, never
 * make one.
 */

/** A turn as placing reads it. */
export interface PlacementTurn {
  readonly key: string;
  /** Its Mate changed files in it (the runtime's file-change items, every driver's). */
  readonly changedFiles: boolean;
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
  // The earliest turn that changed files in (after, to]; else `to`.
  const anchorIn = (after: number, to: number) => {
    for (let index = after + 1; index <= to; index += 1)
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
