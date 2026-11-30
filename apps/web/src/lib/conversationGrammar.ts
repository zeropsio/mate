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
  /** Every turn of the chain, in order: its first turn's line says what the whole chain took. */
  readonly chain: ReadonlyArray<string>;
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
      chain: chain.map((turn) => turn.key),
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

/** An engine event as the conversation meets it: what the person reads of it, if anything. */
export type EngineEvent =
  | { readonly kind: "compacted" }
  | { readonly kind: "session-rotated" }
  | { readonly kind: "agent-switched" }
  | { readonly kind: "history-cut" }
  | { readonly kind: "imported" }
  | { readonly kind: "crew-seam"; readonly seam: string };

/**
 * Whether an engine event says nothing to the person and draws nothing: the engine condensing its
 * context and a session starting afresh are its housekeeping. Another agent taking over, earlier
 * turns from elsewhere and the crew's own seams are facts the person reads.
 */
export function drawsNothing(event: EngineEvent): boolean {
  switch (event.kind) {
    case "compacted":
    case "session-rotated":
      return true;
    case "crew-seam":
      // A crewmate's conversation going on in a new session is the engine's rotation by another name.
      return event.seam === "stint";
    default:
      return false;
  }
}

/**
 * Runs of the same failure one after another, nothing between them: the first of each run stands,
 * saying how many times it happened; the rest draw nothing. `null` is anything that is not a
 * failure, which ends a run.
 */
export function foldRepeatedFailures(
  failures: ReadonlyArray<string | null>,
): ReadonlyArray<{ readonly index: number; readonly times: number; readonly last: number }> {
  const runs: Array<{ index: number; times: number; last: number }> = [];
  for (const [index, words] of failures.entries()) {
    const open = runs.at(-1);
    if (
      words !== null &&
      open !== undefined &&
      open.last === index - 1 &&
      failures[open.index] === words
    ) {
      open.times += 1;
      open.last = index;
    } else if (words !== null) {
      runs.push({ index, times: 1, last: index });
    }
  }
  return runs.filter((run) => run.times > 1);
}

/** What became of a question a Mate asked with its question tool, as its run's records say. */
export type AskedQuestionStanding =
  | { readonly kind: "waiting" }
  | { readonly kind: "answered"; readonly answer: string; readonly by: string | null }
  | { readonly kind: "asked-again" }
  | { readonly kind: "unanswered" };

/**
 * Where the question asked at `at` stands among its run's records, in order: answered once its
 * request resolves with words; asked again when the same question is asked after it; waiting while
 * the run goes on; else its run ended with nobody answering.
 */
export function askedQuestionStanding(
  records: ReadonlyArray<{
    readonly requestId?: string | undefined;
    readonly question?: string | undefined;
    readonly answer?: string | undefined;
  }>,
  at: number,
  live: boolean,
): AskedQuestionStanding {
  const asked = records[at];
  if (asked === undefined) return { kind: "unanswered" };
  const later = records.slice(at + 1);
  const answered = later.find(
    (record) =>
      record.requestId !== undefined &&
      record.requestId === asked.requestId &&
      record.answer !== undefined,
  );
  if (answered?.answer !== undefined)
    return { kind: "answered", answer: answered.answer, by: null };
  if (later.some((record) => record.question !== undefined && record.question === asked.question))
    return { kind: "asked-again" };
  return live ? { kind: "waiting" } : { kind: "unanswered" };
}
