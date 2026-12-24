/**
 * What an engine Mate's card holds of a run too long to read whole (`engineCardPaging`), read
 * where the card is drawn, and how its scroll reads the next page. A V1 Mate's card, and an
 * engine card read whole, holds no paging: it draws as it always has.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  engineCardPaging,
  engineRunCards,
  mateEngineHostAtom,
  type EngineCardPaging,
  type EngineRunCard,
} from "@t3tools/client-runtime/data";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { createContext, use, useCallback, useMemo } from "react";

import { TimelineRowCtx } from "./timelineContext";
import type { ScrollPages } from "./engineCardPaging.logic";

/** The account's engine, once it is up: null before (and on a page no engine serves). */
function useEngineHost() {
  return useAtomValue(mateEngineHostAtom);
}

const NO_CARDS = Atom.make<Readonly<Record<string, EngineCardPaging>>>({});

/** A conversation's cards not held whole, by the turn each draws. */
export function useEngineCardSnapshots(threadRef: ScopedThreadRef | null) {
  const host = useEngineHost();
  const environmentId = threadRef?.environmentId ?? null;
  const conversationId = threadRef?.threadId ?? null;
  const cards = useAtomValue(
    host === null || environmentId === null || conversationId === null
      ? NO_CARDS
      : host.store.data.project(engineCardPaging, { environmentId, conversationId }),
  );
  return cards;
}

type RunCards = Readonly<Record<string, EngineRunCard>>;

const NO_RUNS = Atom.make<RunCards>({});

/**
 * A conversation's runs given outright, for a page no engine serves (a design flow): the
 * conversation reads them as it reads the engine's.
 */
export const GivenRunCards = createContext<RunCards | null>(null);

/** Typed server run endings survive cards whose work is unheld. */
export function useEngineRunCards(threadRef: ScopedThreadRef | null): RunCards {
  const given = use(GivenRunCards);
  const host = useEngineHost();
  const environmentId = threadRef?.environmentId;
  const conversationId = threadRef?.threadId;
  const cards = useAtomValue(
    host === null || environmentId === undefined || conversationId === undefined
      ? NO_RUNS
      : host.store.data.project(engineRunCards, { environmentId, conversationId }),
  );
  return given ?? cards;
}

/** Execute the assembled card's paging intent; coverage is joined by the timeline. */
export function useEngineCardPages(paging: EngineCardPaging | null): ScrollPages | null {
  const host = useEngineHost();
  const threadRef = use(TimelineRowCtx).threadRef;
  const environmentId = threadRef?.environmentId ?? null;
  const conversationId = threadRef?.threadId ?? null;

  const earlierRun = paging?.pageRuns.earlier ?? null;
  const laterRun = paging?.pageRuns.later ?? null;
  const read = useCallback(
    (direction: "earlier" | "later") => {
      // A card of several runs reads them in its order: the next page each way is one run's.
      const runId = direction === "earlier" ? earlierRun : laterRun;
      if (host === null || environmentId === null || conversationId === null || runId === null)
        return;
      host.conversations.readRunPage({ environmentId, conversationId }, runId, direction);
    },
    [conversationId, earlierRun, environmentId, host, laterRun],
  );
  return useMemo(
    () =>
      paging === null
        ? null
        : {
            earlier: paging.since !== null,
            later: paging.through !== null,
            reading: paging.reading !== null,
            failed: paging.failed,
            read,
          },
    [paging, read],
  );
}
