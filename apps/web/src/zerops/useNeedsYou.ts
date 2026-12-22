import { useAtomValue } from "@effect/atom-react";
import {
  appNeedsYou,
  needsYou,
  type NeedsYouApp,
  type NeedsYouItem,
  type NeedsYouRead,
} from "@t3tools/client-runtime/data";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "./accountData";
import type { TaskAnswer } from "./waiting.logic";

const NO_WAITS: ReadonlyArray<NeedsYouItem> = [];
const EMPTY = Atom.make<NeedsYouRead>({ items: NO_WAITS, count: 0, byMate: {}, whole: false });

function useNeedsYouAtom(): Atom.Atom<NeedsYouRead> {
  const account = useAccountDataOptional();
  return account?.orgId == null ? EMPTY : account.data.project(needsYou, account.orgId);
}

export function useNeedsYou(): NeedsYouRead {
  return useAtomValue(useNeedsYouAtom());
}

/** What waits on the viewer in one application (`appNeedsYou`), as its surfaces look it up. */
export interface AppNeedsYou {
  readonly items: ReadonlyArray<NeedsYouItem>;
  /** What each work waits for, by its Work key. */
  readonly asks: ReadonlyMap<string, HqWorkAsk>;
  readonly changes: ReadonlySet<number>;
  readonly tasks: ReadonlySet<string>;
  /** The questions on the Board's tasks the viewer answers, by task. */
  readonly answers: ReadonlyMap<string, TaskAnswer>;
}

const NO_APP_WAITS = Atom.make<NeedsYouApp>({
  items: NO_WAITS,
  asks: {},
  changes: [],
  tasks: [],
  questions: {},
});

/** What waits on the viewer in one application; nothing without one. */
export function useAppNeedsYou(appId: string | null): AppNeedsYou {
  const orgId = useAccountOrgId();
  const waits = useProjection(
    appNeedsYou,
    orgId === null || appId === null ? null : { orgId, appId },
    NO_APP_WAITS,
  );
  return useMemo(
    () => ({
      items: waits.items,
      asks: new Map(Object.entries(waits.asks)),
      changes: new Set(waits.changes),
      tasks: new Set(waits.tasks),
      answers: new Map(
        Object.entries(waits.questions).map(([taskId, at]) => [
          taskId,
          { appId: appId ?? "", taskId, at },
        ]),
      ),
    }),
    [appId, waits],
  );
}

type MateNeedsYou = NeedsYouRead["byMate"][string];
const NO_MATE_WAITS: MateNeedsYou = { items: NO_WAITS, count: 0, changes: [] };

/** What waits on the reader through one Mate: its list and its changes in review (`needsYou.byMate`). */
export function useMateNeedsYou(projectId: string | undefined): MateNeedsYou {
  const source = useNeedsYouAtom();
  const atom = useMemo(
    () =>
      Atom.make((get) =>
        projectId === undefined ? NO_MATE_WAITS : (get(source).byMate[projectId] ?? NO_MATE_WAITS),
      ).pipe(Atom.withEquality(sameValue)),
    [projectId, source],
  );
  return useAtomValue(atom);
}

const NO_CHANGES: ReadonlyArray<number> = [];

/** A Mate's changes that wait on the reader's review (`needsYou.byMate`'s `changes`). */
export function useMateWaitingChanges(projectId: string | undefined): ReadonlySet<number> {
  const source = useNeedsYouAtom();
  const atom = useMemo(
    () =>
      Atom.make((get) =>
        projectId === undefined
          ? NO_CHANGES
          : (get(source).byMate[projectId]?.changes ?? NO_CHANGES),
      ).pipe(Atom.withEquality(sameValue)),
    [projectId, source],
  );
  const changes = useAtomValue(atom);
  return useMemo(() => new Set(changes), [changes]);
}

const UNREAD_NEEDS_YOU = Atom.make({ items: [], count: 0, byMate: {}, whole: false });

/**
 * What waits on the reader through each Mate (`needsYou.byMate`), from the reader's door: the one
 * answer a Mate's row, face, rail tile and its project's lead read.
 */
export function useNeedsYouByMate() {
  return useProjection(needsYou, useAccountOrgId(), UNREAD_NEEDS_YOU).byMate;
}
