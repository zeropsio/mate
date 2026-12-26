/**
 * What a Mate hears of its vault with the next message, unseen as its other notes are.
 *
 * The person's own writes from this client are kept here until a message carries them; changes
 * made elsewhere come from the vault itself, since the agent last spoke. A change already sent is
 * not told again in that conversation. Memory only: keys are the platform's facts and are never
 * kept in browser storage.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  vaultAtom,
  vaultChangesSince,
  vaultNote,
  type VaultChange,
} from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";
import { create } from "zustand";

import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";

import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { useThreadDetail } from "../state/entities";
import { useDetailDemand } from "./ZeropsAccountData";
import type { Untell } from "./turnNotesBack";
import { useZeropsEnvironmentProject } from "./useZeropsEnvironmentProject";
import {
  heldWrites,
  vaultAsksAnswered,
  vaultChangeIdOf,
  vaultNoteHistoryOf,
  vaultTurnChanges,
  vaultValueIdOf,
} from "./vaultTurnNotes.logic";

interface VaultTurnState {
  /** This client's writes not yet told, by project. */
  readonly own: Readonly<Record<string, ReadonlyArray<VaultChange>>>;
  /** The changes sent, by conversation (`vaultChangeIdOf`). */
  readonly hidden: Readonly<Record<string, ReadonlyArray<string>>>;
}

const useVaultTurnStore = create<VaultTurnState>()(() => ({ own: {}, hidden: {} }));

const NO_CHANGES: ReadonlyArray<VaultChange> = [];

/** The answered asks as one string, so the conversation's detail redraws nothing until they change. */
const selectAnsweredKey = (detail: { readonly activities?: unknown } | null): string => {
  const answered = vaultAsksAnswered(detail?.activities as Parameters<typeof vaultAsksAnswered>[0]);
  return answered.length === 0 ? "" : JSON.stringify(answered);
};
const NO_IDS: ReadonlyArray<string> = [];

/** A write the person made to a project's vault from here: told with the next message. */
export function recordVaultWrite(projectId: string, change: VaultChange): void {
  useVaultTurnStore.setState((state) => ({
    own: { ...state.own, [projectId]: heldWrites(state.own[projectId] ?? NO_CHANGES, change) },
  }));
}

/** The person's writes to a project's vault not yet told. */
export const vaultWritesOf = (projectId: string): ReadonlyArray<VaultChange> =>
  useVaultTurnStore.getState().own[projectId] ?? NO_CHANGES;

/** Changes no longer to tell in a conversation: sent with a message. Returns what untells them. */
export function hideVaultChanges(
  threadKey: string,
  projectId: string,
  changes: ReadonlyArray<VaultChange>,
): () => void {
  const values = new Set(changes.map(vaultValueIdOf));
  const ids = new Set(changes.map(vaultChangeIdOf));
  const written = vaultWritesOf(projectId).filter((held) => values.has(vaultValueIdOf(held)));
  useVaultTurnStore.setState((state) => ({
    own: {
      ...state.own,
      [projectId]: (state.own[projectId] ?? NO_CHANGES).filter(
        (held) => !values.has(vaultValueIdOf(held)),
      ),
    },
    hidden: {
      ...state.hidden,
      [threadKey]: [...(state.hidden[threadKey] ?? NO_IDS), ...ids],
    },
  }));
  return () =>
    useVaultTurnStore.setState((state) => ({
      // A write made since is newer than the one it told: one per value, as ever.
      own: {
        ...state.own,
        [projectId]: (state.own[projectId] ?? NO_CHANGES).reduce(heldWrites, written),
      },
      hidden: {
        ...state.hidden,
        [threadKey]: (state.hidden[threadKey] ?? NO_IDS).filter((id) => !ids.has(id)),
      },
    }));
}

interface VaultTurnNotes {
  /** What the next message tells, oldest first. */
  readonly changes: ReadonlyArray<VaultChange>;
  /** The note that rides with it, or `null` with nothing to tell. */
  readonly note: string | null;
  /** A message carried these: they are told, until what it returns untells them. */
  readonly told: (changes: ReadonlyArray<VaultChange>) => Untell;
}

/**
 * The vault note for a Mate's conversation: holds the project's vault while it is drawn, so the
 * note knows what changed even with the Vault panel closed, and its process history only while
 * there is a change to tell. `spokeAt` is when the agent last spoke
 * (`agentLastSpokeAt`); before it has, only the person's own writes are told.
 */
export function useVaultTurnNotes(
  environmentId: EnvironmentId | null,
  threadKey: string | null,
  spokeAt: string | undefined,
): VaultTurnNotes {
  const projectId = useZeropsEnvironmentProject(environmentId)?.projectId ?? null;
  useDetailDemand("projectVariables", undefined, projectId);
  useDetailDemand("serviceVariable", undefined, projectId);
  const since = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) =>
          projectId === null || spokeAt === undefined
            ? NO_CHANGES
            : vaultChangesSince(get(vaultAtom(projectId)), spokeAt, []),
        ).pipe(Atom.withEquality(sameValue)),
      [projectId, spokeAt],
    ),
  );
  const own = useVaultTurnStore((state) =>
    projectId === null ? NO_CHANGES : (state.own[projectId] ?? NO_CHANGES),
  );
  const hidden = useVaultTurnStore((state) =>
    threadKey === null ? NO_IDS : (state.hidden[threadKey] ?? NO_IDS),
  );
  // A value the Mate heard of as its ask was answered is not told again.
  const answeredKey = useThreadDetail(
    useMemo(() => (threadKey === null ? null : parseScopedThreadKey(threadKey)), [threadKey]),
    selectAnsweredKey,
  );
  const answered = useMemo(
    () =>
      answeredKey === "" ? [] : (JSON.parse(answeredKey) as ReturnType<typeof vaultAsksAnswered>),
    [answeredKey],
  );
  const changes = useMemo(
    () =>
      projectId === null || threadKey === null
        ? NO_CHANGES
        : vaultTurnChanges({
            own,
            since,
            hidden: new Set(hidden),
            answered,
          }),
    [answered, hidden, own, projectId, since, threadKey],
  );
  // Whether each told change's reader has started since: read only while there is one to tell.
  useDetailDemand("process", "history", vaultNoteHistoryOf(projectId, changes));
  const note = useMemo(() => vaultNote(changes), [changes]);
  const told = useCallback(
    (sent: ReadonlyArray<VaultChange>) =>
      threadKey !== null && projectId !== null && sent.length > 0
        ? hideVaultChanges(threadKey, projectId, sent)
        : undefined,
    [projectId, threadKey],
  );
  return { changes, note, told };
}
