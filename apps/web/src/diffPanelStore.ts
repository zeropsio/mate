import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { ForwardCompatibleRecord, type ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import { storedStore } from "./lib/storedState";

/**
 * What a thread's Code page shows under "What changed": a repository's changes not committed
 * (`unstaged`), or everything not on main (`branch`: its commits main lacks, and what is not
 * committed beside them). Without a repository, the first of the conversation's repositories.
 */
const DiffPanelSelection = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("branch"),
    baseRef: Schema.NullOr(Schema.String),
    repository: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("unstaged"),
    repository: Schema.optionalKey(Schema.String),
  }),
]);
export type DiffPanelSelection = typeof DiffPanelSelection.Type;

const DiffRenderMode = Schema.Literals(["stacked", "split"]);
export type DiffRenderMode = typeof DiffRenderMode.Type;

const DEFAULT_SELECTION: DiffPanelSelection = { kind: "branch", baseRef: null };

/** A repository's comparison bases are its own: by thread, then by repository (`""`: none named). */
const BranchBaseRefs = ForwardCompatibleRecord(
  ForwardCompatibleRecord(Schema.NullOr(Schema.String)),
);
type BranchBaseRefs = typeof BranchBaseRefs.Type;

interface DiffPanelStoreState {
  byThreadKey: Readonly<Record<string, DiffPanelSelection>>;
  branchBaseRefByThreadKey: BranchBaseRefs;
  diffRenderMode: DiffRenderMode;
  setDiffRenderMode: (mode: DiffRenderMode) => void;
  selectGitScope: (ref: ScopedThreadRef, scope: "branch" | "unstaged", repository?: string) => void;
  selectBranchBaseRef: (ref: ScopedThreadRef, baseRef: string | null) => void;
  /** Forgets what the thread showed: its Code page opens on what is not on main yet. */
  clearSelection: (ref: ScopedThreadRef) => void;
  /**
   * Threads whose Code page was asked to open at "What changed" rather than its top (the D key,
   * the diff shortcut): a one-shot ask the page takes when it draws. Never persisted.
   */
  changesAsked: Readonly<Record<string, true>>;
  askChanges: (ref: ScopedThreadRef) => void;
  /** The page took the ask: the next opening starts at the top again. */
  takeChangesAsk: (ref: ScopedThreadRef) => void;
  removeThread: (ref: ScopedThreadRef) => void;
}

function normalizeBaseRef(baseRef: string | null): string | null {
  const normalized = baseRef?.trim();
  return normalized ? normalized : null;
}

function withBaseRef(
  baseRefs: BranchBaseRefs,
  threadKey: string,
  repository: string | undefined,
  baseRef: string | null,
): BranchBaseRefs {
  return { ...baseRefs, [threadKey]: { ...baseRefs[threadKey], [repository ?? ""]: baseRef } };
}

export const useDiffPanelStore = create<DiffPanelStoreState>()(
  storedStore(
    "t3code:diff-panel-state:v2",
    {
      byThreadKey: ForwardCompatibleRecord(DiffPanelSelection),
      branchBaseRefByThreadKey: BranchBaseRefs,
      diffRenderMode: DiffRenderMode,
    },
    (set) => ({
      byThreadKey: {},
      branchBaseRefByThreadKey: {},
      diffRenderMode: "stacked",
      setDiffRenderMode: (diffRenderMode) => set({ diffRenderMode }),
      changesAsked: {},
      askChanges: (ref) =>
        set((state) => ({ changesAsked: { ...state.changesAsked, [scopedThreadKey(ref)]: true } })),
      takeChangesAsk: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          if (!(threadKey in state.changesAsked)) return state;
          const { [threadKey]: _taken, ...changesAsked } = state.changesAsked;
          return { changesAsked };
        }),
      selectGitScope: (ref, scope, repository) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          const previous = state.byThreadKey[threadKey];
          const branchBaseRefByThreadKey =
            previous?.kind === "branch"
              ? withBaseRef(
                  state.branchBaseRefByThreadKey,
                  threadKey,
                  previous.repository,
                  previous.baseRef,
                )
              : state.branchBaseRefByThreadKey;
          const baseRefs = branchBaseRefByThreadKey[threadKey];
          const repositoryKey = repository ?? "";
          const baseRef =
            baseRefs && Object.hasOwn(baseRefs, repositoryKey)
              ? (baseRefs[repositoryKey] ?? null)
              : null;
          const inRepository = repository === undefined ? {} : { repository };
          return {
            byThreadKey: {
              ...state.byThreadKey,
              [threadKey]:
                scope === "branch"
                  ? { kind: "branch", baseRef, ...inRepository }
                  : { kind: "unstaged", ...inRepository },
            },
            branchBaseRefByThreadKey,
          };
        }),
      selectBranchBaseRef: (ref, baseRef) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          const normalizedBaseRef = normalizeBaseRef(baseRef);
          const repository = state.byThreadKey[threadKey]?.repository;
          return {
            byThreadKey: {
              ...state.byThreadKey,
              [threadKey]: {
                kind: "branch",
                baseRef: normalizedBaseRef,
                ...(repository === undefined ? {} : { repository }),
              },
            },
            branchBaseRefByThreadKey: withBaseRef(
              state.branchBaseRefByThreadKey,
              threadKey,
              repository,
              normalizedBaseRef,
            ),
          };
        }),
      clearSelection: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          if (!(threadKey in state.byThreadKey)) return state;
          const { [threadKey]: _cleared, ...byThreadKey } = state.byThreadKey;
          return { byThreadKey };
        }),
      removeThread: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          if (!(threadKey in state.byThreadKey) && !(threadKey in state.branchBaseRefByThreadKey)) {
            return state;
          }
          const { [threadKey]: _removed, ...byThreadKey } = state.byThreadKey;
          const { [threadKey]: _removedBaseRef, ...branchBaseRefByThreadKey } =
            state.branchBaseRefByThreadKey;
          return { byThreadKey, branchBaseRefByThreadKey };
        }),
    }),
  ),
);

export function selectThreadDiffPanelSelection(
  byThreadKey: DiffPanelStoreState["byThreadKey"],
  ref: ScopedThreadRef | null | undefined,
): DiffPanelSelection {
  if (!ref) return DEFAULT_SELECTION;
  return byThreadKey[scopedThreadKey(ref)] ?? DEFAULT_SELECTION;
}
