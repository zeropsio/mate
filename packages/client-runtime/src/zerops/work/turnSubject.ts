/**
 * What a Mate's turn works on, and whether a Draft's Mate is at work on it: one answer for every
 * place a Draft is drawn (its card, its folded row, its side panel, its mark on the pill and the
 * Board), which holds its Accept while its Mate is at it, and of which a turn's head names its own
 * share.
 *
 * HQ learns of a revision only once the Mate pushes it: a Mate that reads its logs, retries a
 * refused hand-over or answers "Ask <Mate> to fix it" has pushed nothing yet, so HQ's standing alone
 * would offer Accept on what is still being worked on.
 */

import type { ConversationRow, RunDraft } from "@t3tools/contracts";

/**
 * Whether a conversation's run is at work, as its row says (the one answer every surface reads):
 * its Mate's turn runs, or what the turn started (helpers, background jobs) runs on after it, and
 * no Stop is in force; never while it waits on the person, is queued, paused for a usage limit,
 * failed or over. Absent where nothing says how it stands.
 */
export function conversationAtWork(state: ConversationRow["state"] | undefined): boolean {
  return state?.kind === "working" && state.stopping !== true;
}

/**
 * A Draft a turn names: its change's application, and its number there. Numbers are per
 * application: a Draft of another application, which a Mate moved between them may have worked on
 * under the same number, is never this one.
 */
export interface TurnDraft {
  readonly appId: string;
  readonly number: number;
}

/** Whether two named Drafts are one: the same application and number. */
export const sameDraft = (left: TurnDraft, right: TurnDraft) =>
  left.appId === right.appId && left.number === right.number;

/**
 * The Drafts a turn names, each once in the order they are named. Empty: no Draft is known, and
 * then none is named and no Draft's Mate is at work on it for its sake.
 */
export function turnSubject(named: Iterable<TurnDraft>): ReadonlyArray<TurnDraft> {
  const drafts: TurnDraft[] = [];
  for (const draft of named)
    if (!drafts.some((held) => sameDraft(held, draft)))
      drafts.push({ appId: draft.appId, number: draft.number });
  return drafts;
}

/**
 * Whether a conversation's runs go on, as its row says: at work (`conversationAtWork`), or queued,
 * its next message on its way or waiting on a session while what the runs started goes on. What
 * its Drafts' cards wait on: any edit it makes lands in the copy it holds.
 */
export function conversationRunsOn(state: ConversationRow["state"] | undefined): boolean {
  return state?.kind === "queued" || conversationAtWork(state);
}

/**
 * What a conversation whose runs go on (`conversationRunsOn`), wait on the person, or are paused for
 * a usage limit is known to work on now, the one answer every Draft's card reads and its turn at
 * work's head names its own share of: the Drafts its row says its runs at work are about
 * (`ConversationRowState.about`: aimed at, a retry or continuation of a run that was, a notice
 * about, steered into, a steer's turn gone into; a run waiting on an approval is still that run at
 * work, and an earlier run's build goes on through a pause). Nothing else names a Draft: a turn
 * about something else beside an open Draft leaves that Draft alone. None while its runs neither go
 * on, wait nor are paused.
 */
export function workingOn(state: ConversationRow["state"] | undefined): ReadonlyArray<TurnDraft> {
  const about =
    state?.kind === "waiting" || state?.kind === "paused"
      ? state.about
      : conversationRunsOn(state) && (state?.kind === "queued" || state?.kind === "working")
        ? state.about
        : undefined;
  return turnSubject(about ?? NO_DRAFTS);
}

const NO_DRAFTS: ReadonlyArray<RunDraft> = [];

/**
 * What the runs waiting out a usage limit's pause are about, whatever the row's state
 * (`ConversationRow.pause`): each its usage wake will resume, each message queued meanwhile. None
 * while it is not paused.
 */
export function pausedOn(pause: ConversationRow["pause"]): ReadonlyArray<TurnDraft> {
  return turnSubject(pause?.about ?? NO_DRAFTS);
}

/**
 * What a conversation does to its Mate's Drafts: those its runs are known to work on
 * (`workingOn`, or a crew's run in it), and those whose copy it holds (`held`: its copy stays bound
 * to their branch, so any edit its runs make lands there). `resumesAt` where a usage limit paused
 * it: `known` is then what the runs waiting the pause out are about, and it holds no copy.
 */
export interface ConversationWork {
  readonly known: ReadonlyArray<TurnDraft>;
  readonly held: ReadonlyArray<TurnDraft>;
  readonly resumesAt?: number | null | undefined;
}

/**
 * How a Draft's Mate is at work on it: `changing`, a conversation or crew of its Mate's is known to
 * work on it (its card says its Mate is changing it); `waits`, only a conversation holding its copy
 * goes on (its card says it waits while its Mate works, claiming no change); `resumesAt`, the run
 * known to work on it is paused for a usage limit until then (`null`: no time known), and its card
 * says it waits until its Mate resumes. Each holds its Accept; `null`, none.
 */
export type DraftWork = "changing" | "waits" | { readonly resumesAt: number | null };

export function draftAtWork(
  draft: TurnDraft,
  works: ReadonlyArray<ConversationWork>,
): DraftWork | null {
  const has = (drafts: ReadonlyArray<TurnDraft>) => drafts.some((held) => sameDraft(held, draft));
  if (works.some((work) => work.resumesAt === undefined && has(work.known))) return "changing";
  const paused = works.find((work) => work.resumesAt !== undefined && has(work.known));
  if (paused !== undefined) return { resumesAt: paused.resumesAt ?? null };
  return works.some((work) => has(work.held)) ? "waits" : null;
}
