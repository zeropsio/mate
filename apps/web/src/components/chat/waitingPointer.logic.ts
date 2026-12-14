/**
 * The pointer over the conversation's foot (`WaitingPointer`): the vault values this conversation
 * asked the reader for and still waits on, in the conversation's order, top to bottom. Only a value
 * asked on a card counts (the Mate's own vault, a shared or a service's vault, a secret for stage
 * or production); every other ask and every Draft stay with their cards and Needs you. It derives
 * no wait of its own: an ask waits while the engine records it open, which is also what makes the
 * conversation's row wait on "vault" (`rowStateOf`). An ask is this conversation's wherever its
 * card stands, so one in turns not read yet leads the list.
 */
import {
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { oneOrMany } from "@t3tools/shared/listWords";

import { vaultAskAnchor, vaultAskLabel } from "../zerops/vault/vaultRequest.logic";
import { rowCardAnchors } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";

/** A card the conversation's read turns draw that may wait (`rowCardAnchors`). */
export interface DrawnCard {
  readonly anchor: string;
}

/** The cards the rows draw, top to bottom: what the pointer orders by and finds a card in. */
export function drawnCards(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlyArray<DrawnCard> {
  return rows.flatMap((row) => rowCardAnchors(row).map((anchor) => ({ anchor })));
}

/** One card that waits on the reader, as the pointer names it and a press finds it. */
export interface PointedCard {
  readonly key: string;
  /** The card's own short title. */
  readonly title: string;
  /** The card as a reveal finds it in its row (`data-ask-id`). */
  readonly askId: string;
  /** The row's card that holds it (`rowCardAnchors`). */
  readonly anchor: string;
}

/** A value asked in this conversation and still open, and when it was asked. */
interface VaultWait extends PointedCard {
  readonly at: string;
}

/** An ask the engine records as asked and not answered, put off or closed since. */
const stillOpen = (state: string): boolean => state === "open";

/** The vault values the engine keeps asked in this conversation, each with its card's title. */
export function openVaultAsks(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
): ReadonlyArray<VaultWait> {
  return activities.flatMap((activity): ReadonlyArray<VaultWait> => {
    if (activity.kind !== VAULT_ASK_ACTIVITY_KIND) return [];
    const ask = activity.payload as VaultAskActivityPayload;
    if (!stillOpen(ask.state)) return [];
    return [
      {
        key: ask.requestId,
        title: `Add ${vaultAskLabel(ask)}`,
        askId: ask.requestId,
        anchor: vaultAskAnchor(ask),
        at: activity.createdAt,
      },
    ];
  });
}

/**
 * The values that wait on the reader here, top to bottom as the read turns draw their cards; one
 * whose card the read turns do not draw stands above them all, the oldest first.
 */
export function waitingPointer(input: {
  readonly asks: ReadonlyArray<VaultWait>;
  readonly drawn: ReadonlyArray<DrawnCard>;
}): ReadonlyArray<PointedCard> {
  const at = new Map<string, number>();
  input.drawn.forEach(({ anchor }, index) => {
    if (!at.has(anchor)) at.set(anchor, index);
  });
  const seen = new Set<string>();
  return input.asks
    .map((ask) => ({ ask, index: at.get(ask.anchor) ?? -1 }))
    .toSorted((a, b) => a.index - b.index || a.ask.at.localeCompare(b.ask.at))
    .flatMap(({ ask }) => {
      if (seen.has(ask.key)) return [];
      seen.add(ask.key);
      return [{ key: ask.key, title: ask.title, askId: ask.askId, anchor: ask.anchor }];
    });
}

/** The pointer's words: the one value's title, or how many wait. */
export const WAITING_POINTER_WORDS = {
  count: (count: number) => `${String(count)} vault values wait`,
  label: (count: number) =>
    oneOrMany(count, "Go to the vault value that waits", "Go to the next vault value that waits"),
  next: (title: string) => `Next: ${title}`,
} as const;
