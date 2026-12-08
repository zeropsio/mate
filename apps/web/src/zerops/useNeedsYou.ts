import { useAtomValue } from "@effect/atom-react";
import {
  needsYou,
  workReference,
  type NeedsYouItem,
  type NeedsYouRead,
} from "@t3tools/client-runtime/data";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { useAccountDataOptional } from "./accountData";

export const NO_WAITS: ReadonlyArray<NeedsYouItem> = [];
const EMPTY = Atom.make<NeedsYouRead>({ items: NO_WAITS, count: 0, byMate: {}, whole: false });

function useNeedsYouAtom(): Atom.Atom<NeedsYouRead> {
  const account = useAccountDataOptional();
  return account?.orgId == null ? EMPTY : account.data.project(needsYou, account.orgId);
}

export function useNeedsYou(): NeedsYouRead {
  return useAtomValue(useNeedsYouAtom());
}

/** What waits on the viewer in one application, opened on its Board. */
export function useBoardNeedsYou(appId: string): ReadonlyArray<NeedsYouItem> {
  const source = useNeedsYouAtom();
  const atom = useMemo(
    () =>
      Atom.make((get) =>
        get(source).items.filter((item) => "appId" in item && item.appId === appId),
      ).pipe(Atom.withEquality(sameValue)),
    [appId, source],
  );
  return useAtomValue(atom);
}

export function useMateNeedsYou(projectId: string | undefined): ReadonlyArray<NeedsYouItem> {
  const source = useNeedsYouAtom();
  const atom = useMemo(
    () =>
      Atom.make((get) =>
        projectId === undefined ? NO_WAITS : (get(source).byMate[projectId]?.items ?? NO_WAITS),
      ).pipe(Atom.withEquality(sameValue)),
    [projectId, source],
  );
  return useAtomValue(atom);
}

export function workAsksOf(items: ReadonlyArray<NeedsYouItem>): ReadonlyMap<string, HqWorkAsk> {
  return new Map(
    items.flatMap((item) => (item.kind === "work" ? [[item.sourceKey, item.ask]] : [])),
  );
}

export function useMateWaitingChanges(projectId: string | undefined): ReadonlySet<string> {
  const waits = useMateNeedsYou(projectId);
  return useMemo(
    () =>
      new Set(
        waits.flatMap((item) => {
          const change = item.kind === "work" ? workReference(item.sourceKey).change : null;
          return change === null ? [] : [`${change.repo}#${String(change.number)}`];
        }),
      ),
    [waits],
  );
}

/**
 * How much of Needs you waits on the reader through each Mate (`needsYou.byMate`): the one count a
 * Mate's row, face, rail tile and its project's lead read.
 */
export function useMateWaits(): (projectId: string) => number {
  const source = useNeedsYouAtom();
  const atom = useMemo(
    () => Atom.make((get) => get(source).byMate).pipe(Atom.withEquality(sameValue)),
    [source],
  );
  const byMate = useAtomValue(atom);
  return useCallback((projectId: string) => byMate[projectId]?.count ?? 0, [byMate]);
}
