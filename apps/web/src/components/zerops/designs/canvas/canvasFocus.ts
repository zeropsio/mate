/**
 * Who has the keys of a design. Its room is the design's whole page in the panel (the canvas and
 * everything around it), or the canvas alone where it stands by itself. With anything of the
 * design in hand the canvas's keys work: never the chat's box, never nowhere.
 */
import type { DesignSessionStore } from "../designSession";

const stages = new WeakMap<DesignSessionStore, HTMLElement>();

/** Keys that work a control where they are pressed: the canvas never takes them from one. */
const CONTROL_KEYS = new Set([
  "Enter",
  "Space",
  "Tab",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA");

/** The design's room around a canvas: its page in the panel, or the canvas itself. */
export const designRoomOf = (stage: HTMLElement): HTMLElement =>
  stage.closest<HTMLElement>('[data-right-panel-page="design"]') ?? stage;

/** Gives the canvas the keys. */
export function focusCanvas(store: DesignSessionStore) {
  stages.get(store)?.focus({ preventScroll: true });
}

/** The canvas of `store` is `stage` until the returned call. */
export function holdStage(store: DesignSessionStore, stage: HTMLElement): () => void {
  stages.set(store, stage);
  return () => {
    if (stages.get(store) === stage) stages.delete(store);
  };
}

/**
 * Whether a key pressed in the room is the canvas's: on the canvas itself, or on one of the room's
 * controls (a press of a heading, a layer row, a tab) for a key that works no control there.
 */
export function canvasHears(stage: HTMLElement, event: KeyboardEvent): boolean {
  if (event.target === stage) return true;
  if (event.defaultPrevented || isTyping(event.target)) return false;
  return !CONTROL_KEYS.has(event.code);
}

/**
 * Whether the canvas should take the keys as it comes into view: nothing has them, a control of
 * the design's own room or of the panel's tabs has, or a box the app focused by itself before the
 * person did anything (the composer at a page load). A box the person is typing in keeps them.
 */
export function takesKeysOnArrival(stage: HTMLElement): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return true;
  if (isTyping(active)) return !navigator.userActivation.hasBeenActive;
  return designRoomOf(stage).contains(active) || active.closest('[role="tablist"]') !== null;
}

/** Enter or Escape in a one-line field keeps or drops what was typed, and then the canvas has the keys. */
export function leavesField(event: KeyboardEvent): boolean {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || event.isComposing) return false;
  if (event.key !== "Enter" && event.key !== "Escape") return false;
  // A field that opened a list chooses in it first.
  return target.getAttribute("aria-expanded") !== "true";
}
