/**
 * The one owner of what is on a design's canvas: the view, the tool, what is selected and hovered,
 * the drag under way, the files as shown (the source's, with the person's own edits not yet
 * confirmed laid over them) and undo. The canvas, the layers, the inspector and the panel read it
 * with narrow selectors (`useDesignSession`); nothing else holds a copy.
 *
 * Writes are optimistic: an edit shows at once and is written behind. A write names the revision
 * it was made from; a stale one comes back `conflict` with the files as they stand, and the same
 * edit is made again on them, following its elements. An element that is gone drops the edit, and
 * the notice says so. Undo takes back everybody's changes, newest first, and only the change: when
 * what it changed was changed since, it refuses rather than overwrite the newer words.
 */
import { createContext, useContext } from "react";
import { createStore, useStore, type StoreApi } from "zustand";
import { useShallow } from "zustand/react/shallow";

import type {
  AppliedEdit,
  Box,
  DesignManifest,
  DesignText,
  NodeId,
  Point,
  ScreenEdit,
  ScreenTree,
  WordRun,
} from "@t3tools/shared/design/model";

import {
  THEME_FILE,
  designFileKind,
  placeScreens,
  readManifest,
  writeManifest,
} from "@t3tools/shared/design/format";
import { applyEdit } from "@t3tools/shared/design/edit";
import { followNodes, readScreen } from "@t3tools/shared/design/tree";

import { revertChange } from "./canvas/textPatch";
import type { NodeLook, ToFrame } from "./frame/protocol";
import type { DesignEdit, DesignHand, DesignSource } from "./source";

// ── Shape ──────────────────────────────────────────────────────────────────────────────────────

/** A point on the canvas is `view.x + world.x * view.zoom` on screen. */
export interface CanvasView {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 64;

export type CanvasTool =
  | "move"
  | "scale"
  | "hand"
  | "rectangle"
  | "ellipse"
  | "frame"
  | "text"
  | "note"
  | "zoom";

export type CanvasSelection =
  | { readonly kind: "none" }
  | { readonly kind: "screens"; readonly screens: ReadonlyArray<string> }
  | { readonly kind: "nodes"; readonly screen: string; readonly nodes: ReadonlyArray<NodeId> };

export const NOTHING_SELECTED: CanvasSelection = { kind: "none" };

export interface CanvasHover {
  readonly screen: string;
  /** null: the screen itself, over its title or its ground. */
  readonly node: NodeId | null;
  readonly box: Box | null;
}

/** What a hand is doing right now; world coordinates. */
export type CanvasDrag =
  | { readonly kind: "pan" }
  | { readonly kind: "marquee"; readonly from: Point; readonly to: Point }
  | {
      readonly kind: "move";
      readonly screen: string;
      readonly nodes: ReadonlyArray<NodeId>;
      readonly by: Point;
      /** Where a reorder in flow lands: the line drawn, and the edit made on release. */
      readonly drop: {
        readonly parent: NodeId;
        readonly index: number;
        readonly line: Box;
      } | null;
      /** Snapping and distance guides, in the screen's own pixels. */
      readonly guides: ReadonlyArray<CanvasGuide>;
    }
  | {
      readonly kind: "resize";
      readonly screen: string;
      readonly nodes: ReadonlyArray<NodeId>;
      readonly box: Box;
    }
  | { readonly kind: "screens"; readonly screens: ReadonlyArray<string>; readonly by: Point }
  | { readonly kind: "draw"; readonly tool: CanvasTool; readonly from: Point; readonly to: Point };

export interface CanvasGuide {
  readonly from: Point;
  readonly to: Point;
  /** A distance in pixels shown at its middle; null for an alignment line. */
  readonly label: string | null;
}

/** One change of the design's files, as undo takes it back. */
export interface DesignChange {
  readonly id: number;
  /** "You", a hand's name, or null when nobody known made it. */
  readonly by: string | null;
  readonly at: number;
  readonly files: ReadonlyArray<{
    readonly file: string;
    readonly before: string | null;
    readonly after: string | null;
  }>;
}

export interface DesignNotice {
  readonly id: number;
  readonly text: string;
}

/** A frame as the session talks to it; the canvas registers each screen's. */
export interface FramePort {
  readonly post: (message: ToFrame) => void;
  readonly hit: (point: Point) => Promise<ReadonlyArray<{ node: NodeId; box: Box }>>;
  readonly looks: (nodes: ReadonlyArray<NodeId>) => Promise<ReadonlyArray<NodeLook>>;
}

export interface DesignSessionState {
  readonly path: string;
  readonly sourceState: DesignSource["state"];
  readonly mayEdit: boolean;
  readonly hands: ReadonlyArray<DesignHand>;
  /** Every file as shown: the source's, with unconfirmed edits laid over. */
  readonly files: ReadonlyMap<string, DesignText>;
  /** Screen files in their order on the canvas. */
  readonly screens: ReadonlyArray<string>;
  readonly manifest: DesignManifest;
  /** Where each screen stands, its height as its frame measured it. */
  readonly places: ReadonlyMap<string, Box>;
  readonly heights: ReadonlyMap<string, number>;
  /** The canvas element's own size, for fitting. */
  readonly viewport: { readonly width: number; readonly height: number };
  readonly view: CanvasView;
  readonly tool: CanvasTool;
  /** The tool held under a key (Space for the hand, Z for zoom); it gives way on release. */
  readonly heldTool: CanvasTool | null;
  readonly selection: CanvasSelection;
  readonly hover: CanvasHover | null;
  readonly drag: CanvasDrag | null;
  /** The element whose words are being typed in place. */
  readonly editingText: { readonly screen: string; readonly node: NodeId } | null;
  /** Boxes of selected and hovered elements, per screen, as their frames last measured. */
  readonly boxes: ReadonlyMap<string, Readonly<Record<NodeId, Box>>>;
  /** The selected elements' computed look, for the inspector. */
  readonly looks: ReadonlyArray<NodeLook>;
  /** The hand the view follows. */
  readonly following: string | null;
  readonly undo: ReadonlyArray<DesignChange>;
  readonly redo: ReadonlyArray<DesignChange>;
  readonly notice: DesignNotice | null;
  /** The screens' theme on the canvas: null for the base one. */
  readonly screenTheme: string | null;
  /** A write is on its way to the source. */
  readonly writing: boolean;
  /** The text each screen shows after the person's own last edit: it lands without motion. */
  readonly ownTexts: ReadonlyMap<string, string>;
  /** The layers list stands open beside the canvas. */
  readonly layersOpen: boolean;
  /** Pixels at the canvas's right edge that something floats over (the inspector): fits keep clear. */
  readonly insetRight: number;
}

export interface DesignSessionActions {
  /** The host hands the session each new value of its source. */
  readonly sync: (source: DesignSource) => void;
  readonly setViewport: (size: { width: number; height: number }) => void;
  readonly setView: (view: CanvasView) => void;
  readonly panBy: (dx: number, dy: number) => void;
  /** Zooms by `factor` keeping the screen point `at` still. */
  readonly zoomAt: (at: Point, factor: number) => void;
  readonly zoomTo: (zoom: number) => void;
  /** Fits the boxes (world) in view; none: every screen. */
  readonly fit: (boxes?: ReadonlyArray<Box>, options?: { readonly upTo?: number }) => void;
  readonly fitSelection: () => void;
  readonly setTool: (tool: CanvasTool) => void;
  readonly holdTool: (tool: CanvasTool | null) => void;
  readonly select: (selection: CanvasSelection) => void;
  readonly setHover: (hover: CanvasHover | null) => void;
  readonly setDrag: (drag: CanvasDrag | null) => void;
  readonly setEditingText: (editing: { screen: string; node: NodeId } | null) => void;
  readonly setHeight: (screen: string, height: number) => void;
  readonly setBoxes: (screen: string, boxes: Readonly<Record<NodeId, Box>>) => void;
  readonly setLooks: (looks: ReadonlyArray<NodeLook>) => void;
  readonly follow: (hand: string | null) => void;
  readonly setScreenTheme: (theme: string | null) => void;
  readonly setLayersOpen: (open: boolean) => void;
  readonly setInsetRight: (pixels: number) => void;
  /**
   * The first view of a design: every screen when that reads (25 % or more), else the screen a hand
   * is drawing, else the first one.
   */
  readonly openView: () => void;
  /** Deletes screens' files, through the same queue as every write. */
  readonly removeFiles: (files: ReadonlyArray<string>) => void;
  /** Puts a picture or font into the design; answers its file name. */
  readonly putAsset: (file: File) => Promise<string>;
  /** Applies at once, writes behind; answers the selection after it, or null when it could not. */
  readonly edit: (
    screen: string,
    edits: ScreenEdit | ReadonlyArray<ScreenEdit>,
  ) => AppliedEdit | null;
  /** A value shown while it is dragged or scrubbed, never written; null takes it away. */
  readonly preview: (screen: string, edit: ScreenEdit | null) => void;
  /** Moves screens on the canvas: their places go into `design.json`. */
  readonly placeScreens: (moves: ReadonlyMap<string, Point>) => void;
  /** Changes `design.json` through the same queue as every write. */
  readonly changeManifest: (change: (manifest: DesignManifest) => DesignManifest) => void;
  /** Writes a whole new file (a pasted screen, a new part); base null. */
  readonly createFile: (file: string, text: string) => void;
  /** ⌘Z: takes back the person's own newest change; somebody else's never. */
  readonly undoChange: () => void;
  /** Takes back one change from the history, anybody's. */
  readonly takeBackChange: (id: number) => void;
  readonly redoChange: () => void;
  readonly say: (text: string) => void;
  readonly dismissNotice: () => void;
  /** The tree of a screen as shown; cached by text. */
  readonly tree: (screen: string) => ScreenTree | null;
  readonly registerFrame: (screen: string, port: FramePort | null) => void;
  readonly frame: (screen: string) => FramePort | null;
}

export type DesignSession = DesignSessionState & DesignSessionActions;
export type DesignSessionStore = StoreApi<DesignSession>;

// ── Pending writes ─────────────────────────────────────────────────────────────────────────────

type PendingOp = {
  readonly id: number;
  /** The undo entry it made: a write that fails takes it back too. */
  readonly change?: number;
} & (
  | {
      readonly kind: "edit";
      readonly file: string;
      readonly edits: ReadonlyArray<ScreenEdit>;
      /** The text the edit's node ids name. */
      readonly on: string;
    }
  | {
      readonly kind: "transform";
      readonly file: string;
      /** The file's new text from its current one; undefined: it cannot be made any more. */
      readonly apply: (text: string | null) => string | null | undefined;
      readonly refused: string;
    }
);

/** How long changes by the same hand to the same file count as one for undo. */
const ONE_CHANGE_MS = 2500;
const HISTORY_HELD = 200;
/** The least zoom at which a whole design is still worth showing on opening. */
const READABLE_ZOOM = 0.25;
const TREES_HELD = 64;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function unionBox(boxes: ReadonlyArray<Box>): Box | null {
  if (boxes.length === 0) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const box of boxes) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Each screen's box with its measured height. */
export function screenBox(state: DesignSessionState, screen: string): Box | null {
  const place = state.places.get(screen);
  if (!place) return null;
  return { ...place, height: state.heights.get(screen) ?? place.height };
}

export function createDesignSession(source: DesignSource): DesignSessionStore {
  let latest = source;
  /** The files as the source last said, and as our own writes answered. */
  let confirmed = new Map<string, DesignText>();
  let pending: PendingOp[] = [];
  let writing = false;
  let changeId = 0;
  let opId = 0;
  let noticeId = 0;
  const ownRevisions = new Set<string>();
  const frames = new Map<string, FramePort>();
  const trees = new Map<string, ScreenTree>();
  /** Heights a frame measured while a hand dragged, shown once it lets go. */
  const heldHeights = new Map<string, number>();
  /** Places already shown, so a new screen never moves another. */
  const held = new Map<string, Point>();

  const treeOf = (text: string): ScreenTree => {
    const known = trees.get(text);
    if (known) {
      trees.delete(text);
      trees.set(text, known);
      return known;
    }
    const tree = readScreen(text);
    trees.set(text, tree);
    if (trees.size > TREES_HELD) trees.delete(trees.keys().next().value!);
    return tree;
  };

  const store = createStore<DesignSession>()((set, get) => {
    const say = (text: string) => set({ notice: { id: ++noticeId, text } });

    /** Lays every pending op over the confirmed files; ops that cannot stand are dropped. */
    const fold = (): { files: Map<string, DesignText>; dropped: string[] } => {
      const files = new Map(confirmed);
      const dropped: string[] = [];
      const kept: PendingOp[] = [];
      for (const op of pending) {
        const current = files.get(op.file);
        if (op.kind === "transform") {
          const next = op.apply(current?.text ?? null);
          if (next === undefined) {
            dropped.push(op.refused);
            continue;
          }
          if (next === null) files.delete(op.file);
          else files.set(op.file, { file: op.file, revision: current?.revision ?? "", text: next });
          kept.push(op);
          continue;
        }
        if (!current) {
          dropped.push(`The screen ${op.file} is gone, so your change to it was not kept.`);
          continue;
        }
        let edits = op.edits;
        if (current.text !== op.on) {
          const followed = followEdits(treeOf(op.on), treeOf(current.text), edits);
          if (!followed) {
            dropped.push("What you changed was removed meanwhile, so your change was not kept.");
            continue;
          }
          edits = followed;
        }
        let text = current.text;
        let failed = false;
        for (const edit of edits) {
          const applied = applyEdit(text, edit, files.get(THEME_FILE)?.text ?? null);
          if (!applied) {
            failed = true;
            break;
          }
          text = applied.text;
        }
        if (failed) {
          dropped.push("Your change no longer fits the screen as it stands, so it was not kept.");
          continue;
        }
        files.set(op.file, { ...current, text });
        kept.push({ ...op, edits, on: current.text });
      }
      pending = kept;
      return { files, dropped };
    };

    /** Shows the files; screens, places and the selection follow. */
    const show = (
      files: ReadonlyMap<string, DesignText>,
      extra: Partial<DesignSessionState> = {},
    ) => {
      const before = get();
      const screens = [...files.keys()]
        .filter((file) => designFileKind(file) === "screen")
        .toSorted((a, b) => a.localeCompare(b));
      const manifest = readManifest(files.get("design.json")?.text ?? null);
      const places = placeScreens({
        screens: screens.map((file) => ({ file, head: treeOf(files.get(file)!.text).head })),
        manifest,
        held,
      });
      for (const [file, box] of places) held.set(file, { x: box.x, y: box.y });
      let selection = extra.selection ?? before.selection;
      if (extra.selection === undefined && selection.kind === "nodes") {
        const was = before.files.get(selection.screen)?.text;
        const now = files.get(selection.screen)?.text;
        if (now === undefined) selection = NOTHING_SELECTED;
        else if (was !== undefined && was !== now) {
          const followed = followNodes(treeOf(was), treeOf(now), selection.nodes);
          const nodes = selection.nodes.flatMap((node) => {
            const next = followed.get(node);
            return next ? [next] : [];
          });
          selection = nodes.length > 0 ? { ...selection, nodes } : NOTHING_SELECTED;
        }
      } else if (extra.selection === undefined && selection.kind === "screens") {
        const screensLeft = selection.screens.filter((file) => files.has(file));
        selection =
          screensLeft.length > 0 ? { ...selection, screens: screensLeft } : NOTHING_SELECTED;
      }
      set({ ...extra, files, screens, manifest, places, selection });
    };

    /** Records a change for undo; answers its id. */
    const record = (change: Omit<DesignChange, "id" | "at">): number => {
      const { undo } = get();
      const last = undo.at(-1);
      const now = Date.now();
      const sameFile =
        last &&
        last.by === change.by &&
        last.by !== "You" &&
        now - last.at < ONE_CHANGE_MS &&
        last.files.length === 1 &&
        change.files.length === 1 &&
        last.files[0]!.file === change.files[0]!.file;
      if (sameFile) {
        const merged: DesignChange = {
          ...last,
          at: now,
          files: [{ ...last.files[0]!, after: change.files[0]!.after }],
        };
        set({ undo: [...undo.slice(0, -1), merged], redo: [] });
        return merged.id;
      }
      const id = ++changeId;
      set({ undo: [...undo, { ...change, id, at: now }].slice(-HISTORY_HELD), redo: [] });
      return id;
    };

    const queue = (ops: ReadonlyArray<PendingOp>) => {
      pending = [...pending, ...ops];
      const { files, dropped } = fold();
      show(files);
      for (const words of dropped) say(words);
      void flush();
    };

    const flush = async (): Promise<void> => {
      if (writing || pending.length === 0) return;
      writing = true;
      set({ writing: true });
      try {
        while (pending.length > 0) {
          const { files: shown } = fold();
          const sent = new Set(pending.map((op) => op.id));
          const touched = new Set(pending.map((op) => op.file));
          const edits: DesignEdit[] = [...touched].map((file) => ({
            file,
            base: confirmed.get(file)?.revision ?? null,
            text: shown.get(file)?.text ?? null,
          }));
          const answer = await latest.write(edits);
          if (answer.kind === "failed") {
            // Nothing was written: the edits leave the screen, and undo forgets them.
            const lost = new Set(
              pending.flatMap((op) => (sent.has(op.id) && op.change ? [op.change] : [])),
            );
            pending = pending.filter((op) => !sent.has(op.id));
            const { files } = fold();
            show(files);
            set({ undo: get().undo.filter((change) => !lost.has(change.id)) });
            say(`Not saved: ${answer.message}`);
            break;
          }
          for (const file of answer.files) {
            confirmed.set(file.file, file);
            ownRevisions.add(file.revision);
          }
          if (answer.kind === "written") {
            for (const file of touched) {
              if (!answer.files.some((f) => f.file === file)) confirmed.delete(file);
            }
            pending = pending.filter((op) => !sent.has(op.id));
          } else {
            for (const file of answer.removed) confirmed.delete(file);
          }
          const { files, dropped } = fold();
          show(files);
          for (const words of dropped) say(words);
        }
      } finally {
        writing = false;
        set({ writing: false });
      }
    };

    const viewToFit = (box: Box, upTo: number): CanvasView => {
      const { viewport: whole, insetRight } = get();
      // What floats over the right edge is not room to fit into.
      const viewport = { width: Math.max(120, whole.width - insetRight), height: whole.height };
      const pad = Math.min(96, Math.max(24, Math.min(viewport.width, viewport.height) * 0.08));
      const zoom = clamp(
        Math.min(
          (viewport.width - pad * 2) / Math.max(1, box.width),
          (viewport.height - pad * 2) / Math.max(1, box.height),
          upTo,
        ),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      return {
        zoom,
        x: viewport.width / 2 - (box.x + box.width / 2) * zoom,
        y: viewport.height / 2 - (box.y + box.height / 2) * zoom,
      };
    };

    const revertOps = (change: DesignChange): PendingOp[] =>
      change.files.map(({ file, before, after }) => ({
        id: ++opId,
        kind: "transform",
        file,
        refused: "That change was built on since, so it was not taken back.",
        apply: (text) => {
          // A file the change deleted comes back only while nothing stands in its place.
          if (after === null) return text === null ? before : undefined;
          if (text === null) return undefined;
          return revertChange(text, before, after)?.text;
        },
      }));

    /**
     * Takes back one change of a stack: ⌘Z the person's own newest, the history menu anyone's.
     * What it does lands on the other stack as the person's own, so ⇧⌘Z brings it back.
     */
    const takeBack = (
      from: "undo" | "redo",
      which: (stack: ReadonlyArray<DesignChange>) => number,
    ) => {
      const state = get();
      if (!state.mayEdit) return;
      const stack = state[from];
      const index = which(stack);
      const change = stack[index];
      if (!change) return;
      const shown = state.files;
      const files = change.files.map(({ file, before, after }) => {
        const current = shown.get(file)?.text ?? null;
        const reverted =
          current === null
            ? after === null
              ? { text: before }
              : null
            : revertChange(current, before, after);
        return reverted ? { file, before: current, after: reverted.text } : null;
      });
      const rest = stack.filter((_, at) => at !== index);
      if (files.some((f) => f === null)) {
        set(from === "undo" ? { undo: rest } : { redo: rest });
        say(
          change.by && change.by !== "You"
            ? `${change.by}'s change was built on since, so it was not taken back.`
            : "That change was built on since, so it was not taken back.",
        );
        return;
      }
      const inverse: DesignChange = {
        id: ++changeId,
        at: Date.now(),
        by: "You",
        files: files as DesignChange["files"],
      };
      set(
        from === "undo"
          ? { undo: rest, redo: [...state.redo, inverse].slice(-HISTORY_HELD) }
          : { redo: rest, undo: [...state.undo, inverse].slice(-HISTORY_HELD) },
      );
      queue(revertOps(change));
    };

    return {
      path: source.path,
      sourceState: source.state,
      mayEdit: source.mayEdit && source.state === "live",
      hands: source.hands,
      files: new Map(),
      screens: [],
      manifest: readManifest(null),
      places: new Map(),
      heights: new Map(),
      viewport: { width: 800, height: 600 },
      view: { x: 0, y: 0, zoom: 0.25 },
      tool: "move",
      heldTool: null,
      selection: NOTHING_SELECTED,
      hover: null,
      drag: null,
      editingText: null,
      boxes: new Map(),
      looks: [],
      following: null,
      undo: [],
      redo: [],
      notice: null,
      screenTheme: null,
      writing: false,
      ownTexts: new Map(),
      layersOpen: false,
      insetRight: 0,

      sync: (next) => {
        latest = next;
        const changes: DesignChange["files"][number][] = [];
        const byFile = new Map<string, string | null>();
        // What the canvas already shows is no change to the person: the echo of their own write,
        // which may come back from the source before the write's answer does.
        // Its pending edits have then landed: laid over again, an insert would show twice.
        const shown = get().files;
        const landed = new Set<string>();
        for (const [file, text] of next.files) {
          const was = confirmed.get(file);
          if (was?.revision === text.revision) continue;
          if (shown.get(file)?.text === text.text) {
            ownRevisions.add(text.revision);
            landed.add(file);
            continue;
          }
          if (!ownRevisions.has(text.revision) && was?.text !== text.text) {
            changes.push({ file, before: was?.text ?? null, after: text.text });
            byFile.set(file, next.hands.find((hand) => hand.screen === file)?.name ?? null);
          }
        }
        for (const file of confirmed.keys()) {
          if (next.files.has(file)) continue;
          if (!shown.has(file)) landed.add(file);
          else {
            changes.push({ file, before: confirmed.get(file)!.text, after: null });
            byFile.set(file, null);
          }
        }
        pending = pending.filter((op) => !landed.has(op.file));
        const first = confirmed.size === 0;
        confirmed = new Map(next.files);
        const { files, dropped } = fold();
        show(files, {
          path: next.path,
          sourceState: next.state,
          // While the Mate is away a write cannot land: the files are for looking.
          mayEdit: next.mayEdit && next.state === "live",
          hands: next.hands,
        });
        for (const words of dropped) say(words);
        // The first files are where the session starts, not a change.
        if (!first) {
          for (const change of changes)
            record({ by: byFile.get(change.file) ?? null, files: [change] });
        }
        const { following } = get();
        if (following) {
          const hand = next.hands.find((h) => h.id === following);
          if (!hand) set({ following: null });
          else {
            const box = screenBox(get(), hand.screen);
            if (box) set({ view: viewToFit(box, 1) });
          }
        }
      },

      setViewport: (viewport) => set({ viewport }),
      setView: (view) =>
        set({ view: { ...view, zoom: clamp(view.zoom, MIN_ZOOM, MAX_ZOOM) }, following: null }),
      panBy: (dx, dy) => {
        const { view } = get();
        set({ view: { ...view, x: view.x + dx, y: view.y + dy }, following: null });
      },
      zoomAt: (at, factor) => {
        const { view } = get();
        const zoom = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM);
        const k = zoom / view.zoom;
        set({
          view: { zoom, x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k },
          following: null,
        });
      },
      zoomTo: (zoom) => {
        const { viewport } = get();
        get().zoomAt({ x: viewport.width / 2, y: viewport.height / 2 }, zoom / get().view.zoom);
      },
      fit: (boxes, options) => {
        const state = get();
        const all =
          boxes ??
          state.screens.flatMap((screen) => {
            const box = screenBox(state, screen);
            return box ? [box] : [];
          });
        const union = unionBox(all);
        if (union) set({ view: viewToFit(union, options?.upTo ?? 1), following: null });
      },
      fitSelection: () => {
        const state = get();
        const { selection } = state;
        if (selection.kind === "screens") {
          state.fit(
            selection.screens.flatMap((s) => screenBox(state, s) ?? []),
            { upTo: 4 },
          );
        } else if (selection.kind === "nodes") {
          const at = screenBox(state, selection.screen);
          const boxes = state.boxes.get(selection.screen) ?? {};
          const own = selection.nodes.flatMap((node) => {
            const box = boxes[node];
            return box && at ? [{ ...box, x: box.x + at.x, y: box.y + at.y }] : [];
          });
          state.fit(own, { upTo: 8 });
        } else state.fit();
      },
      setTool: (tool) => set({ tool }),
      holdTool: (heldTool) => set({ heldTool }),
      select: (selection) => set({ selection, editingText: null }),
      setHover: (hover) => {
        const was = get().hover;
        if (
          was === hover ||
          (was &&
            hover &&
            was.screen === hover.screen &&
            was.node === hover.node &&
            was.box?.x === hover.box?.x &&
            was.box?.y === hover.box?.y &&
            was.box?.width === hover.box?.width &&
            was.box?.height === hover.box?.height)
        ) {
          return;
        }
        set({ hover });
      },
      setDrag: (drag) => {
        set({ drag });
        if (drag || heldHeights.size === 0) return;
        const heights = new Map(get().heights);
        for (const [screen, height] of heldHeights) heights.set(screen, height);
        heldHeights.clear();
        set({ heights });
      },
      setEditingText: (editingText) => set({ editingText }),
      setHeight: (screen, height) => {
        const { heights, drag } = get();
        const now = heights.get(screen);
        // While a hand drags, a screen may grow but does not shrink: resizing its frame each step
        // makes every step wait for the frame to draw again. It settles on release.
        if (drag && now !== undefined && height < now) {
          heldHeights.set(screen, height);
          return;
        }
        heldHeights.delete(screen);
        if (now === height) return;
        set({ heights: new Map(heights).set(screen, height) });
      },
      setBoxes: (screen, boxes) => set({ boxes: new Map(get().boxes).set(screen, boxes) }),
      setLooks: (looks) => set({ looks }),
      follow: (following) => {
        set({ following });
        const hand = get().hands.find((h) => h.id === following);
        const box = hand ? screenBox(get(), hand.screen) : null;
        if (box) set({ view: viewToFit(box, 1), following });
      },
      setScreenTheme: (screenTheme) => set({ screenTheme }),
      setLayersOpen: (layersOpen) => set({ layersOpen }),
      setInsetRight: (insetRight) => set({ insetRight }),
      openView: () => {
        const state = get();
        const boxes = state.screens.flatMap((screen) => screenBox(state, screen) ?? []);
        const all = unionBox(boxes);
        if (!all) return;
        const whole = viewToFit(all, 1);
        if (whole.zoom >= READABLE_ZOOM) {
          set({ view: whole });
          return;
        }
        const drawn = state.hands.find((hand) => state.places.has(hand.screen))?.screen;
        const first = boxes.toSorted((a, b) => a.y - b.y || a.x - b.x)[0];
        const box = drawn ? screenBox(state, drawn) : first;
        if (box) set({ view: viewToFit(box, 1) });
      },
      putAsset: (file) => latest.putAsset(file),
      removeFiles: (gone) => {
        const state = get();
        if (!state.mayEdit || gone.length === 0) return;
        const change = record({
          by: "You",
          files: gone.map((file) => ({
            file,
            before: state.files.get(file)?.text ?? null,
            after: null,
          })),
        });
        queue(
          gone.map((file) => {
            const before = state.files.get(file)?.text ?? null;
            return {
              id: ++opId,
              change,
              kind: "transform" as const,
              file,
              refused: `${file} was changed meanwhile, so it was not deleted.`,
              apply: (text: string | null) => (text === before ? null : undefined),
            };
          }),
        );
        set({ selection: NOTHING_SELECTED });
      },

      edit: (screen, given) => {
        const state = get();
        if (!state.mayEdit) return null;
        const current = state.files.get(screen);
        if (!current) return null;
        const edits: ReadonlyArray<ScreenEdit> = Array.isArray(given)
          ? given
          : [given as ScreenEdit];
        let text = current.text;
        let selection: ReadonlyArray<NodeId> = [];
        // The design's own names (`rounded-card`) read as Tailwind's.
        const theme = state.files.get(THEME_FILE)?.text ?? null;
        for (const edit of edits) {
          const applied = applyEdit(text, edit, theme);
          if (!applied) return null;
          text = applied.text;
          selection = applied.selection;
        }
        if (text === current.text) return { text, selection };
        const change = record({
          by: "You",
          files: [{ file: screen, before: current.text, after: text }],
        });
        const next: CanvasSelection =
          selection.length > 0 ? { kind: "nodes", screen, nodes: selection } : NOTHING_SELECTED;
        pending = [
          ...pending,
          { id: ++opId, change, kind: "edit", file: screen, edits, on: current.text },
        ];
        const { files, dropped } = fold();
        const shownText = files.get(screen)?.text;
        show(files, {
          selection: next,
          ownTexts:
            shownText === undefined
              ? get().ownTexts
              : new Map(get().ownTexts).set(screen, shownText),
        });
        for (const words of dropped) say(words);
        void flush();
        return { text, selection };
      },
      preview: (screen, edit) => {
        const port = frames.get(screen);
        if (!port) return;
        if (!edit) port.post({ kind: "preview", nodes: [], set: {} });
        else if (edit.kind === "style")
          port.post({ kind: "preview", nodes: edit.nodes, set: edit.set });
      },
      placeScreens: (moves) => {
        const state = get();
        if (!state.mayEdit || moves.size === 0) return;
        for (const [file, at] of moves) held.set(file, at);
        get().changeManifest((manifest) => ({
          ...manifest,
          places: { ...manifest.places, ...Object.fromEntries(moves) },
        }));
      },
      changeManifest: (change) => {
        const before = get().files.get("design.json")?.text ?? null;
        const after = writeManifest(before, change(readManifest(before)));
        if (after === before) return;
        const entry = record({ by: "You", files: [{ file: "design.json", before, after }] });
        queue([
          {
            id: ++opId,
            change: entry,
            kind: "transform",
            file: "design.json",
            refused: "The design's places could not be saved.",
            apply: (text) => writeManifest(text, change(readManifest(text))),
          },
        ]);
      },
      createFile: (file, text) => {
        if (!get().mayEdit) return;
        const change = record({ by: "You", files: [{ file, before: null, after: text }] });
        queue([
          {
            id: ++opId,
            change,
            kind: "transform",
            file,
            refused: `${file} was made meanwhile by someone else, so yours was not saved.`,
            apply: (current) => (current === null ? text : undefined),
          },
        ]);
      },
      undoChange: () => takeBack("undo", (stack) => stack.findLastIndex((c) => c.by === "You")),
      redoChange: () => takeBack("redo", (stack) => stack.length - 1),
      takeBackChange: (id) => takeBack("undo", (stack) => stack.findIndex((c) => c.id === id)),
      say,
      dismissNotice: () => set({ notice: null }),
      tree: (screen) => {
        const file = get().files.get(screen);
        return file ? treeOf(file.text) : null;
      },
      registerFrame: (screen, port) => {
        if (port) frames.set(screen, port);
        else frames.delete(screen);
      },
      frame: (screen) => frames.get(screen) ?? null,
    };
  });
  store.getState().sync(source);
  return store;
}

/** The same edits with their elements named in a later text; null when one is gone. */
function followEdits(
  before: ScreenTree,
  after: ScreenTree,
  edits: ReadonlyArray<ScreenEdit>,
): ReadonlyArray<ScreenEdit> | null {
  const named = new Set<NodeId>();
  for (const edit of edits) for (const node of editNodes(edit)) named.add(node);
  const followed = followNodes(before, after, [...named]);
  const map = (node: NodeId) => followed.get(node);
  if ([...named].some((node) => !map(node))) return null;
  return edits.map((edit) => {
    switch (edit.kind) {
      case "style":
      case "attribute":
      case "remove":
      case "duplicate":
      case "wrap":
        return { ...edit, nodes: edit.nodes.map((n) => map(n)!) };
      case "text":
      case "unwrap":
        return { ...edit, node: map(edit.node)! };
      case "words":
        return { ...edit, node: map(edit.node)!, runs: followRuns(edit.runs, map) };
      case "insert":
        return { ...edit, parent: map(edit.parent)! };
      case "move":
        return { ...edit, nodes: edit.nodes.map((n) => map(n)!), parent: map(edit.parent)! };
      case "head":
        return edit;
    }
  });
}

/** The inline elements a words edit keeps, at any depth. */
function runNodes(runs: ReadonlyArray<WordRun>): ReadonlyArray<NodeId> {
  return runs.flatMap((run) =>
    typeof run === "string" || "break" in run ? [] : [run.node, ...runNodes(run.runs)],
  );
}

function followRuns(
  runs: ReadonlyArray<WordRun>,
  map: (node: NodeId) => NodeId | undefined,
): ReadonlyArray<WordRun> {
  return runs.map((run) =>
    typeof run === "string" || "break" in run
      ? run
      : { node: map(run.node)!, runs: followRuns(run.runs, map) },
  );
}

function editNodes(edit: ScreenEdit): ReadonlyArray<NodeId> {
  switch (edit.kind) {
    case "style":
    case "attribute":
    case "remove":
    case "duplicate":
    case "wrap":
      return edit.nodes;
    case "text":
    case "unwrap":
      return [edit.node];
    case "words":
      return [edit.node, ...runNodes(edit.runs)];
    case "insert":
      return [edit.parent];
    case "move":
      return [...edit.nodes, edit.parent];
    case "head":
      return [];
  }
}

// ── React ──────────────────────────────────────────────────────────────────────────────────────

export const DesignSessionContext = createContext<DesignSessionStore | null>(null);

export function useDesignSessionStore(): DesignSessionStore {
  const store = useContext(DesignSessionContext);
  if (!store) throw new Error("useDesignSession needs a DesignCanvas around it.");
  return store;
}

/** Reads one narrow slice; a component re-renders only when its slice changes. */
export function useDesignSession<T>(selector: (session: DesignSession) => T): T {
  return useStore(useDesignSessionStore(), selector);
}

/** A screen's box with its measured height: compared by its figures, so it renders only on a move. */
export function useScreenBox(screen: string | null): Box | null {
  return useStore(
    useDesignSessionStore(),
    useShallow((s: DesignSession) => (screen === null ? null : screenBox(s, screen))),
  );
}
