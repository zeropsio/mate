/**
 * The pointer over the conversation's foot (`WaitingPointer`): the cards of the open conversation
 * that wait on the reader, in the conversation's order, top to bottom. It derives no wait of its
 * own: what waits comes from the two verdicts that already say it. The engine's requests this
 * conversation asked on a card (a value, an origin, a repository to connect, where to start, work
 * for the Board), open as the engine records them, which is also what makes the conversation's row
 * wait (`rowStateOf`); and Needs you for its Mate (`needsYou`'s `byMate`): a Draft or a task whose
 * card asks the reader, and a crew's need, whose card is its run's here. A wait of Needs you counts
 * here only where this conversation's read turns draw its card; an engine ask is this
 * conversation's wherever its card stands, so one in turns not read yet leads the list.
 */
import {
  BOARD_ASK_ACTIVITY_KIND,
  type BoardAskActivityPayload,
  MIRROR_ASK_ACTIVITY_KIND,
  type MirrorAskActivityPayload,
  ORIGIN_ASK_ACTIVITY_KIND,
  type OriginAskActivityPayload,
  START_ASK_ACTIVITY_KIND,
  type StartAskActivityPayload,
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
  type NeedsYouItem,
} from "@t3tools/client-runtime/data";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { workReference } from "@t3tools/shared/hqWork";
import { oneOrMany } from "@t3tools/shared/listWords";

import { changeCardId } from "../ask/askReveal";
import { startAskTitle } from "../ask/startAsk.logic";
import { mirrorAskTitle } from "../zerops/mirror/mirrorAsk.logic";
import { originAskQuestion } from "../zerops/origin/originAsk.logic";
import { vaultAskAnchor, vaultAskLabel } from "../zerops/vault/vaultRequest.logic";
import { changeAnchor, rowCardAnchors, taskCardId } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";

/**
 * A card the conversation's read turns draw that may wait (`rowCardAnchors`); a crew's run's card
 * with its crew and its title.
 */
export interface DrawnCard {
  readonly anchor: string;
  readonly crew?: { readonly id: string; readonly title: string };
}

/** The cards the rows draw, top to bottom: what the pointer orders by and finds a card in. */
export function drawnCards(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlyArray<DrawnCard> {
  return rows.flatMap((row) =>
    rowCardAnchors(row).map((anchor) =>
      row.kind === "crew-run"
        ? { anchor, crew: { id: row.run.crewId, title: row.run.title } }
        : { anchor },
    ),
  );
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

/** An ask the engine keeps open on a card in this conversation, and when it was asked. */
interface EngineAsk extends PointedCard {
  readonly at: string;
}

/** An ask the engine records as asked and not answered, put off or closed since. */
const stillOpen = (state: string): boolean => state === "open";

/**
 * The engine's asks on a card in this conversation that are still open, each with its card's own
 * title; the Mate's name says who would start.
 */
export function openCardAsks(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
  mateName: string,
): ReadonlyArray<EngineAsk> {
  return activities.flatMap((activity): ReadonlyArray<EngineAsk> => {
    const at = activity.createdAt;
    switch (activity.kind) {
      case VAULT_ASK_ACTIVITY_KIND: {
        const ask = activity.payload as VaultAskActivityPayload;
        if (!stillOpen(ask.state)) return [];
        return [
          {
            key: ask.requestId,
            title: `Add ${vaultAskLabel(ask)}`,
            askId: ask.requestId,
            anchor: vaultAskAnchor(ask),
            at,
          },
        ];
      }
      case ORIGIN_ASK_ACTIVITY_KIND: {
        const ask = activity.payload as OriginAskActivityPayload;
        if (!stillOpen(ask.state)) return [];
        return [
          {
            key: ask.requestId,
            title: originAskQuestion(ask.url),
            askId: ask.url,
            anchor: ask.requestId,
            at,
          },
        ];
      }
      case MIRROR_ASK_ACTIVITY_KIND: {
        const ask = activity.payload as MirrorAskActivityPayload;
        if (!stillOpen(ask.state)) return [];
        const { requestId } = ask;
        return [
          {
            key: requestId,
            title: mirrorAskTitle(ask.repo),
            askId: requestId,
            anchor: requestId,
            at,
          },
        ];
      }
      case START_ASK_ACTIVITY_KIND: {
        const ask = activity.payload as StartAskActivityPayload;
        if (!stillOpen(ask.state)) return [];
        const { requestId } = ask;
        return [
          {
            key: requestId,
            title: startAskTitle(mateName),
            askId: requestId,
            anchor: requestId,
            at,
          },
        ];
      }
      case BOARD_ASK_ACTIVITY_KIND: {
        const ask = activity.payload as BoardAskActivityPayload;
        if (!stillOpen(ask.state)) return [];
        const { requestId } = ask;
        return [{ key: requestId, title: ask.title, askId: requestId, anchor: requestId, at }];
      }
      default:
        return [];
    }
  });
}

/**
 * The cards that wait on the reader here, top to bottom: the engine's open asks (`openCardAsks`),
 * which only a reader who answers here is given, and the Mate's Needs you whose card the read turns
 * draw. An ask whose card the read turns do not draw stands above them all, the oldest first.
 */
export function waitingPointer(input: {
  readonly asks: ReadonlyArray<EngineAsk>;
  /** Needs you for the conversation's Mate. */
  readonly needs: ReadonlyArray<NeedsYouItem>;
  readonly drawn: ReadonlyArray<DrawnCard>;
}): ReadonlyArray<PointedCard> {
  const { drawn } = input;
  const at = new Map<string, number>();
  drawn.forEach(({ anchor }, index) => {
    if (!at.has(anchor)) at.set(anchor, index);
  });
  // A crew's need stands on its latest run's card here; a need that names no crew, on the one
  // crew whose runs report here.
  const crews = new Set(drawn.flatMap(({ crew }) => (crew === undefined ? [] : [crew.id])));
  const crewCard = (crewId: string | undefined): DrawnCard | undefined => {
    const id = crewId ?? (crews.size === 1 ? [...crews][0] : undefined);
    return id === undefined ? undefined : drawn.findLast(({ crew }) => crew?.id === id);
  };
  const needs = input.needs.flatMap((item): ReadonlyArray<PointedCard> => {
    if (item.kind === "crew") {
      const card = crewCard(item.need === "attention" ? item.crewId : undefined);
      if (card?.crew === undefined) return [];
      const { anchor } = card;
      return [
        {
          key: `crew:${item.sourceKey}`,
          title: item.title ?? card.crew.title,
          askId: anchor,
          anchor,
        },
      ];
    }
    if (item.kind !== "work") return [];
    const { change, task } = workReference(item.sourceKey);
    if (task !== null) {
      const id = taskCardId(task);
      return at.has(id) ? [{ key: id, title: item.title ?? "", askId: id, anchor: id }] : [];
    }
    if (change === null) return [];
    const anchor = changeAnchor(change);
    if (!at.has(anchor)) return [];
    return [
      {
        key: item.sourceKey,
        title: item.title ?? workTitleOf(change),
        askId: changeCardId({ groupId: item.appId, number: change }),
        anchor,
      },
    ];
  });
  const seen = new Set<string>();
  const placed = (card: PointedCard, asked: string) => ({
    card,
    index: at.get(card.anchor) ?? -1,
    asked,
  });
  return [...input.asks.map((ask) => placed(ask, ask.at)), ...needs.map((card) => placed(card, ""))]
    .toSorted((a, b) => a.index - b.index || a.asked.localeCompare(b.asked))
    .flatMap(({ card }) => {
      if (seen.has(card.key)) return [];
      seen.add(card.key);
      return [{ key: card.key, title: card.title, askId: card.askId, anchor: card.anchor }];
    });
}

/** The pointer's words: the one card's title, or how many wait. */
export const WAITING_POINTER_WORDS = {
  count: (count: number) => `${String(count)} wait for you`,
  label: (count: number) =>
    oneOrMany(count, "Go to the card that waits for you", "Go to the next card that waits for you"),
  next: (title: string) => `Next: ${title}`,
} as const;
