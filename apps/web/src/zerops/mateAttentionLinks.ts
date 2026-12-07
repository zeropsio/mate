/**
 * **useMateResultsSeen** tells HQ which results of a Mate the person saw (`seenResultsOf`), held
 * with the account's store (`ZeropsAccountData`), so HQ counts what they have not seen, whichever
 * device they saw it on.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  matesAttention,
  type AccountStore,
  type MateAttentionRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useRef } from "react";

import { useUiStateStore } from "../uiStateStore";
import { seenResultsOf } from "@t3tools/client-runtime/data";

const NO_ATTENTION_READ: Readonly<Record<string, MateAttentionRead>> = {};
const NO_ATTENTION = Atom.make(NO_ATTENTION_READ);

export function useMateResultsSeen(
  store: AccountStore,
  orgId: string | null,
  seen: (projectId: string, resultIds: ReadonlyArray<string>) => void,
): void {
  const attention = useAtomValue(
    orgId === null ? NO_ATTENTION : store.data.project(matesAttention, orgId),
  );
  const lastVisitedAtById = useUiStateStore((state) => state.threadLastVisitedAtById);
  /**
   * What was told HQ already, by project, while it counted the same unseen: told again once its
   * count moves. A word told while HQ's link is down, the link tells HQ once it is up again.
   */
  const told = useRef(new Map<string, { readonly unseen: number; readonly ids: Set<string> }>());
  useEffect(() => {
    told.current.clear();
  }, [orgId, store]);
  useEffect(() => {
    for (const [projectId, read] of Object.entries(attention)) {
      // Only HQ counts what is unseen; nothing to tell it while it counts nothing.
      if (read.attention === null || read.unseen === null || read.unseen === 0) continue;
      const prior = told.current.get(projectId);
      const already = prior?.unseen === read.unseen ? prior.ids : new Set<string>();
      const fresh = seenResultsOf(read.attention, lastVisitedAtById).filter(
        (id) => !already.has(id),
      );
      if (fresh.length === 0) continue;
      for (const id of fresh) already.add(id);
      told.current.set(projectId, { unseen: read.unseen, ids: already });
      seen(projectId, fresh);
    }
  }, [attention, lastVisitedAtById, seen]);
}
