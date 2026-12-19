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
import type { AddressCopy } from "@t3tools/client-runtime/zerops/addressFirst";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import {
  ForwardCompatibleArray,
  ForwardCompatibleRecord,
  NonNegativeInt,
  PositiveInt,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { create } from "zustand";

import { useClosedViewStore } from "./closedViewStore";
import { storedStore } from "./lib/storedState";

const singleton = <Kind extends string>(kind: Kind) =>
  Schema.Struct({ id: Schema.Literal(kind), kind: Schema.Literal(kind) });

const TerminalSurface = Schema.Struct({
  id: Schema.TemplateLiteral(["terminal:", Schema.String]),
  kind: Schema.Literal("terminal"),
  resourceId: Schema.NonEmptyString,
  terminalIds: Schema.mutable(Schema.UniqueArray(Schema.NonEmptyString)),
  activeTerminalId: Schema.String,
  splitDirection: Schema.optionalKey(Schema.Literals(["horizontal", "vertical"])),
}).check(
  Schema.makeFilter(
    ({ id, resourceId, terminalIds, activeTerminalId }) =>
      id === `terminal:${resourceId}` && terminalIds.includes(activeTerminalId),
  ),
);

const FileSurface = Schema.Struct({
  id: Schema.TemplateLiteral(["file:", Schema.String]),
  kind: Schema.Literal("file"),
  relativePath: Schema.NonEmptyString,
  revealLine: Schema.NullOr(PositiveInt),
  revealRequestId: NonNegativeInt,
}).check(Schema.makeFilter(({ id, relativePath }) => id === `file:${relativePath}`));

/**
 * The panel's one browser: the address it shows, switched in place by its Mate bar. Without one it
 * shows the conversation's first address (`firstAddress`).
 */
/** A change of the application by its number: a change tab's, a Draft copy's. */
const changeNumber = { number: PositiveInt };

const BrowserSurface = Schema.Struct({
  id: Schema.Literal("browser"),
  kind: Schema.Literal("browser"),
  url: Schema.optionalKey(Schema.String.check(Schema.makeFilter(isBrowsableUrl))),
  /**
   * The Draft copy it was opened on (`BrowserCopy`): it follows that Draft's part once the copy no
   * longer serves it (`copyFollow`); a switch to another address names that address's copy, or none.
   */
  copy: Schema.optionalKey(
    Schema.Struct({
      ...changeNumber,
      acquiredAt: Schema.optionalKey(Schema.String),
      part: Schema.optionalKey(Schema.String),
    }),
  ),
});

const DataSurface = Schema.Struct({
  id: Schema.TemplateLiteral(["data:", Schema.String]),
  kind: Schema.Literal("data"),
  service: Schema.NonEmptyString,
}).check(Schema.makeFilter(({ id, service }) => id === `data:${service}`));

const changeSurfaceId = ({ groupId, number }: { groupId: string; number: number }) =>
  `change:${groupId}:${number}` as const;

// A Draft is no tab of its own: the browser draws it (`linkOpening`); a stored Draft tab is dropped.
const ChangeSurface = Schema.Struct({
  id: Schema.TemplateLiteral(["change:", Schema.String]),
  kind: Schema.Literal("change"),
  groupId: Schema.NonEmptyString,
  ...changeNumber,
}).check(Schema.makeFilter((surface) => surface.id === changeSurfaceId(surface)));

const SingletonSurface = Schema.Union([
  singleton("files"),
  singleton("agents"),
  singleton("mac"),
  singleton("data"),
  singleton("git"),
  singleton("crew"),
  singleton("mcp"),
  singleton("persona"),
  singleton("express"),
  singleton("vault"),
  singleton("services"),
  singleton("overview"),
]);

const Surface = Schema.Union([
  ...SingletonSurface.members,
  BrowserSurface,
  TerminalSurface,
  FileSurface,
  DataSurface,
  ChangeSurface,
]);

export type RightPanelSurface = typeof Surface.Type;
type SingletonSurfaceKind = (typeof SingletonSurface.Type)["kind"] | "browser";

const ThreadPanelFields = Schema.Struct({
  isOpen: Schema.Boolean,
  activeSurfaceId: Schema.NullOr(Schema.String),
  surfaces: ForwardCompatibleArray(Surface),
});

const ThreadPanel = ThreadPanelFields.pipe(
  Schema.decodeTo(
    Schema.toType(ThreadPanelFields),
    SchemaTransformation.transform({
      decode: (panel): typeof ThreadPanelFields.Type => {
        const ids = new Set<string>();
        const surfaces = panel.surfaces.filter(({ id }) => {
          if (ids.has(id)) return false;
          ids.add(id);
          return true;
        });
        const isOpen = panel.isOpen && surfaces.length > 0;
        const savedActiveId =
          panel.activeSurfaceId !== null && ids.has(panel.activeSurfaceId)
            ? panel.activeSurfaceId
            : null;
        const fallbackId = isOpen ? surfaces[0]?.id : undefined;
        return { isOpen, activeSurfaceId: savedActiveId ?? fallbackId ?? null, surfaces };
      },
      encode: (panel) => panel,
    }),
  ),
);

export type ThreadRightPanelState = typeof ThreadPanel.Type;

const ThreadPanels = ForwardCompatibleRecord(ThreadPanel);
type ThreadPanels = typeof ThreadPanels.Type;

interface RightPanelStoreState {
  byThreadKey: ThreadPanels;
  open: (ref: ScopedThreadRef, kind: SingletonSurfaceKind) => void;
  /**
   * Shows an address in the panel's one browser at the page given (`url` keeps its path, query and
   * fragment) and focuses it; `copy` is the Draft copy it opens on (`linkOpening`).
   */
  openSite: (ref: ScopedThreadRef, url: string, copy?: AddressCopy) => void;
  /**
   * Every browser tab at `url` opened on no copy keeps `copy`, the one its address served when it
   * was shown (`tabCopy`), so it follows that Draft once the copy is gone.
   */
  keepCopy: (url: string, copy: AddressCopy) => void;
  /** One Data tab per service, opened from the service's card or the picker; the singleton `data` picker is replaced when it is the one open. */
  openData: (ref: ScopedThreadRef, service: string) => void;
  /** One change's own tab, focused when it is already open. */
  openChange: (
    ref: ScopedThreadRef,
    change: { readonly groupId: string; readonly number: number },
  ) => void;
  openFile: (ref: ScopedThreadRef, relativePath: string, line?: number) => void;
  /** Drops a file tab's line reveal once the person dismisses it, only while it is still `revealRequestId`. */
  settleFileReveal: (ref: ScopedThreadRef, relativePath: string, revealRequestId: number) => void;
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
  toggle: (ref: ScopedThreadRef, kind: SingletonSurfaceKind) => void;
  removeThread: (ref: ScopedThreadRef) => void;
}

const EMPTY_THREAD_STATE: ThreadRightPanelState = {
  isOpen: false,
  activeSurfaceId: null,
  surfaces: [],
};

const singletonSurface = (kind: SingletonSurfaceKind): RightPanelSurface => {
  switch (kind) {
    case "files":
      return { id: "files", kind };
    case "agents":
      return { id: "agents", kind };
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
    case "services":
      return { id: "services", kind };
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
  activate = true,
): ThreadRightPanelState => ({
  isOpen: true,
  surfaces: current.surfaces.some((entry) => entry.id === surface.id)
    ? current.surfaces
    : [...current.surfaces, surface],
  activeSurfaceId: activate ? surface.id : current.activeSurfaceId,
});

const updateThread = (
  byThreadKey: ThreadPanels,
  threadKey: string,
  updater: (current: ThreadRightPanelState) => ThreadRightPanelState,
): ThreadPanels => {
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

export const useRightPanelStore = create<RightPanelStoreState>()(
  storedStore(
    "t3code:right-panel-state:v3",
    {
      byThreadKey: ThreadPanels,
    },
    (set, get) => ({
      byThreadKey: {},
      open: (ref, kind) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            upsertSurface(current, singletonSurface(kind)),
          ),
        })),
      openSite: (ref, url, copy) => {
        if (!isBrowsableUrl(url)) return;
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface: RightPanelSurface = {
              id: "browser",
              kind: "browser",
              url,
              ...(copy === undefined ? {} : { copy }),
            };
            const shown = current.surfaces.some((entry) => entry.id === surface.id);
            return {
              isOpen: true,
              activeSurfaceId: surface.id,
              surfaces: shown
                ? current.surfaces.map((entry) => (entry.id === surface.id ? surface : entry))
                : [...current.surfaces, surface],
            };
          }),
        }));
      },
      keepCopy: (url, copy) =>
        set((state) => {
          const keeps = (entry: RightPanelSurface) =>
            entry.kind === "browser" && entry.url === url && entry.copy === undefined;
          if (!Object.values(state.byThreadKey).some(({ surfaces }) => surfaces.some(keeps)))
            return state;
          const byThreadKey = Object.fromEntries(
            Object.entries(state.byThreadKey).map(([key, panel]) => [
              key,
              panel.surfaces.some(keeps)
                ? {
                    ...panel,
                    surfaces: panel.surfaces.map((entry) =>
                      keeps(entry) ? { ...entry, copy } : entry,
                    ),
                  }
                : panel,
            ]),
          );
          return { byThreadKey };
        }),
      openChange: (ref, change) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface: RightPanelSurface = {
              id: changeSurfaceId(change),
              kind: "change",
              groupId: change.groupId,
              number: change.number,
            };
            // A change already open is focused rather than opened twice; the
            // Git tab is left alone, because the list and one change are two
            // different things to be looking at.
            if (current.surfaces.some((entry) => entry.id === surface.id)) {
              return { ...current, isOpen: true, activeSurfaceId: surface.id };
            }
            return {
              isOpen: true,
              activeSurfaceId: surface.id,
              surfaces: [...current.surfaces, surface],
            };
          }),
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
      settleFileReveal: (ref, relativePath, revealRequestId) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const existing = current.surfaces.find(
              (surface): surface is Extract<RightPanelSurface, { kind: "file" }> =>
                surface.id === `file:${relativePath}` && surface.kind === "file",
            );
            if (
              !existing ||
              existing.revealLine === null ||
              existing.revealRequestId !== revealRequestId
            )
              return current;
            return {
              ...current,
              surfaces: current.surfaces.map((surface) =>
                surface === existing ? { ...existing, revealLine: null } : surface,
              ),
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
          if (!(threadKey in state.byThreadKey)) return state;
          const { [threadKey]: _removed, ...rest } = state.byThreadKey;
          return { byThreadKey: rest };
        }),
    }),
  ),
);

export function selectThreadRightPanelState(
  byThreadKey: ThreadPanels,
  ref: ScopedThreadRef | null | undefined,
): ThreadRightPanelState {
  if (!ref) return EMPTY_THREAD_STATE;
  return byThreadKey[scopedThreadKey(ref)] ?? EMPTY_THREAD_STATE;
}
