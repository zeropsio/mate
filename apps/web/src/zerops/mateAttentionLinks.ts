/**
 * **useMateResultsSeen** tells HQ which results of a Mate the person saw (`seenResultsOf`), held
 * with the account's store (`ZeropsAccountData`), so HQ counts what they have not seen, whichever
 * device they saw it on.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  matesAttention,
  navigationLive,
  seenResultsOf,
  type AccountStore,
  type MateAttentionRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useRef } from "react";

import { useUiStateStore } from "../uiStateStore";

const NO_ATTENTION_READ: Readonly<Record<string, MateAttentionRead>> = {};
const NO_ATTENTION = Atom.make(NO_ATTENTION_READ);
const NOT_LIVE = Atom.make(false);

/** What was told HQ already, by project, while it counted the same unseen. */
export type ResultsTold = ReadonlyMap<
  string,
  { readonly unseen: number; readonly ids: ReadonlySet<string> }
>;

const NOTHING_TOLD: ResultsTold = new Map();

/**
 * What HQ is to be told now, and what it was told with it. HQ answers no word, and one told on a
 * link that broke may be lost: while the link is away nothing counts as told, and nothing is.
 */
export function resultsToTell(
  told: ResultsTold,
  live: boolean,
  attention: Readonly<Record<string, MateAttentionRead>>,
  lastVisitedAtById: Readonly<Record<string, string>>,
): {
  readonly tell: ReadonlyArray<{ readonly projectId: string; readonly ids: ReadonlyArray<string> }>;
  readonly told: ResultsTold;
} {
  if (!live) return { tell: [], told: NOTHING_TOLD };
  const next = new Map(told);
  const tell = Object.entries(attention).flatMap(([projectId, read]) => {
    // Only HQ counts what is unseen; nothing to tell it while it counts nothing.
    if (read.attention === null || read.unseen === null || read.unseen === 0) return [];
    const prior = told.get(projectId);
    const already = prior?.unseen === read.unseen ? prior.ids : new Set<string>();
    const ids = seenResultsOf(read.attention, lastVisitedAtById).filter((id) => !already.has(id));
    if (ids.length === 0) return [];
    next.set(projectId, { unseen: read.unseen, ids: new Set([...already, ...ids]) });
    return [{ projectId, ids }];
  });
  return { tell, told: next };
}

export function useMateResultsSeen(
  store: AccountStore,
  orgId: string | null,
  seen: (projectId: string, resultIds: ReadonlyArray<string>) => void,
): void {
  const attention = useAtomValue(
    orgId === null ? NO_ATTENTION : store.data.project(matesAttention, orgId),
  );
  const live = useAtomValue(orgId === null ? NOT_LIVE : store.data.project(navigationLive, orgId));
  const lastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  const told = useRef(NOTHING_TOLD);
  useEffect(() => {
    told.current = NOTHING_TOLD;
  }, [orgId, store]);
  useEffect(() => {
    const next = resultsToTell(told.current, live, attention, lastVisitedAtById);
    told.current = next.told;
    for (const { projectId, ids } of next.tell) seen(projectId, ids);
  }, [attention, lastVisitedAtById, live, seen]);
}
