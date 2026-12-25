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

import { vaultAskAnchor, vaultAskName, vaultAskTitle } from "../zerops/vault/vaultRequest.logic";
import { rowCardAnchors } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";

/** A card the conversation's read turns draw that may wait (`rowCardAnchors`). */
export interface DrawnCard {
  readonly anchor: string;
  /** The row that draws it, by its id: the list's key of it. */
  readonly row: string;
}

/** The cards the rows draw, top to bottom: what the pointer orders by and finds a card in. */
export function drawnCards(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlyArray<DrawnCard> {
  return rows.flatMap((row) => rowCardAnchors(row).map((anchor) => ({ anchor, row: row.id })));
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

/** A card the pointer lists: where the read turns draw it, `null` in turns not read yet. */
export interface WaitingCard extends PointedCard {
  readonly row: string | null;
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
        title: vaultAskTitle(vaultAskName(ask)),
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
}): ReadonlyArray<WaitingCard> {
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
      const row = input.drawn[at.get(ask.anchor) ?? -1]?.row ?? null;
      return [{ key: ask.key, title: ask.title, askId: ask.askId, anchor: ask.anchor, row }];
    });
}

/** The card a press goes to: the one after the card the last press went to, else the first. */
export function nextWaitingCard<Card extends { readonly key: string }>(
  cards: ReadonlyArray<Card>,
  went: string | null,
): Card | undefined {
  const after = went === null ? -1 : cards.findIndex(({ key }) => key === went);
  return cards[(after + 1) % Math.max(1, cards.length)];
}

/**
 * Where a card stands against the conversation's view, as its element was last seen crossing it:
 * `whole` with all of it in view, `here` with a part of it.
 */
export type CardSide = "above" | "below" | "here" | "whole";

/** Which way the pointer's arrow points: to the card, or none where that is not known. */
export type PointerWay = "up" | "down" | null;

/**
 * Which way the card the pointer leads to lies. A card the list holds says it as it crosses the
 * view (`seen`); in view it stands above the pointer, which stands at the conversation's foot, so
 * the arrow points up. A card the list does not hold lies by its row against the rows the list
 * holds (`rendered`, by index); one in turns not read yet lies above them all; one the list is
 * about to draw keeps the way the arrow pointed. Where none of that is known, no arrow: never one
 * pointing away from the card.
 */
export function pointerWay(input: {
  readonly seen: CardSide | null;
  /** The card's row's index in the list; `null` for a card in turns not read yet. */
  readonly index: number | null | undefined;
  /** The rows the list holds, by index; `null` before it says. */
  readonly rendered: { readonly start: number; readonly end: number } | null;
  readonly last: PointerWay;
}): PointerWay {
  const { seen, index, rendered, last } = input;
  if (seen === "above") return "up";
  if (seen === "below") return "down";
  if (seen === "here" || seen === "whole") return "up";
  if (index === null) return "up";
  if (index === undefined || rendered === null) return null;
  if (index < rendered.start) return "up";
  if (index > rendered.end) return "down";
  return last;
}

/**
 * Whether the pointer stands: while a value waits, except where the one that waits has its whole
 * card in view, which a pointer beside it would only say again. Several keep it: it counts them.
 */
export function pointerStands(count: number, seen: CardSide | null): boolean {
  return count > 1 || (count === 1 && seen !== "whole");
}

/** The pointer's words: the one value's title, or how many wait. */
export const WAITING_POINTER_WORDS = {
  count: (count: number) => `${String(count)} vault values wait`,
  label: (count: number) =>
    oneOrMany(count, "Go to the vault value that waits", "Go to the next vault value that waits"),
  next: (title: string) => `Next: ${title}`,
} as const;
