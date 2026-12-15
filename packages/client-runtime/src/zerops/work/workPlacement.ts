/**
 * Where a conversation's work cards stand: at the end of the work, under the Mate's latest words
 * about it, so the person's step follows what the Mate said of it. A change's card stands at the
 * newest turn that left it (opened, pushed or described its Draft) or worked on it: a later turn
 * that works on it again carries it down from its first second there, before it pushes anything,
 * and keeps it once it ends, pushed or not; talk about something else leaves it where it is. The
 * card of work with no Draft yet stands at the latest turn: the work stays open there until a
 * Draft holds it or it is dropped. A change's work began at the earliest turn that changed files
 * after the latest turn before it that left a change, from the latest task's opening on: its
 * Worked time counts from there, so a turn that worked on an earlier Draft is never counted to a
 * later one.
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
  /**
   * The changes it works on without leaving them, as `left` names them: the Drafts its head names
   * (`turnSubject`), and while its Mate is at work on it, each Draft it is at work on (`draftAtWork`).
   */
  readonly works: ReadonlyArray<string>;
}

export interface WorkPlacement {
  /** Each change's card's turn, by change, in the order the changes were first left. */
  readonly changes: ReadonlyMap<string, string>;
  /** The turn each change's work began, by change: where its Worked time counts from. */
  readonly began: ReadonlyMap<string, string>;
  /** The turn that holds the card of work with no Draft yet; null with no turns. */
  readonly draftless: string | null;
}

export function placeWork(turns: ReadonlyArray<PlacementTurn>): WorkPlacement {
  const firstLeft = new Map<string, number>();
  // The newest turn that left each change or worked on it once its card stood.
  const lastAt = new Map<string, number>();
  turns.forEach((turn, index) => {
    for (const key of turn.left) {
      if (!firstLeft.has(key)) firstLeft.set(key, index);
      lastAt.set(key, index);
    }
    for (const key of turn.works) if (firstLeft.has(key)) lastAt.set(key, index);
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
    // The latest turn before its first that left a change: the work up to it was that change's.
    const left = turns.findLastIndex((turn, index) => index < first && turn.left.length > 0);
    changes.set(key, turns[lastAt.get(key)!]!.key);
    began.set(key, turns[beganIn(left, first)]!.key);
  }
  return { changes, began, draftless: turns.at(-1)?.key ?? null };
}
