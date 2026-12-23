import {
  accountLocalStorage,
  onAccountLifetimeClose,
  onAccountLifetimeOpen,
} from "./zerops/accountLifetime";
import { Debouncer } from "@tanstack/react-pacer";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { storedValue } from "./lib/storedState";

const PERSISTED_STATE_KEY = "t3code:ui-state:v1";
const THREAD_CHANGED_FILES_EXPANSION_VERSION = 1;
const LEGACY_PERSISTED_STATE_KEYS = [
  "t3code:renderer-state:v8",
  "t3code:renderer-state:v7",
  "t3code:renderer-state:v6",
  "t3code:renderer-state:v5",
  "t3code:renderer-state:v4",
  "t3code:renderer-state:v3",
  "codething:renderer-state:v4",
  "codething:renderer-state:v3",
  "codething:renderer-state:v2",
  "codething:renderer-state:v1",
] as const;
const uiStatePreferences = [PERSISTED_STATE_KEY, ...LEGACY_PERSISTED_STATE_KEYS].map((key) =>
  storedValue(key, Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown)), null),
);

interface PersistedUiState {
  threadLastVisitedAtById?: Record<string, string>;
  threadChangedFilesExpansionVersion?: typeof THREAD_CHANGED_FILES_EXPANSION_VERSION;
  threadChangedFilesExpandedById?: Record<string, Record<string, boolean>>;
}

interface UiState {
  threadLastVisitedAtById: Record<string, string>;
  threadChangedFilesExpandedById: Record<string, Record<string, boolean>>;
}

const initialState: UiState = {
  threadLastVisitedAtById: {},
  threadChangedFilesExpandedById: {},
};

let legacyKeysCleanedUp = false;

function sanitizeTimestampRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] =>
        entry[0].length > 0 &&
        typeof entry[1] === "string" &&
        entry[1].length > 0 &&
        Number.isFinite(Date.parse(entry[1])),
    ),
  );
}

function parsePersistedState(parsed: Partial<Record<keyof PersistedUiState, unknown>>): UiState {
  return {
    threadLastVisitedAtById: sanitizeTimestampRecord(parsed.threadLastVisitedAtById),
    threadChangedFilesExpandedById:
      parsed.threadChangedFilesExpansionVersion === THREAD_CHANGED_FILES_EXPANSION_VERSION
        ? sanitizePersistedThreadChangedFilesExpanded(parsed.threadChangedFilesExpandedById)
        : {},
  };
}

function readPersistedState(): UiState {
  for (const preference of uiStatePreferences) {
    const saved = preference.read();
    if (saved !== null) return parsePersistedState(saved);
  }
  return initialState;
}

function sanitizePersistedThreadChangedFilesExpanded(
  value: unknown,
): Record<string, Record<string, boolean>> {
  if (!value || typeof value !== "object") {
    return {};
  }

  const nextState: Record<string, Record<string, boolean>> = {};
  for (const [threadId, turns] of Object.entries(value)) {
    if (!threadId || !turns || typeof turns !== "object") {
      continue;
    }

    const nextTurns: Record<string, boolean> = {};
    for (const [turnId, expanded] of Object.entries(turns)) {
      if (turnId && typeof expanded === "boolean") {
        nextTurns[turnId] = expanded;
      }
    }

    if (Object.keys(nextTurns).length > 0) {
      nextState[threadId] = nextTurns;
    }
  }

  return nextState;
}

function persistState(state: UiState): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const written = accountLocalStorage.setItem(
      PERSISTED_STATE_KEY,
      JSON.stringify({
        threadLastVisitedAtById: state.threadLastVisitedAtById,
        threadChangedFilesExpansionVersion: THREAD_CHANGED_FILES_EXPANSION_VERSION,
        threadChangedFilesExpandedById: state.threadChangedFilesExpandedById,
      } satisfies PersistedUiState),
    );
    if (!written) return false;
    if (!legacyKeysCleanedUp) {
      legacyKeysCleanedUp = true;
      for (const legacyKey of LEGACY_PERSISTED_STATE_KEYS) {
        accountLocalStorage.removeItem(legacyKey);
      }
    }
    return true;
  } catch {
    // Ignore quota/storage errors to avoid breaking chat UX.
    return false;
  }
}

/**
 * This tab's edits not yet written. Every tab writes the whole snapshot, so a write lays only these
 * over what is stored now: another tab's visits and expansions, written since this one loaded,
 * stay.
 */
const pendingVisits = new Map<string, "visit" | "unread">();
const pendingExpansions = new Map<string, Set<string>>();

function persistMerged(state: UiState): void {
  const stored = readPersistedState();
  const threadLastVisitedAtById = { ...stored.threadLastVisitedAtById };
  for (const [threadId, edit] of pendingVisits) {
    const visitedAt = state.threadLastVisitedAtById[threadId];
    // A visit only moves forward; marking unread steps back on purpose.
    if (
      visitedAt !== undefined &&
      (edit === "unread" || advancesVisit(threadLastVisitedAtById[threadId], visitedAt))
    )
      threadLastVisitedAtById[threadId] = visitedAt;
  }
  const threadChangedFilesExpandedById = { ...stored.threadChangedFilesExpandedById };
  for (const [threadId, turnIds] of pendingExpansions) {
    const turns = { ...threadChangedFilesExpandedById[threadId] };
    for (const turnId of turnIds) {
      const expanded = state.threadChangedFilesExpandedById[threadId]?.[turnId];
      if (expanded !== undefined) turns[turnId] = expanded;
    }
    threadChangedFilesExpandedById[threadId] = turns;
  }
  if (persistState({ threadLastVisitedAtById, threadChangedFilesExpandedById })) {
    pendingVisits.clear();
    pendingExpansions.clear();
  }
}

const debouncedPersistState = new Debouncer(persistMerged, { wait: 500 });

function advancesVisit(previous: string | undefined, visitedAt: string): boolean {
  const visitedAtMs = Date.parse(visitedAt);
  const previousMs = previous ? Date.parse(previous) : NaN;
  return Number.isFinite(visitedAtMs) && (!Number.isFinite(previousMs) || visitedAtMs > previousMs);
}

export function markThreadVisited(state: UiState, threadId: string, visitedAt: string): UiState {
  if (!advancesVisit(state.threadLastVisitedAtById[threadId], visitedAt)) {
    return state;
  }
  return {
    ...state,
    threadLastVisitedAtById: {
      ...state.threadLastVisitedAtById,
      [threadId]: visitedAt,
    },
  };
}

export function markThreadUnread(
  state: UiState,
  threadId: string,
  latestTurnCompletedAt: string | null | undefined,
): UiState {
  if (!latestTurnCompletedAt) {
    return state;
  }
  const latestTurnCompletedAtMs = Date.parse(latestTurnCompletedAt);
  if (Number.isNaN(latestTurnCompletedAtMs)) {
    return state;
  }
  const unreadVisitedAt = new Date(latestTurnCompletedAtMs - 1).toISOString();
  if (state.threadLastVisitedAtById[threadId] === unreadVisitedAt) {
    return state;
  }
  return {
    ...state,
    threadLastVisitedAtById: {
      ...state.threadLastVisitedAtById,
      [threadId]: unreadVisitedAt,
    },
  };
}

function setThreadChangedFilesExpanded(
  state: UiState,
  threadId: string,
  turnId: string,
  expanded: boolean,
): UiState {
  const currentThreadState = state.threadChangedFilesExpandedById[threadId] ?? {};
  if (currentThreadState[turnId] === expanded) {
    return state;
  }

  return {
    ...state,
    threadChangedFilesExpandedById: {
      ...state.threadChangedFilesExpandedById,
      [threadId]: {
        ...currentThreadState,
        [turnId]: expanded,
      },
    },
  };
}

interface UiStateStore extends UiState {
  markThreadVisited: (threadId: string, visitedAt: string) => void;
  markThreadUnread: (threadId: string, latestTurnCompletedAt: string | null | undefined) => void;
  setThreadChangedFilesExpanded: (threadId: string, turnId: string, expanded: boolean) => void;
}

export const useUiStateStore = create<UiStateStore>((set) => ({
  ...readPersistedState(),
  markThreadVisited: (threadId, visitedAt) =>
    set((state) => {
      const next = markThreadVisited(state, threadId, visitedAt);
      if (next !== state) pendingVisits.set(threadId, "visit");
      return next;
    }),
  markThreadUnread: (threadId, latestTurnCompletedAt) =>
    set((state) => {
      const next = markThreadUnread(state, threadId, latestTurnCompletedAt);
      if (next !== state) pendingVisits.set(threadId, "unread");
      return next;
    }),
  setThreadChangedFilesExpanded: (threadId, turnId, expanded) =>
    set((state) => {
      const next = setThreadChangedFilesExpanded(state, threadId, turnId, expanded);
      if (next !== state)
        pendingExpansions.set(threadId, (pendingExpansions.get(threadId) ?? new Set()).add(turnId));
      return next;
    }),
}));

let changingAccount = false;
/** The page is going: what a last listener still marks (a visit that ends) is written at once. */
let leaving = false;
useUiStateStore.subscribe((state) => {
  if (changingAccount) return;
  debouncedPersistState.maybeExecute(state);
  if (leaving) debouncedPersistState.flush();
});
onAccountLifetimeClose(() => {
  debouncedPersistState.flush();
  // An edit whose write failed belongs to the account that is closing, never to the next.
  pendingVisits.clear();
  pendingExpansions.clear();
  changingAccount = true;
  useUiStateStore.setState(initialState);
  changingAccount = false;
});
onAccountLifetimeOpen(() => {
  changingAccount = true;
  useUiStateStore.setState(readPersistedState());
  changingAccount = false;
});

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  for (const going of ["beforeunload", "pagehide"])
    window.addEventListener(going, () => {
      leaving = true;
      debouncedPersistState.flush();
    });
}
