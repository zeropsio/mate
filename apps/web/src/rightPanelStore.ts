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

import { storedStore, storedValue } from "./lib/storedState";
import { pressAddress } from "./zerops/pressedAddress";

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
      number: PositiveInt,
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

/**
 * One design's canvas: its folder in the Mate's workspace (`app/design/checkout`). The singleton
 * `design` is the way in, which lists the designs or starts the first.
 */
const DesignSurface = Schema.Struct({
  id: Schema.TemplateLiteral(["design:", Schema.String]),
  kind: Schema.Literal("design"),
  path: Schema.NonEmptyString,
  /** Its design.json name, as last read: the tab says it; the folder's last segment until then. */
  name: Schema.optionalKey(Schema.String),
}).check(Schema.makeFilter(({ id, path }) => id === `design:${path}`));

/** The way in to the Mate's designs: their list, or a new design's start. */
const DesignWayInSurface = Schema.Struct({
  id: Schema.Literal("design"),
  kind: Schema.Literal("design"),
  /** A new design being started here, and the name typed for it so far: it outlives the tab's page. */
  starting: Schema.optionalKey(Schema.Struct({ name: Schema.String })),
});

const SingletonSurface = Schema.Union([
  singleton("files"),
  singleton("agents"),
  singleton("computer"),
  singleton("data"),
  singleton("git"),
  singleton("crew"),
  singleton("mcp"),
  singleton("persona"),
  singleton("express"),
  DesignWayInSurface,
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
  DesignSurface,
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

/**
 * The conversation whose panel the person gave the whole row (its maximise press), or null: a
 * reload finds the panel as wide as they left it.
 */
export const maximizedPanelPreference = storedValue(
  "t3code:right-panel-maximized",
  Schema.NullOr(Schema.String),
  null,
);
type ThreadPanels = typeof ThreadPanels.Type;

interface RightPanelStoreState {
  byThreadKey: ThreadPanels;
  /**
   * The conversations whose design, too wide to stand beside them, stepped aside for them
   * (`ChatView`'s narrow rule). Not kept over a reload; any opening of a design brings it back.
   */
  chatOverDesign: Readonly<Record<string, true>>;
  /** The narrow row goes to the conversation (`true`) or back to its design. */
  setChatOverDesign: (ref: ScopedThreadRef, chat: boolean) => void;
  open: (ref: ScopedThreadRef, kind: SingletonSurfaceKind) => void;
  /**
   * Shows an address in the panel's one browser at the page given (`url` keeps its path, query and
   * fragment) and focuses it; `copy` is the Draft copy it opens on (`linkOpening`).
   */
  openSite: (ref: ScopedThreadRef, url: string, copy?: AddressCopy) => void;
  /** The panel's one browser on a change with no address yet: it says how that stands, and follows it. */
  openBrowserOn: (ref: ScopedThreadRef, copy: AddressCopy) => void;
  /**
   * Every browser tab at `url` opened on no copy keeps `copy`, the one its address served when it
   * was shown (`tabCopy`), so it follows that Draft once the copy is gone.
   */
  keepCopy: (url: string, copy: AddressCopy) => void;
  /** One Data tab per service, opened from the service's card or the picker; the singleton `data` picker is replaced when it is the one open. */
  openData: (ref: ScopedThreadRef, service: string) => void;
  /** The list of designs as a tab of its own, beside every design open here: the one picked opens in its place. */
  addDesign: (ref: ScopedThreadRef) => void;
  /** One tab per design; the way in (singleton `design`) hands over to the tab it opened. */
  openDesign: (ref: ScopedThreadRef, path: string, name?: string) => void;
  /** A design's tab beside the others, the one in front staying there: another window's turn. */
  openDesignBehind: (ref: ScopedThreadRef, path: string) => void;
  /** Back from a design to the list: its own tab becomes the way in, where it stood. */
  designBack: (ref: ScopedThreadRef, path: string) => void;
  /** A design's tab takes the name its design.json says, once read. */
  nameDesign: (ref: ScopedThreadRef, path: string, name: string) => void;
  /** The way in shows a new design's start with the name typed so far, or (null) the list. */
  startDesign: (ref: ScopedThreadRef, starting: { readonly name: string } | null) => void;
  /**
   * A design moved: its tab, in every conversation of the Mate (`ref`'s environment), becomes the
   * tab of its new place, where the old one stood.
   */
  designMoved: (ref: ScopedThreadRef, from: string, to: string, name?: string) => void;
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
    case "computer":
      return { id: "computer", kind };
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
    case "design":
      return { id: "design", kind };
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

/** Applies a person's close to the conversation's tabs. */
function closeWith(
  set: (update: (state: RightPanelStoreState) => Partial<RightPanelStoreState>) => void,
  ref: ScopedThreadRef,
  updater: (current: ThreadRightPanelState) => ThreadRightPanelState,
): void {
  set((state) => ({ byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), updater) }));
}

function normalizeRevealLine(line: number | undefined): number | null {
  if (line === undefined || !Number.isFinite(line)) return null;
  return Math.max(1, Math.trunc(line));
}

/** `chatOverDesign` with `ref`'s conversation given the narrow row or not; the same object if unchanged. */
function withChat(
  over: Readonly<Record<string, true>>,
  ref: ScopedThreadRef,
  chat: boolean,
): Readonly<Record<string, true>> {
  const key = scopedThreadKey(ref);
  if ((over[key] === true) === chat) return over;
  if (chat) return { ...over, [key]: true };
  const { [key]: _gone, ...rest } = over;
  return rest;
}

export const useRightPanelStore = create<RightPanelStoreState>()(
  storedStore(
    "t3code:right-panel-state:v3",
    {
      byThreadKey: ThreadPanels,
    },
    (set) => ({
      byThreadKey: {},
      chatOverDesign: {},
      setChatOverDesign: (ref, chat) =>
        set((state) => ({ chatOverDesign: withChat(state.chatOverDesign, ref, chat) })),
      open: (ref, kind) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            // The design this window had open here comes back; with none, the list. Never one by
            // itself: the only design may be somebody else's.
            const had =
              kind === "design"
                ? current.surfaces.findLast(
                    (entry) => entry.kind === "design" && entry.id !== "design",
                  )
                : undefined;
            return had === undefined
              ? upsertSurface(current, singletonSurface(kind))
              : { ...current, isOpen: true, activeSurfaceId: had.id };
          }),
          ...(kind === "design"
            ? { chatOverDesign: withChat(state.chatOverDesign, ref, false) }
            : {}),
        })),
      openBrowserOn: (ref, copy) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface: RightPanelSurface = { id: "browser", kind: "browser", copy };
            return {
              isOpen: true,
              activeSurfaceId: surface.id,
              surfaces: current.surfaces.some((entry) => entry.id === surface.id)
                ? current.surfaces.map((entry) => (entry.id === surface.id ? surface : entry))
                : [...current.surfaces, surface],
            };
          }),
        })),
      openSite: (ref, url, copy) => {
        if (!isBrowsableUrl(url)) return;
        pressAddress(url);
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
      openData: (ref, service) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface: RightPanelSurface = { id: `data:${service}`, kind: "data", service };
            // The picker (singleton `data`) hands over to the tab it opened, or to the one that
            // stands open already: one tab per database.
            if (current.surfaces.some((entry) => entry.id === surface.id)) {
              return {
                isOpen: true,
                activeSurfaceId: surface.id,
                surfaces: current.surfaces.filter((entry) => entry.id !== "data"),
              };
            }
            const pickerIndex = current.surfaces.findIndex((entry) => entry.id === "data");
            const surfaces =
              pickerIndex === -1
                ? [...current.surfaces, surface]
                : current.surfaces.map((entry, index) => (index === pickerIndex ? surface : entry));
            return { isOpen: true, activeSurfaceId: surface.id, surfaces };
          }),
        })),
      designBack: (ref, path) =>
        set((state) => ({
          chatOverDesign: withChat(state.chatOverDesign, ref, false),
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const wayIn: RightPanelSurface = { id: "design", kind: "design" };
            const surfaces = current.surfaces
              .filter((entry) => entry.id !== wayIn.id)
              .map((entry) => (entry.id === `design:${path}` ? wayIn : entry));
            return {
              isOpen: true,
              activeSurfaceId: wayIn.id,
              surfaces: surfaces.some((entry) => entry.id === wayIn.id)
                ? surfaces
                : [...surfaces, wayIn],
            };
          }),
        })),
      startDesign: (ref, starting) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.surfaces.some((entry) => entry.id === "design")
              ? {
                  ...current,
                  surfaces: current.surfaces.map((entry) =>
                    entry.id !== "design"
                      ? entry
                      : starting === null
                        ? { id: "design", kind: "design" }
                        : { id: "design", kind: "design", starting: { name: starting.name } },
                  ),
                }
              : current,
          ),
        })),
      nameDesign: (ref, path, name) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.surfaces.some(
              (entry) =>
                entry.kind === "design" &&
                "path" in entry &&
                entry.path === path &&
                entry.name !== name,
            )
              ? {
                  ...current,
                  surfaces: current.surfaces.map((entry) =>
                    entry.kind === "design" && "path" in entry && entry.path === path
                      ? { ...entry, name }
                      : entry,
                  ),
                }
              : current,
          ),
        })),
      designMoved: (ref, from, to, name) =>
        set((state) => ({
          // Every conversation of the Mate whose panel holds the old place's tab.
          byThreadKey: Object.keys(state.byThreadKey)
            .filter((key) => key.startsWith(`${ref.environmentId}:`))
            .reduce(
              (panels, key) =>
                updateThread(panels, key, (current) => {
                  const oldId = `design:${from}`;
                  if (!current.surfaces.some((entry) => entry.id === oldId)) return current;
                  const surface: RightPanelSurface = {
                    id: `design:${to}`,
                    kind: "design",
                    path: to,
                    ...(name === undefined ? {} : { name }),
                  };
                  // Where the old one stood; a tab already open at the new place gives way to it.
                  const surfaces = current.surfaces
                    .filter((entry) => entry.id !== surface.id)
                    .map((entry) => (entry.id === oldId ? surface : entry));
                  return {
                    ...current,
                    activeSurfaceId:
                      current.activeSurfaceId === oldId || current.activeSurfaceId === surface.id
                        ? surface.id
                        : current.activeSurfaceId,
                    surfaces,
                  };
                }),
              state.byThreadKey,
            ),
        })),
      addDesign: (ref) =>
        set((state) => ({
          chatOverDesign: withChat(state.chatOverDesign, ref, false),
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            upsertSurface(current, singletonSurface("design")),
          ),
        })),
      openDesign: (ref, path, name) =>
        set((state) => ({
          chatOverDesign: withChat(state.chatOverDesign, ref, false),
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) => {
            const surface: RightPanelSurface = {
              id: `design:${path}`,
              kind: "design",
              path,
              ...(name === undefined ? {} : { name }),
            };
            if (current.surfaces.some((entry) => entry.id === surface.id)) {
              return {
                isOpen: true,
                activeSurfaceId: surface.id,
                surfaces: current.surfaces.filter((entry) => entry.id !== "design"),
              };
            }
            const wayInIndex = current.surfaces.findIndex((entry) => entry.id === "design");
            const surfaces =
              wayInIndex === -1
                ? [...current.surfaces, surface]
                : current.surfaces.map((entry, index) => (index === wayInIndex ? surface : entry));
            return { isOpen: true, activeSurfaceId: surface.id, surfaces };
          }),
        })),
      openDesignBehind: (ref, path) =>
        set((state) => ({
          byThreadKey: updateThread(state.byThreadKey, scopedThreadKey(ref), (current) =>
            current.surfaces.some((entry) => entry.id === `design:${path}`)
              ? current
              : {
                  ...current,
                  surfaces: [
                    ...current.surfaces,
                    { id: `design:${path}`, kind: "design" as const, path },
                  ],
                },
          ),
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
        closeWith(set, ref, (current) => {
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
        closeWith(set, ref, (current) => {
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
        closeWith(set, ref, (current) => {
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
        closeWith(set, ref, (current) =>
          current.surfaces.length === 0
            ? current
            : { ...current, isOpen: false, surfaces: [], activeSurfaceId: null },
        ),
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
