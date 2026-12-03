import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
/**
 * Thread-scoped right-panel surface state.
 *
 * This is intentionally a shallow workspace model: it owns an ordered set of
 * surface descriptors and the active surface, while each feature continues to
 * own its durable resource state. Terminal surfaces point at terminal session
 * ids, file surfaces point at workspace paths, and Code/files remain
 * singleton surfaces.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { PHASE_WORDS } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  accountLocalStorage,
  onAccountLifetimeOpen,
  onAccountLifetimeClose,
} from "./zerops/accountLifetime";

let resettingAccount = false;
const storage = {
  ...accountLocalStorage,
  setItem(key: string, value: string) {
    if (!resettingAccount) accountLocalStorage.setItem(key, value);
  },
};
import { DROPPED_RIGHT_PANEL_KINDS, type RightPanelSingletonKind } from "./rightPanelKinds";
import { useClosedViewStore } from "./closedViewStore";
import type { PreviewRunRequest } from "./zerops/previewWindowLocation";

export type WorkTab = keyof typeof PHASE_WORDS;

export interface WorkReference {
  readonly repository: string;
  readonly number: number;
}

export type WorkSelection = WorkReference | { readonly taskId: string };
export type MergedWorkStep = "put-live" | "release";
export type WorkLook =
  | { readonly host: string; readonly work?: WorkReference }
  | {
      readonly host?: undefined;
      readonly work: WorkReference;
      readonly runRequest?: PreviewRunRequest | undefined;
    };

export interface WorkPageTarget {
  readonly groupId: string;
  readonly tab: WorkTab;
  readonly work?: WorkSelection;
  readonly mergedStep?: MergedWorkStep | undefined;
  readonly followed?: boolean;
  readonly look?: WorkLook;
}

type WorkSurface = WorkPageTarget & { id: `work:${string}`; kind: "work" };

function workSurface({
  groupId,
  tab,
  work,
  mergedStep,
  followed,
  look,
}: WorkPageTarget): WorkSurface {
  return {
    id: `work:${groupId}`,
    kind: "work",
    groupId,
    tab,
    ...(mergedStep === undefined ? {} : { mergedStep }),
    ...(followed === undefined ? {} : { followed }),
    ...(look === undefined ? {} : { look }),
    ...(work === undefined
      ? {}
      : {
          work:
            "taskId" in work
              ? { taskId: work.taskId }
              : { repository: work.repository, number: work.number },
        }),
  };
}

export function workPageWorkKey(groupId: string, work: WorkReference): string {
  return JSON.stringify([groupId, work.repository, work.number]);
}

export type RightPanelSurface =
  | {
      id: `terminal:${string}`;
      kind: "terminal";
      resourceId: string;
      terminalIds: string[];
      activeTerminalId: string;
      splitDirection?: "horizontal" | "vertical";
    }
  | { id: "files"; kind: "files" }
  | {
      id: `file:${string}`;
      kind: "file";
      relativePath: string;
      revealLine: number | null;
      revealRequestId: number;
    }
  | { id: "agents"; kind: "agents" }
  | { id: "zerops"; kind: "zerops" }
  | { id: "browser"; kind: "browser" }
  | { id: `service:${string}`; kind: "browser"; service: string; url: string }
  /** The app an agent opened on the paired Mac, live. */
  | { id: "mac"; kind: "mac" }
  | { id: "data"; kind: "data" }
  /** Code: where the Mate's work is, and what changed (once two tabs, Git and Diff). */
  | { id: "git"; kind: "git" }
  /** The crew's one home: its setup, or its section above its board. */
  | { id: "crew"; kind: "crew" }
  | { id: "mcp"; kind: "mcp" }
  /** How the Mate works and talks in every chat: its persona and the templates to start from. */
  | { id: "persona"; kind: "persona" }
  /** Adobe Express, whose saved pictures go into the message. */
  | { id: "express"; kind: "express" }
  /** The Zerops project's variables: Shared and each service's, who reads them, what is not live. */
  | { id: "vault"; kind: "vault" }
  /** The organization's project cards, in a Chief's conversation. */
  | { id: "overview"; kind: "overview" }
  /** One application page, with the reader's tab and in-place detail. */
  | WorkSurface
  /**
   * One Board task, beside the conversation that names it: its card there opens it here, so the
   * reader keeps the conversation and the task side by side (the owner, 2026-12-02).
   */
  | { id: `task:${string}`; kind: "task"; groupId: string; taskId: string }
  | { id: `data:${string}`; kind: "data"; service: string };

const RIGHT_PANEL_STORAGE_KEY = "t3code:right-panel-state:v2";
// v9 removed the "plan" surface kind (plans render inline in the transcript).
// v10 keys pull-request surfaces by reference instead of a singleton tab.
// v11 stops persisting the pull-request list's shared panel, so a restart opens the page fresh.
// v12 removed pull-request surfaces with the embedded review workspace.
// v13 remembers whether the thread-scoped Zerops default has been handled.
// v14 removed the "preview" surface kind with the in-app browser.
// v15 adds the "browser" surface kind (S8b — the container's own live browser view).
// v16 adds the "data" surface kind (S-dataconsole — the project's managed data services).
// v17 keys data surfaces by service (`data:<hostname>`), the singleton being the service picker.
// v18 drops v13's Zerops default record: the panel opens only when the person opens it.
// v19 adds the "crew" surface kind (the crew's board).
// v20 adds the "mcp" surface kind (the Mate's MCP servers).
// v21 drops the address tabs Browser opened by itself: a tab exists only for an address a person opened.
// v22 folds the "diff" surface into Code (`git`): an open Diff tab opens Code.
// v23 drops tabs saved with a draft id and a change kind.
// v24 adds the Work page and the application-scoped Work filter.
// v25 folds saved Draft and Change pages into Work.
const RIGHT_PANEL_STORAGE_VERSION = 25;
const FIRST_VERSION_OPENING_ADDRESSES_ONLY_BY_HAND = 21;

/** Legacy shared review-workspace panel keys are discarded during migration. */
const isPullRequestsPanelKey = (threadKey: string) => threadKey.endsWith(":pull-requests-panel");

export interface ThreadRightPanelState {
  isOpen: boolean;
  activeSurfaceId: string | null;
  surfaces: RightPanelSurface[];
}

interface RightPanelStoreState {
  byThreadKey: Record<string, ThreadRightPanelState>;
  workByGroupId: Record<string, { readonly mine: boolean }>;
  openedWorkByThreadKey: Record<string, ReadonlyArray<string>>;
  setWorkMine: (groupId: string, mine: boolean) => void;
  open: (ref: ScopedThreadRef, kind: RightPanelSingletonKind) => void;
  openWork: (ref: ScopedThreadRef, target: WorkPageTarget) => void;
  openService: (ref: ScopedThreadRef, service: string, url: string) => void;
  /** One Data tab per service, opened from the service's card or the picker; the singleton `data` picker is replaced when it is the one open. */
  openData: (ref: ScopedThreadRef, service: string) => void;
  /** One Board task's own tab, focused when it is already open. */
  openTask: (
    ref: ScopedThreadRef,
    task: { readonly groupId: string; readonly taskId: string },
  ) => void;
  openFile: (ref: ScopedThreadRef, relativePath: string, line?: number) => void;
  openTerminal: (ref: ScopedThreadRef, terminalId: string) => void;
  splitTerminal: (
    ref: ScopedThreadRef,
    surfaceId: string,
    terminalId: string,
    direction?: "horizontal" | "vertical",
  ) => void;
  activateTerminal: (ref: ScopedThreadRef, surfaceId: string, terminalId: string) => void;
  closeTerminal: (ref: ScopedThreadRef, surfaceId: string, terminalId: string) => void;
  activateSurface: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeSurface: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeOtherSurfaces: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeSurfacesToRight: (ref: ScopedThreadRef, surfaceId: string) => void;
  closeAllSurfaces: (ref: ScopedThreadRef) => void;
  /** Puts a closed tab back as it was and shows it (Mod+Shift+T). */
  restoreSurface: (ref: ScopedThreadRef, surface: RightPanelSurface) => void;
  reconcileFileSurfaces: (ref: ScopedThreadRef, workspaceAvailable: boolean) => void;
  show: (ref: ScopedThreadRef) => void;
  close: (ref: ScopedThreadRef) => void;
  toggleVisibility: (ref: ScopedThreadRef) => void;
  toggle: (ref: ScopedThreadRef, kind: RightPanelSingletonKind) => void;
  removeThread: (ref: ScopedThreadRef) => void;
}

const EMPTY_THREAD_STATE: ThreadRightPanelState = {
  isOpen: false,
  activeSurfaceId: null,
  surfaces: [],
};

const singletonSurface = (kind: RightPanelSingletonKind): RightPanelSurface => {
  switch (kind) {
    case "files":
      return { id: "files", kind };
    case "agents":
      return { id: "agents", kind };
    case "zerops":
      return { id: "zerops", kind };
    case "browser":
      return { id: "browser", kind };
    case "mac":
      return { id: "mac", kind };
    case "data":
      return { id: "data", kind };
    case "git":
      return { id: "git", kind };
    case "crew":
      return { id: "crew", kind };
    case "mcp":
      return { id: "mcp", kind };
    case "persona":
      return { id: "persona", kind };
    case "express":
      return { id: "express", kind };
    case "vault":
      return { id: "vault", kind };
    case "overview":
      return { id: "overview", kind };
  }
};

const fileSurface = (
  relativePath: string,
  revealLine: number | null,
  revealRequestId: number,
): RightPanelSurface => ({
  id: `file:${relativePath}`,
  kind: "file",
  relativePath,
  revealLine,
  revealRequestId,
});

const terminalSurface = (terminalId: string): RightPanelSurface => ({
  id: `terminal:${terminalId}`,
  kind: "terminal",
  resourceId: terminalId,
  terminalIds: [terminalId],
  activeTerminalId: terminalId,
});

const upsertSurface = (
  current: ThreadRightPanelState,
  surface: RightPanelSurface,
  { replace = false } = {},
): ThreadRightPanelState => {
  const index = current.surfaces.findIndex((entry) => entry.id === surface.id);
  const surfaces =
    index === -1
      ? [...current.surfaces, surface]
      : replace
        ? current.surfaces.with(index, surface)
        : current.surfaces;
  return { isOpen: true, surfaces, activeSurfaceId: surface.id };
};

const updateThread = (
  byThreadKey: Record<string, ThreadRightPanelState>,
  threadKey: string,
  updater: (current: ThreadRightPanelState) => ThreadRightPanelState,
): Record<string, ThreadRightPanelState> => {
  const current = byThreadKey[threadKey] ?? EMPTY_THREAD_STATE;
  const next = updater(current);
  if (!next.isOpen && next.activeSurfaceId === null && next.surfaces.length === 0) {
    if (!(threadKey in byThreadKey)) return byThreadKey;
    const { [threadKey]: _removed, ...rest } = byThreadKey;
    return rest;
  }
  if (next === current) return byThreadKey;
  return { ...byThreadKey, [threadKey]: next };
};

/**
 * Applies a person's close and remembers the tabs it removed, so they can come
 * back: the one that was showing goes last, so it is the first to return. A
 * terminal's shell ends with its tab, so it is not remembered.
 */
function closeWith(
  set: (update: (state: RightPanelStoreState) => Partial<RightPanelStoreState>) => void,
  get: () => RightPanelStoreState,
  ref: ScopedThreadRef,
  updater: (current: ThreadRightPanelState) => ThreadRightPanelState,
): void {
  const threadKey = scopedThreadKey(ref);
  const before = get().byThreadKey[threadKey];
  set((state) => ({ byThreadKey: updateThread(state.byThreadKey, threadKey, updater) }));
  if (!before) return;
  const after = get().byThreadKey[threadKey];
  const removed = before.surfaces.filter(
    (surface) => !after?.surfaces.some((entry) => entry.id === surface.id),
  );
  const inOrder = [
    ...removed.filter((surface) => surface.id !== before.activeSurfaceId),
    ...removed.filter((surface) => surface.id === before.activeSurfaceId),
  ];
  for (const surface of inOrder) {
    if (surface.kind === "terminal") continue;
    useClosedViewStore.getState().remember({ threadRef: ref, surface });
  }
}

function normalizeRevealLine(line: number | undefined): number | null {
  if (line === undefined || !Number.isFinite(line)) return null;
  return Math.max(1, Math.trunc(line));
}

type PersistedChangeSurface = WorkReference &
  (
    | { readonly id: `draft:${string}`; readonly kind: "draft" }
    | { readonly id: `change:${string}` | `draft:${string}`; readonly kind: "change" }
  ) & { readonly groupId: string };

export function migratePersistedRightPanelState(
  persistedState: unknown,
  /** The version the state was stored at; `undefined` reads it as the current one. */
  version?: number,
): Pick<RightPanelStoreState, "byThreadKey" | "workByGroupId" | "openedWorkByThreadKey"> {
  const dropsAddressTabs =
    version !== undefined && version < FIRST_VERSION_OPENING_ADDRESSES_ONLY_BY_HAND;
  if (!persistedState || typeof persistedState !== "object") {
    return { byThreadKey: {}, workByGroupId: {}, openedWorkByThreadKey: {} };
  }
  const openedWorkByThreadKey =
    "openedWorkByThreadKey" in persistedState &&
    persistedState.openedWorkByThreadKey &&
    typeof persistedState.openedWorkByThreadKey === "object"
      ? Object.fromEntries(
          Object.entries(persistedState.openedWorkByThreadKey).flatMap(([key, value]) =>
            Array.isArray(value)
              ? [
                  [
                    key,
                    value.filter((entry): entry is string => typeof entry === "string"),
                  ] as const,
                ]
              : [],
          ),
        )
      : {};
  const byThreadKey =
    "byThreadKey" in persistedState &&
    persistedState.byThreadKey &&
    typeof persistedState.byThreadKey === "object"
      ? Object.fromEntries(
          Object.entries(
            persistedState.byThreadKey as Record<
              string,
              Omit<ThreadRightPanelState, "surfaces"> & {
                surfaces: Array<RightPanelSurface | PersistedChangeSurface>;
              }
            >,
          )
            .filter(([threadKey]) => !isPullRequestsPanelKey(threadKey))
            .map(([threadKey, threadState]) => {
              const validThreadState =
                threadState && typeof threadState === "object" ? threadState : null;
              const storedActiveSurfaceId = validThreadState?.activeSurfaceId;
              const openedWork = new Set(openedWorkByThreadKey[threadKey]);
              const workBySavedId = new Map<string, WorkSurface>();
              const migratedSurfaces = Array.isArray(validThreadState?.surfaces)
                ? validThreadState.surfaces.flatMap<RightPanelSurface>((surface) => {
                    const kind = (surface as { kind?: string }).kind;
                    if (kind === "diff") return [{ id: "git", kind: "git" }];
                    if (surface.kind === "draft" || surface.kind === "change") {
                      const { groupId, repository, number } = surface;
                      if (
                        typeof groupId !== "string" ||
                        groupId === "" ||
                        typeof repository !== "string" ||
                        repository === "" ||
                        !Number.isSafeInteger(number) ||
                        number < 1
                      )
                        return [];
                      const work = { repository, number };
                      const page = workSurface({ groupId, tab: "draft", work });
                      workBySavedId.set(surface.id, page);
                      openedWork.add(workPageWorkKey(groupId, work));
                      return [page];
                    }
                    if (surface.kind === "work") workBySavedId.set(surface.id, surface);
                    if (
                      kind !== undefined &&
                      DROPPED_RIGHT_PANEL_KINDS.includes(
                        kind as (typeof DROPPED_RIGHT_PANEL_KINDS)[number],
                      )
                    ) {
                      return [];
                    }
                    if (surface.kind === "data" && surface.id !== "data") {
                      if (
                        !("service" in surface) ||
                        typeof surface.service !== "string" ||
                        surface.service === "" ||
                        surface.id !== `data:${surface.service}`
                      )
                        return [];
                    }
                    if (surface.kind === "browser" && surface.id !== "browser") {
                      if (
                        dropsAddressTabs ||
                        !("url" in surface) ||
                        typeof surface.url !== "string" ||
                        !isBrowsableUrl(surface.url) ||
                        !("service" in surface) ||
                        typeof surface.service !== "string" ||
                        surface.id !== `service:${surface.service}`
                      )
                        return [];
                    }
                    if (surface.kind === "file") {
                      const revealLine =
                        typeof surface.revealLine === "number" &&
                        Number.isFinite(surface.revealLine)
                          ? Math.max(1, Math.trunc(surface.revealLine))
                          : null;
                      const revealRequestId =
                        typeof surface.revealRequestId === "number" &&
                        Number.isSafeInteger(surface.revealRequestId) &&
                        surface.revealRequestId >= 0
                          ? surface.revealRequestId
                          : 0;
                      return [{ ...surface, revealLine, revealRequestId }];
                    }
                    if (surface.kind !== "terminal") return [surface];
                    if (
                      !("resourceId" in surface) ||
                      typeof surface.resourceId !== "string" ||
                      surface.id !== `terminal:${surface.resourceId}`
                    ) {
                      return [];
                    }
                    const terminalIds =
                      "terminalIds" in surface && Array.isArray(surface.terminalIds)
                        ? [
                            ...new Set(
                              surface.terminalIds.filter(
                                (terminalId): terminalId is string =>
                                  typeof terminalId === "string",
                              ),
                            ),
                          ]
                        : [surface.resourceId];
                    const activeTerminalId =
                      "activeTerminalId" in surface &&
                      typeof surface.activeTerminalId === "string" &&
                      terminalIds.includes(surface.activeTerminalId)
                        ? surface.activeTerminalId
                        : (terminalIds[0] ?? surface.resourceId);
                    return [
                      {
                        ...surface,
                        terminalIds: terminalIds.length > 0 ? terminalIds : [surface.resourceId],
                        activeTerminalId,
                      },
                    ];
                  })
                : [];
              if (openedWork.size > 0) openedWorkByThreadKey[threadKey] = [...openedWork];
              const activeWork =
                storedActiveSurfaceId == null
                  ? undefined
                  : workBySavedId.get(storedActiveSurfaceId);
              // Keep the active work, or the existing Work selection if a legacy tab was in the background.
              const surfaces = migratedSurfaces
                .filter(
                  (surface, index) =>
                    migratedSurfaces.findIndex((entry) => entry.id === surface.id) === index,
                )
                .map((surface) =>
                  activeWork?.id === surface.id
                    ? activeWork
                    : (workBySavedId.get(surface.id) ?? surface),
                );
              const rawActiveSurfaceId =
                activeWork?.id ??
                (storedActiveSurfaceId === "diff" ? "git" : storedActiveSurfaceId);
              const persistedActiveSurfaceId = surfaces.some(
                (surface) => surface.id === rawActiveSurfaceId,
              )
                ? (rawActiveSurfaceId ?? null)
                : null;
              // A migration that dropped every surface (e.g. plan-only panels
              // in v9) must not reopen an empty panel.
              const isOpen =
                surfaces.length > 0 &&
                (typeof validThreadState?.isOpen === "boolean"
                  ? validThreadState.isOpen
                  : persistedActiveSurfaceId !== null);
              // An open panel needs an active surface: if migration dropped
              // the persisted one (e.g. plan was active), fall back to the
              // first survivor instead of rendering an open empty panel.
              const activeSurfaceId =
                persistedActiveSurfaceId ?? (isOpen ? (surfaces[0]?.id ?? null) : null);
              return [threadKey, { isOpen, surfaces, activeSurfaceId }];
            }),
        )
      : {};
  const workByGroupId =
    "workByGroupId" in persistedState &&
    persistedState.workByGroupId &&
    typeof persistedState.workByGroupId === "object"
      ? Object.fromEntries(
          Object.entries(persistedState.workByGroupId as Record<string, unknown>).flatMap(
            ([groupId, value]) =>
              value &&
              typeof value === "object" &&
              "mine" in value &&
              typeof value.mine === "boolean"
                ? [[groupId, { mine: value.mine }] as const]
                : [],
          ),
        )
      : {};
  return { byThreadKey, workByGroupId, openedWorkByThreadKey };
}

export const useRightPanelStore = create<RightPanelStoreState>()(
  persist(
    (set, get) => ({
      byThreadKey: {},
      workByGroupId: {},
      openedWorkByThreadKey: {},
      setWorkMine: (groupId, mine) =>
        set((state) => ({ workByGroupId: { ...state.workByGroupId, [groupId]: { mine } } })),
      open: (ref, kind) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            upsertSurface(current, singletonSurface(kind)),
          ),
        })),
      openWork: (ref, target) =>
        set((state) => {
          const { groupId, work } = target;
          const threadKey = scopedThreadKey(ref);
          const byThreadKey = updateThread(state.byThreadKey, threadKey, (current) => {
            const surface = workSurface(target);
            return upsertSurface(current, surface, { replace: true });
          });
          if (work === undefined || "taskId" in work) return { byThreadKey };
          const key = workPageWorkKey(groupId, work);
          const opened = state.openedWorkByThreadKey[threadKey] ?? [];
          return opened.includes(key)
            ? { byThreadKey }
            : {
                byThreadKey,
                openedWorkByThreadKey: {
                  ...state.openedWorkByThreadKey,
                  [threadKey]: [...opened, key],
                },
              };
        }),
      openService: (ref, service, url) => {
        if (!isBrowsableUrl(url)) return;
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const sameOrigin = current.surfaces.find(
              (entry) =>
                entry.kind === "browser" &&
                "url" in entry &&
                new URL(entry.url).origin === new URL(url).origin,
            );
            const surface: RightPanelSurface = {
              id: `service:${service}`,
              kind: "browser",
              service,
              url,
            };
            return {
              isOpen: true,
              activeSurfaceId: surface.id,
              surfaces: current.surfaces.some(
                (entry) => entry.id === surface.id || entry.id === sameOrigin?.id,
              )
                ? current.surfaces
                    .filter(
                      (entry) =>
                        entry.id !== sameOrigin?.id ||
                        entry.id === surface.id ||
                        !current.surfaces.some((other) => other.id === surface.id),
                    )
                    .map((entry) =>
                      entry.id === surface.id || entry.id === sameOrigin?.id ? surface : entry,
                    )
                : [...current.surfaces, surface],
            };
          }),
        }));
      },
      openTask: (ref, task) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            upsertSurface(current, {
              id: `task:${task.groupId}:${task.taskId}`,
              kind: "task",
              groupId: task.groupId,
              taskId: task.taskId,
            }),
          ),
        })),
      openData: (ref, service) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface: RightPanelSurface = { id: `data:${service}`, kind: "data", service };
            if (current.surfaces.some((entry) => entry.id === surface.id)) {
              return { ...current, isOpen: true, activeSurfaceId: surface.id };
            }
            // The picker (singleton `data`) hands over to the tab it opened.
            const pickerIndex = current.surfaces.findIndex((entry) => entry.id === "data");
            const surfaces =
              pickerIndex === -1
                ? [...current.surfaces, surface]
                : current.surfaces.map((entry, index) => (index === pickerIndex ? surface : entry));
            return { isOpen: true, activeSurfaceId: surface.id, surfaces };
          }),
        })),
      openFile: (ref, requestedPath, line) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            if (requestedPath === ".") {
              return upsertSurface(current, singletonSurface("files"));
            }
            // Workspace entry paths use '/', including on Windows. A folder link
            // ends in one; the tree names the folder without it.
            const relativePath = /^[A-Za-z]:\/+$/.test(requestedPath)
              ? requestedPath
              : requestedPath.replace(/\/+$/, "") || requestedPath;
            const withoutStandaloneExplorer = current.surfaces.filter(
              (surface) => surface.kind !== "files",
            );
            const surfaceId = `file:${relativePath}` as const;
            const existing = withoutStandaloneExplorer.find(
              (surface): surface is Extract<RightPanelSurface, { kind: "file" }> =>
                surface.id === surfaceId && surface.kind === "file",
            );
            const surface = fileSurface(
              relativePath,
              normalizeRevealLine(line),
              (existing?.revealRequestId ?? 0) + 1,
            );
            return {
              isOpen: true,
              activeSurfaceId: surface.id,
              surfaces: existing
                ? withoutStandaloneExplorer.map((entry) =>
                    entry.id === surface.id ? surface : entry,
                  )
                : [...withoutStandaloneExplorer, surface],
            };
          }),
        })),
      openTerminal: (ref, terminalId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            upsertSurface(current, terminalSurface(terminalId)),
          ),
        })),
      splitTerminal: (ref, surfaceId, terminalId, direction = "horizontal") =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => ({
            ...current,
            isOpen: true,
            activeSurfaceId: surfaceId,
            surfaces: current.surfaces.map((surface) => {
              if (surface.id !== surfaceId || surface.kind !== "terminal") return surface;
              const { splitDirection: _splitDirection, ...baseSurface } = surface;
              return {
                ...baseSurface,
                terminalIds: surface.terminalIds.includes(terminalId)
                  ? surface.terminalIds
                  : [...surface.terminalIds, terminalId],
                activeTerminalId: terminalId,
                ...(direction === "vertical" ? { splitDirection: "vertical" as const } : {}),
              };
            }),
          })),
        })),
      activateTerminal: (ref, surfaceId, terminalId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => ({
            ...current,
            activeSurfaceId: surfaceId,
            surfaces: current.surfaces.map((surface) =>
              surface.id === surfaceId &&
              surface.kind === "terminal" &&
              surface.terminalIds.includes(terminalId)
                ? { ...surface, activeTerminalId: terminalId }
                : surface,
            ),
          })),
        })),
      closeTerminal: (ref, surfaceId, terminalId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface = current.surfaces.find(
              (entry) => entry.id === surfaceId && entry.kind === "terminal",
            );
            if (!surface || surface.kind !== "terminal") return current;
            const terminalIds = surface.terminalIds.filter((id) => id !== terminalId);
            if (terminalIds.length === 0) {
              const index = current.surfaces.findIndex((entry) => entry.id === surfaceId);
              const surfaces = current.surfaces.filter((entry) => entry.id !== surfaceId);
              const fallback = surfaces[Math.min(index, surfaces.length - 1)] ?? null;
              return {
                ...current,
                isOpen: surfaces.length > 0 && current.isOpen,
                surfaces,
                activeSurfaceId:
                  current.activeSurfaceId === surfaceId
                    ? (fallback?.id ?? null)
                    : current.activeSurfaceId,
              };
            }
            return {
              ...current,
              surfaces: current.surfaces.map((entry) =>
                entry.id === surfaceId && entry.kind === "terminal"
                  ? {
                      ...entry,
                      terminalIds,
                      activeTerminalId:
                        entry.activeTerminalId === terminalId
                          ? (terminalIds.at(-1) ?? terminalIds[0]!)
                          : entry.activeTerminalId,
                    }
                  : entry,
              ),
            };
          }),
        })),
      activateSurface: (ref, surfaceId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.surfaces.some((surface) => surface.id === surfaceId)
              ? { ...current, isOpen: true, activeSurfaceId: surfaceId }
              : current,
          ),
        })),
      closeSurface: (ref, surfaceId) =>
        closeWith(set, get, ref, (current) => {
          const index = current.surfaces.findIndex((surface) => surface.id === surfaceId);
          if (index < 0) return current;
          const surfaces = current.surfaces.filter((surface) => surface.id !== surfaceId);
          if (current.activeSurfaceId !== surfaceId) {
            return { ...current, isOpen: surfaces.length > 0 && current.isOpen, surfaces };
          }
          const fallback = surfaces[Math.min(index, surfaces.length - 1)] ?? null;
          return {
            ...current,
            isOpen: surfaces.length > 0 && current.isOpen,
            surfaces,
            activeSurfaceId: fallback?.id ?? null,
          };
        }),
      closeOtherSurfaces: (ref, surfaceId) =>
        closeWith(set, get, ref, (current) => {
          const surface = current.surfaces.find((entry) => entry.id === surfaceId);
          if (!surface || current.surfaces.length === 1) return current;
          return {
            ...current,
            isOpen: true,
            surfaces: [surface],
            activeSurfaceId: surface.id,
          };
        }),
      closeSurfacesToRight: (ref, surfaceId) =>
        closeWith(set, get, ref, (current) => {
          const index = current.surfaces.findIndex((surface) => surface.id === surfaceId);
          if (index < 0 || index === current.surfaces.length - 1) return current;
          const surfaces = current.surfaces.slice(0, index + 1);
          const activeStillExists = surfaces.some(
            (surface) => surface.id === current.activeSurfaceId,
          );
          return {
            ...current,
            surfaces,
            activeSurfaceId: activeStillExists ? current.activeSurfaceId : surfaceId,
          };
        }),
      closeAllSurfaces: (ref) =>
        closeWith(set, get, ref, (current) =>
          current.surfaces.length === 0
            ? current
            : { ...current, isOpen: false, surfaces: [], activeSurfaceId: null },
        ),
      restoreSurface: (ref, surface) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            upsertSurface(current, surface),
          ),
        })),
      reconcileFileSurfaces: (ref, workspaceAvailable) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            if (workspaceAvailable) return current;
            const surfaces = current.surfaces.filter(
              (surface) => surface.kind !== "files" && surface.kind !== "file",
            );
            if (surfaces.length === current.surfaces.length) return current;
            const activeStillExists = surfaces.some(
              (surface) => surface.id === current.activeSurfaceId,
            );
            return {
              ...current,
              isOpen: surfaces.length > 0 ? current.isOpen : false,
              surfaces,
              activeSurfaceId: activeStillExists
                ? current.activeSurfaceId
                : (surfaces.at(-1)?.id ?? null),
            };
          }),
        })),
      show: (ref) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.isOpen ? current : { ...current, isOpen: true },
          ),
        })),
      close: (ref) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.isOpen ? { ...current, isOpen: false } : current,
          ),
        })),
      toggleVisibility: (ref) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => ({
            ...current,
            isOpen: !current.isOpen,
          })),
        })),
      toggle: (ref, kind) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const active = current.surfaces.find(
              (surface) => surface.id === current.activeSurfaceId,
            );
            if (current.isOpen && active?.kind === kind) {
              return { ...current, isOpen: false };
            }
            return upsertSurface(current, singletonSurface(kind));
          }),
        })),
      removeThread: (ref) =>
        set((state) => {
          const threadKey = scopedThreadKey(ref);
          if (!(threadKey in state.byThreadKey) && !(threadKey in state.openedWorkByThreadKey))
            return state;
          const { [threadKey]: _removed, ...rest } = state.byThreadKey;
          const { [threadKey]: _opened, ...openedWork } = state.openedWorkByThreadKey;
          return { byThreadKey: rest, openedWorkByThreadKey: openedWork };
        }),
    }),
    {
      name: RIGHT_PANEL_STORAGE_KEY,
      version: RIGHT_PANEL_STORAGE_VERSION,
      skipHydration: true,
      storage: createJSONStorage(() => storage, {
        // A release step and a look belong to the open Work page.
        replacer: (key, value: unknown) =>
          key === "mergedStep" || key === "look" ? undefined : value,
      }),
      partialize: (state) => ({
        byThreadKey: state.byThreadKey,
        workByGroupId: state.workByGroupId,
        openedWorkByThreadKey: state.openedWorkByThreadKey,
      }),
      migrate: migratePersistedRightPanelState,
    },
  ),
);

export function selectThreadRightPanelState(
  byThreadKey: Record<string, ThreadRightPanelState>,
  ref: ScopedThreadRef | null | undefined,
): ThreadRightPanelState {
  if (!ref) return EMPTY_THREAD_STATE;
  return byThreadKey[scopedThreadKey(ref)] ?? EMPTY_THREAD_STATE;
}

onAccountLifetimeOpen(() => {
  void useRightPanelStore.persist.rehydrate();
});
onAccountLifetimeClose(() => {
  resettingAccount = true;
  try {
    useRightPanelStore.setState(useRightPanelStore.getInitialState(), true);
  } finally {
    resettingAccount = false;
  }
});
