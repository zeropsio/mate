/**
 * The press that asks a conversation to show an ask's card, and the reveal it leaves for the list
 * to take (`askReveal.ts`). It stands apart from the list's side because Needs you presses it from
 * the first screen, whose script holds none of the conversation's code (`scripts/startupScript.ts`).
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { create } from "zustand";

import type { MessagesTimelineRow } from "../chat/timelineRows/row";

export interface AskRevealTarget {
  readonly askId: string;
  /**
   * Whether a conversation row holds the ask's card; the last row that does is the one shown. The
   * list hands the cards each row draws as its rows place them (`rowCardAnchors`).
   */
  readonly holds: (
    row: MessagesTimelineRow,
    anchorsOf: (row: MessagesTimelineRow) => ReadonlyArray<string>,
  ) => boolean;
  /**
   * The conversation that holds the card (`scopedThreadKey`), where the press opens it first: only
   * its list takes the reveal, once placed. Without one, the list shown takes it.
   */
  readonly conversation?: string | undefined;
  /** Where the card is when no turn of the conversation holds it: its work's sheet. */
  readonly elsewhere?: (() => void) | undefined;
  /** The conversation is known to hold the card (its Work row names it): it is read back to. */
  readonly known?: boolean | undefined;
  /**
   * The Draft whose card it is (`pressDraft`): in the conversation where a run of it left the Draft,
   * waiting there only while its own Work verdict is read; else in the conversation HQ's Work row of
   * it names (`useDraftHolder`), where that one opens; else its sheet, at once.
   */
  readonly draft?: { readonly appId: string; readonly number: number } | undefined;
  /**
   * The card is rung in the attention ink: it waits on the person, and the pointer over the
   * conversation's foot led here. Otherwise in the focus ring's.
   */
  readonly attention?: true | undefined;
}

export const useReveal = create<{ readonly target: AskRevealTarget | null }>()(() => ({
  target: null,
}));

/** How long a page of earlier turns asked for may take before the reveal says it did not come. */
export const EARLIER_PAGE_DEADLINE_MS = 20_000;

/** The reveals a list took up (`useAskReveal`): one no list took ends at its deadline. */
export const taken = new WeakSet<AskRevealTarget>();

/** The deadline of the newest press no list has taken up yet. */
let untaken: ReturnType<typeof setTimeout> | null = null;

/**
 * Asks the conversation to show an ask's card; a second press asks again. A press no list took up
 * within the deadline (its conversation never placed, or never opened) ends then, whatever is
 * drawn meanwhile; a list that took it keeps its own deadlines for the pages it reads.
 */
export function showAskInConversation(target: AskRevealTarget): void {
  const press = { ...target };
  useReveal.setState({ target: press });
  if (untaken !== null) clearTimeout(untaken);
  untaken = setTimeout(() => {
    untaken = null;
    if (useReveal.getState().target === press && !taken.has(press))
      useReveal.setState({ target: null });
  }, EARLIER_PAGE_DEADLINE_MS);
}

/** A proposal's conversation shows its card once it opens, read back to where it stands higher up. */
export function showProposalInConversation({
  environmentId,
  threadId,
  proposal,
}: {
  readonly environmentId?: string | undefined;
  readonly threadId?: string | undefined;
  readonly proposal?: { readonly id: string } | undefined;
}): void {
  if (environmentId === undefined || threadId === undefined || proposal === undefined) return;
  showAskInConversation({
    askId: proposal.id,
    holds: (row) => row.kind === "proposal" && row.operation.proposal?.id === proposal.id,
    conversation: scopedThreadKey(
      scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(threadId)),
    ),
    known: true,
  });
}
