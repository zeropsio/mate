/**
 * What the layers list itself holds, for one design's canvas: which rows stand open, what is
 * looked for, the row being renamed, and each screen's row identities. It lives as long as the
 * canvas's session does, so closing the column or turning to its other pages loses nothing.
 */
import { createStore, type StoreApi } from "zustand";

import { looseThingOf } from "@t3tools/shared/design/loose";
import type { NodeId } from "@t3tools/shared/design/model";
import { THEME_FILE } from "@t3tools/shared/design/format";

import type { DesignSessionStore } from "../designSession";
import {
  followIdentity,
  insideUse,
  rowKey,
  type KindGroup,
  type LayerFilter,
  type RowIdentity,
} from "./outline";

export interface LayersState {
  readonly open: ReadonlySet<string>;
  readonly filter: LayerFilter;
  /** Every element as the file holds it: wrappers, the runs of a text, the shapes of a picture. */
  readonly everything: boolean;
  /** The row whose name is being typed. */
  readonly renaming: string | null;
  /** Where the keys were when the name was asked for (the canvas, for ⌘R): Enter gives them back. */
  readonly renameBack: HTMLElement | null;
  /** Rows a hand just wrote in, with its tint, until the glow fades. */
  readonly glow: ReadonlyMap<string, string>;
  /**
   * Which part of the column takes the keyboard once it stands (⌘F the find field, ⌥1 the list):
   * the part takes it, and this goes back to null. The column may be closed when it is asked.
   */
  readonly keysTo: "find" | "list" | null;
}

export interface LayersActions {
  readonly setOpen: (keys: ReadonlyArray<string>, open: boolean) => void;
  /** Opens one screen's elements and closes every other screen's: one page is read at a time. */
  readonly openOnly: (screen: string) => void;
  readonly setFind: (find: string) => void;
  readonly toggleKind: (kind: KindGroup) => void;
  readonly setOnlySelected: (only: boolean) => void;
  readonly setEverything: (everything: boolean) => void;
  readonly clearFilter: () => void;
  readonly setRenaming: (key: string | null, back?: HTMLElement | null) => void;
  readonly setGlow: (key: string, tint: string | null) => void;
  readonly giveKeys: (to: "find" | "list" | null) => void;
  /** A screen's identities as of its text now; made on first asking, followed from then on. */
  readonly identity: (screen: string) => RowIdentity | null;
  /** The key of an element's row. */
  readonly keyOf: (screen: string, node: NodeId | null) => string;
}

export type LayersStore = StoreApi<LayersState & LayersActions>;

const NO_FILTER: LayerFilter = { find: "", kinds: new Set(), onlySelected: false };

const stores = new WeakMap<DesignSessionStore, LayersStore>();

/** The layers' own state for a canvas's session, made on first asking. */
export function layersOf(session: DesignSessionStore): LayersStore {
  const known = stores.get(session);
  if (known) return known;
  let uid = 0;
  const next = () => ++uid;
  // Not state: a row list is built again whenever the files change, and asks here as it is built.
  const identities = new Map<string, RowIdentity>();
  const store = createStore<LayersState & LayersActions>()((set, get) => ({
    open: new Set(),
    filter: NO_FILTER,
    everything: false,
    renaming: null,
    renameBack: null,
    glow: new Map(),
    keysTo: null,
    setOpen: (keys, open) =>
      set((state) => {
        if (keys.every((key) => state.open.has(key) === open)) return state;
        const nextOpen = new Set(state.open);
        for (const key of keys) {
          if (open) nextOpen.add(key);
          else nextOpen.delete(key);
        }
        return { open: nextOpen };
      }),
    openOnly: (screen) =>
      set((state) => {
        const own = rowKey(screen, null);
        const nextOpen = new Set(
          [...state.open].filter((key) => !key.endsWith("\u0000") || key === own),
        );
        nextOpen.add(own);
        return { open: nextOpen };
      }),
    setFind: (find) => set((state) => ({ filter: { ...state.filter, find } })),
    toggleKind: (kind) =>
      set((state) => {
        const kinds = new Set(state.filter.kinds);
        if (kinds.has(kind)) kinds.delete(kind);
        else kinds.add(kind);
        return { filter: { ...state.filter, kinds } };
      }),
    setOnlySelected: (onlySelected) =>
      set((state) => ({ filter: { ...state.filter, onlySelected } })),
    setEverything: (everything) => set({ everything }),
    clearFilter: () => set({ filter: NO_FILTER }),
    setRenaming: (renaming, back) =>
      set(back === undefined ? { renaming } : { renaming, renameBack: back }),
    setGlow: (key, tint) =>
      set((state) => {
        const glow = new Map(state.glow);
        if (tint === null) glow.delete(key);
        else glow.set(key, tint);
        return { glow };
      }),
    giveKeys: (keysTo) => set({ keysTo }),
    identity: (screen) => {
      const tree = session.getState().tree(screen);
      const file = session.getState().files.get(screen);
      if (tree === null || file === undefined) return null;
      const now = followIdentity(identities.get(screen) ?? null, tree, file.text, file.ids, next);
      identities.set(screen, now);
      return now;
    },
    keyOf: (screen, node) => {
      const identity = get().identity(screen);
      // Inside a use: its use's identity, then the component's node.
      const [instance, inner] = node?.split("/") ?? [];
      if (inner !== undefined && instance !== undefined) {
        const uid = identity?.uidOf.get(instance);
        return rowKey(screen, uid === undefined ? null : `${String(uid)}/${inner}`);
      }
      return rowKey(screen, node === null ? null : (identity?.uidOf.get(node) ?? null));
    },
  }));
  // A screen the list has read keeps its identities through every write, seen or not: a row is
  // the same row when the column opens again.
  let files = session.getState().files;
  session.subscribe((state) => {
    if (state.files === files) return;
    files = state.files;
    for (const screen of [...identities.keys()]) {
      if (state.files.has(screen)) store.getState().identity(screen);
      else identities.delete(screen);
    }
  });
  stores.set(session, store);
  return store;
}

/** ⌘F: the column opens on its layers with the find field ready to type in, its words chosen. */
/** ⌥1: the column opens on its layers, and the list has the keys. */
export function showLayers(session: DesignSessionStore) {
  session.getState().setColumnPage("layers");
  layersOf(session).getState().giveKeys("list");
}

export function findLayer(session: DesignSessionStore) {
  session.getState().setColumnPage("layers");
  layersOf(session).getState().giveKeys("find");
}

/** Said when a name inside a use is asked to change: the use shows what its component calls it. */
export const NAMED_BY_COMPONENT =
  "Inside a component in use a layer is called as its component calls it: rename it there.";

/**
 * A layer's or a page's name as typed, in the list or on the canvas: trimmed; dropped (null) or
 * unchanged, nothing is written; a page emptied keeps its name, an element emptied takes back the
 * name its kind gives it.
 */
export function renameLayer(
  session: DesignSessionStore,
  layer: { readonly screen: string; readonly node: NodeId | null; readonly written: string },
  name: string | null,
) {
  const trimmed = name?.trim() ?? null;
  if (trimmed === null || trimmed === layer.written) return;
  if (layer.node === null) {
    if (trimmed !== "") session.getState().edit(layer.screen, { kind: "head", title: trimmed });
    return;
  }
  session.getState().edit(layer.screen, {
    kind: "attribute",
    nodes: [layer.node],
    name: "data-name",
    value: trimmed === "" ? null : trimmed,
  });
}

/**
 * F2: the selected row's name is typed in place: a page's where its name stands on the canvas
 * while the list is not open on its layers, else in the list, the column opening on its layers.
 */
export function renameSelected(session: DesignSessionStore) {
  const state = session.getState();
  const selection = state.selection;
  if (
    selection.kind === "screens" &&
    selection.screens.length === 1 &&
    !(state.layersOpen && state.columnPage === "layers")
  ) {
    const screen = selection.screens[0]!;
    const tree = state.tree(screen);
    // A thing lying loose has no name over it on the canvas: the list names it.
    if (tree && looseThingOf(tree, state.files.get(THEME_FILE)?.text ?? null) === null) {
      state.setNaming(screen);
      return;
    }
  }
  const layers = layersOf(session).getState();
  const key =
    selection.kind === "nodes" && selection.nodes[0] !== undefined
      ? layers.keyOf(selection.screen, selection.nodes[0])
      : selection.kind === "screens" && selection.screens[0] !== undefined
        ? layers.keyOf(selection.screens[0], null)
        : null;
  if (key === null) return;
  if (selection.kind === "nodes" && insideUse(selection.nodes[0] ?? null)) {
    state.say(NAMED_BY_COMPONENT);
    return;
  }
  const keys = document.activeElement;
  state.setColumnPage("layers");
  // An old search or filter could hide the row whose name is typed: the list shows every row.
  layers.clearFilter();
  layers.setRenaming(key, keys instanceof HTMLElement ? keys : null);
}
