/**
 * What a Mate's turn works on, and whether a Draft's Mate is at work on it: one answer for a turn's
 * head, which names its Drafts, and for every place a Draft is drawn (its card, its folded row, its
 * side panel, its mark on the pill and the Board), which holds its Accept while its Mate is at it.
 *
 * HQ learns of a revision only once the Mate pushes it: a Mate that reads its logs, retries a
 * refused hand-over or answers "Ask <Mate> to fix it" has pushed nothing yet, so HQ's standing alone
 * would offer Accept on what is still being worked on.
 */

import type { ConversationRow } from "@t3tools/contracts";

/**
 * Whether a conversation's run is at work, as its row says (the one answer every surface reads):
 * its Mate's turn runs, or what the turn started (helpers, background jobs) runs on after it, and
 * no Stop is in force; never while it waits on the person, is queued, paused for a usage limit,
 * failed or over. Absent where nothing says how it stands.
 */
export function conversationAtWork(state: ConversationRow["state"] | undefined): boolean {
  return state?.kind === "working" && state.stopping !== true;
}

/** A Draft a turn names, by its repository (HQ's name of it) and number. */
export interface TurnDraft {
  readonly repository: string;
  readonly number: number;
}

const sameDraft = (left: TurnDraft, right: TurnDraft) =>
  left.repository === right.repository && left.number === right.number;

/**
 * What a turn works on: the Draft its opener named (the person's message aimed at it from its card,
 * a fix asked of it from its card or its refusal, a notice about it), then each Draft its calls
 * named (handed over, or refused with its number), each once, in that order. Empty: not known.
 */
export function turnSubject(
  opener: TurnDraft | undefined,
  named: Iterable<TurnDraft>,
): ReadonlyArray<TurnDraft> {
  const drafts: TurnDraft[] = opener === undefined ? [] : [opener];
  for (const draft of named)
    if (!drafts.some((held) => sameDraft(held, draft)))
      drafts.push({ repository: draft.repository, number: draft.number });
  return drafts;
}

/**
 * A turn its Mate is at work on now (`conversationAtWork`): what it works on (`turnSubject`; empty: not known), and, where that is not
 * known, every Draft its conversation's turns named, where those Drafts' cards stand.
 */
export interface TurnAtWork {
  readonly subject: ReadonlyArray<TurnDraft>;
  readonly named: ReadonlyArray<TurnDraft>;
}

/**
 * Whether a Draft's Mate is at work on it: a turn of its Mate's works on it, or works on something
 * not known in the conversation where its card stands. A turn known to work on another Draft leaves
 * it alone. Its card then says its Mate is changing it, with no Accept, until the turn stops.
 */
export function draftAtWork(draft: TurnDraft, turns: ReadonlyArray<TurnAtWork>): boolean {
  return turns.some(({ subject, named }) =>
    subject.length === 0
      ? named.some((held) => sameDraft(held, draft))
      : subject.some((held) => sameDraft(held, draft)),
  );
}
