/**
 * The acts of the view, which anybody who looks at a design has: the tools that move and zoom it,
 * the zoom's own acts and Play, and which key stands for which act. The acts that change a design
 * are the hand's (`canvasActs.ts`, carried by `CanvasHand`), never packed for a design handed on.
 */
import type { CanvasTool } from "../designSession";
import { PLAY_ACTS } from "../io/playing";
import type { CanvasAct } from "./canvasActs";

/** A key as the keys table matches it. */
const always = () => true;

export interface CanvasKey {
  readonly code: string;
  /** ⌘ or ⌃. */
  readonly meta: boolean;
  /** ⌃ itself: the Figma keys that take it (tidy up, spread) are told from their ⌘ siblings. */
  readonly ctrl?: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
}

const tool = (id: CanvasTool, name: string, keys: string | null, writes: boolean): CanvasAct => ({
  id: `tool-${id}`,
  name,
  group: "Tools",
  keys,
  can: (session) => !writes || session.mayEdit,
  run: (store) => store.getState().setTool(id),
  now: true,
});

export const TOOL_ACTS: ReadonlyArray<CanvasAct> = [
  tool("move", "Move", "V", false),
  tool("scale", "Scale", "K", true),
  tool("hand", "Hand", "H", false),
  tool("frame", "Frame", "F", true),
  tool("rectangle", "Rectangle", "R", true),
  tool("ellipse", "Ellipse", "O", true),
  tool("polygon", "Polygon", null, true),
  tool("star", "Star", null, true),
  tool("text", "Text", "T", true),
  tool("pen", "Pen", "P", true),
  tool("note", "Note", "N", true),
  tool("marker", "Marker", "M", true),
];

export const ZOOM_ACTS: ReadonlyArray<CanvasAct> = [
  {
    id: "zoom-fit",
    name: "Zoom to fit",
    group: "View",
    keys: "⇧1",
    can: always,
    run: (store) => store.getState().fit(),
  },
  {
    id: "zoom-selection",
    name: "Zoom to selection",
    group: "View",
    keys: "⇧2",
    can: (session) => session.selection.kind !== "none",
    run: (store) => store.getState().fitSelection(),
  },
  {
    id: "zoom-100",
    name: "Zoom to 100 %",
    group: "View",
    keys: "⌘0",
    can: always,
    run: (store) => store.getState().zoomTo(1),
  },
  {
    id: "zoom-in",
    name: "Zoom in",
    group: "View",
    keys: "+",
    can: always,
    run: (store) => store.getState().zoomTo(store.getState().view.zoom * 2),
  },
  {
    id: "zoom-out",
    name: "Zoom out",
    group: "View",
    keys: "−",
    can: always,
    run: (store) => store.getState().zoomTo(store.getState().view.zoom / 2),
  },
];

/** What a canvas without a hand runs: its view's acts. */
export const VIEW_ACTS: ReadonlyArray<CanvasAct> = [...TOOL_ACTS, ...ZOOM_ACTS, ...PLAY_ACTS];

export const actIn = (acts: ReadonlyArray<CanvasAct>, id: string): CanvasAct | undefined =>
  acts.find((act) => act.id === id);

const TOOL_CODES: Readonly<Record<string, CanvasTool>> = {
  KeyV: "move",
  KeyK: "scale",
  KeyH: "hand",
  KeyR: "rectangle",
  KeyO: "ellipse",
  KeyF: "frame",
  KeyA: "frame",
  KeyT: "text",
  KeyN: "note",
  // A comment is a note: pen.dev's and Figma's hands reach for C.
  KeyC: "note",
  KeyM: "marker",
  KeyP: "pen",
};

const ALIGN_CODES: Readonly<Record<string, string>> = {
  KeyA: "left",
  KeyH: "center",
  KeyD: "right",
  KeyW: "top",
  KeyV: "middle",
  KeyS: "bottom",
};

/**
 * Keys held rather than pressed, the arrows and Enter with a tool: the keys table lends their tools while they are
 * down and nudges by the arrows; the shortcuts sheet lists them with the acts.
 */
export const HELD_KEYS: ReadonlyArray<{
  readonly code: string | null;
  readonly keys: string;
  readonly name: string;
  readonly tool: CanvasTool | null;
}> = [
  { code: "Space", keys: "Space", name: "Hold to move the view", tool: "hand" },
  { code: "KeyZ", keys: "Z", name: "Hold to zoom", tool: "zoom" },
  { code: null, keys: "← ↑ → ↓", name: "Nudge by 1 px, with ⇧ by 10 px", tool: null },
  { code: null, keys: "1 … 9, 0", name: "Opacity 10 % … 90 %, 0 for 100 %", tool: null },
  {
    code: null,
    keys: "↵",
    name: "With a tool in hand: put one in",
    tool: null,
  },
];

/**
 * The act a key stands for, by its physical key (⌥ changes the letter a Mac types). `meta` is ⌘
 * or ⌃: tidy up's ⌃⌥T arrives there.
 */
export function actForKey({ code, meta, ctrl = false, shift, alt }: CanvasKey): string | null {
  if (code === "Escape") return "go-out";
  if (code === "Enter" && !meta) return shift ? "go-out" : "go-in";
  // With nothing selected the canvas leaves Tab to the browser, so nobody is held in it.
  if (code === "Tab" && !meta && !alt) return shift ? "select-previous" : "select-next";
  // ? is ⇧/ on most keyboards: the sheet of every key.
  if (code === "Slash" && shift && !meta) return "shortcuts";
  if (ctrl && alt) {
    if (code === "KeyT") return "tidy";
    if (code === "KeyH") return "distribute-x";
    if (code === "KeyV") return "distribute-y";
  }
  if (meta) {
    if (code === "KeyM" && ctrl) return shift ? "mask-release" : "mask-make";
    if (alt && !shift) {
      if (code === "KeyL") return "text-left";
      if (code === "KeyT") return "text-center";
      if (code === "KeyR") return "text-right";
      if (code === "KeyJ") return "text-justify";
    }
    if (!alt && !shift && !ctrl) {
      if (code === "KeyB") return "bold";
      if (code === "KeyI") return "italic";
      if (code === "KeyU") return "underline";
    }
    if (code === "Period" || code === "Comma") {
      const up = code === "Period";
      if (shift && !alt) return up ? "bigger" : "smaller";
      if (alt && !shift) return up ? "heavier" : "lighter";
    }
    // ⌘R renames, as in Figma, never reloads the page under the design.
    if (code === "KeyR" && !alt && !shift && !ctrl) return "rename";
    if (code === "KeyP") return "commands";
    if (code === "KeyZ") return shift ? "redo" : "undo";
    if (code === "KeyE" && shift) return "export";
    if (code === "KeyE" && !alt && !ctrl) return "flatten";
    if (code === "Enter" && alt) return "play";
    if (code === "KeyY") return "redo";
    if (code === "KeyC" && alt) return "copy-style";
    if (code === "KeyK") return alt ? "make-component" : shift ? "picture" : "ask";
    if (shift && code === "KeyH") return "hide";
    if (shift && code === "KeyL") return "lock";
    if (code === "KeyV" && alt) return "paste-style";
    if (code === "KeyF") return "find";
    if (code === "KeyA") return "select-all";
    if (code === "KeyD") return "duplicate";
    // ⌃G alone shows and hides the pages' guides and grids, as in Figma; ⌘G groups.
    if (code === "KeyG" && ctrl && !alt && !shift) return "layout-guides";
    if (code === "KeyG") return alt ? "frame-selection" : shift ? "ungroup" : "group";
    if (code === "Digit0" || code === "Numpad0") return "zoom-100";
    if (code === "Equal" || code === "NumpadAdd") return "zoom-in";
    if (code === "Minus" || code === "NumpadSubtract") return "zoom-out";
    if (code === "BracketRight") return alt || shift ? "front" : "forward";
    if (code === "BracketLeft") return alt || shift ? "back" : "backward";
    return null;
  }
  if (code === "Backspace" || code === "Delete") return "delete";
  if (code === "F2") return "rename";
  if (alt && !shift && code === "Digit1") return "layers";
  if (alt && !shift && code === "Digit4") return "history";
  if (alt && !shift && code === "Digit8") return "properties";
  if (alt && !shift && ALIGN_CODES[code]) return `align-${ALIGN_CODES[code]}`;
  if (shift && alt) {
    if (code === "KeyU") return "join-unite";
    if (code === "KeyS") return "join-subtract";
    if (code === "KeyI") return "join-intersect";
    if (code === "KeyX") return "join-exclude";
  }
  // + and − alone zoom, as in Figma (+ is ⇧= on most keyboards).
  if (!alt && (code === "Equal" || code === "NumpadAdd")) return "zoom-in";
  if (!alt && !shift && (code === "Minus" || code === "NumpadSubtract")) return "zoom-out";
  if (shift && !alt) {
    if (code === "Digit1") return "zoom-fit";
    if (code === "Digit2") return "zoom-selection";
    if (code === "Digit0") return "zoom-100";
    if (code === "KeyA") return "flex-layout";
    if (code === "KeyR") return "rulers";
    if (code === "KeyH") return "flip-x";
    if (code === "KeyV") return "flip-y";
    return null;
  }
  if (!alt && code === "KeyI") return "eyedropper";
  if (!alt && TOOL_CODES[code]) return `tool-${TOOL_CODES[code]}`;
  return null;
}
