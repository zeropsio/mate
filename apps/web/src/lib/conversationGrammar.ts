/**
 * The conversation grammar's decisions over what a conversation holds, each one pure: which
 * continuation's turn folds into the turn it continues, and which engine events say nothing to the
 * person. The timeline draws their answers (`MessagesTimeline.logic`).
 */

/** A turn as the fold reads it, in the conversation's order. */
export interface FoldTurn {
  readonly key: string;
  /** Nobody wrote to start it: its run is a wake that goes on with the turn before it. */
  readonly continues: boolean;
  /** It ended with words to the person. */
  readonly answered: boolean;
  readonly live: boolean;
}

/** What a chain of continuations draws: one turn, its latest answer, the rest as updates. */
export interface ContinuationFold {
  /** Turns whose answer folds into the chain's updates, in order. */
  readonly foldedAnswers: ReadonlyArray<string>;
  /** Continuations whose card draws nothing: the chain's first turn's card stands for them. */
  readonly droppedCards: ReadonlyArray<string>;
  /** The turn whose answer the updates stand in place of: the first folded one. */
  readonly updatesAt: string;
}

/**
 * The folds of a conversation's continuation chains: a turn and the wakes that go on with it read
 * as one turn whose latest answer shows, the answers before it folded into "N updates" where the
 * first of them stood. A continuation's card draws nothing, save one still at work. A chain with
 * one answer or none folds nothing.
 */
export function foldContinuations(turns: ReadonlyArray<FoldTurn>): ReadonlyArray<ContinuationFold> {
  const folds: ContinuationFold[] = [];
  let index = 0;
  while (index < turns.length) {
    let end = index + 1;
    while (end < turns.length && turns[end]!.continues) end += 1;
    const chain = turns.slice(index, end);
    index = end;
    if (chain.length < 2) continue;
    const answered = chain.filter((turn) => turn.answered);
    const latest = answered.at(-1);
    if (latest === undefined || answered.length < 2) continue;
    const foldedAnswers = answered.slice(0, -1).map((turn) => turn.key);
    folds.push({
      foldedAnswers,
      droppedCards: chain.slice(1).flatMap((turn) => (turn.live ? [] : [turn.key])),
      updatesAt: foldedAnswers[0]!,
    });
  }
  return folds;
}

/**
 * Who a message a panel sent stands for (`fromPanel`), as the panel wrote it at its head ("From
 * Mira in Automated Demo - Mira:"), and its words under that head; null where the panel named
 * no one, and the words whole.
 */
export function panelSenderOf(text: string): {
  readonly name: string | null;
  readonly words: string;
} {
  const head = /^From (.+?)(?: in [^\n]+?)?:[ \t]*\n/u.exec(text);
  if (head === null) return { name: null, words: text };
  return { name: head[1]!.trim(), words: text.slice(head[0].length).trimStart() };
}
