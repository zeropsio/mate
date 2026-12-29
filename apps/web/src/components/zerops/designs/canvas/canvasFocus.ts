/**
 * Who has the keys of a design. Its room is the design's whole page in the panel (the canvas and
 * everything around it), or the canvas alone where it stands by itself. With anything of the
 * design in hand the canvas's keys work: never the chat's box, never nowhere.
 */
import type { DesignSessionStore } from "../designSession";
import { textEnds } from "./textEnds";
import { keepGesture, keepPinch } from "./wheelOwner";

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

/** The whole design around a canvas: its stage, panel, toolbar and column. */
export const designOf = (stage: HTMLElement): HTMLElement =>
  stage.closest<HTMLElement>("[data-design-canvas]") ?? designRoomOf(stage);

/** The canvas's stage of a session, where what reaches it from outside its hands is told. */
export function stageOf(store: DesignSessionStore): HTMLElement | null {
  return stages.get(store) ?? null;
}

/** Keys her words give the canvas (its zoom, ⌘Z after a look): the canvas's by their word. */
const givenByWords = new WeakSet<Event>();

/** A key her open words give the canvas, pressed on its stage. */
export function keyFromWords(stage: HTMLElement | null, init: KeyboardEventInit): void {
  const event = new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true });
  givenByWords.add(event);
  stage?.dispatchEvent(event);
}

/**
 * While a text is open the canvas never hears a key: a key that reaches it anyway (the keys left
 * on a list's press, the stage, nowhere) goes to her words and never acts on what is chosen. A
 * key that ends a text there (Escape, Enter, Tab) ends it, as in her words. True: it was hers.
 */
export function keyToWords(
  store: DesignSessionStore,
  stage: HTMLElement,
  event: KeyboardEvent,
): boolean {
  const session = store.getState();
  const open = session.editingText;
  if (open === null) return false;
  // Given by her words themselves (`keyFromWords`): the canvas's by their word.
  if (givenByWords.has(event)) return false;
  event.preventDefault();
  event.stopPropagation();
  const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
  if (plain && textEnds({ kind: "key", key: event.key })) {
    session.setEditingText(null);
    stage.focus({ preventScroll: true });
    return true;
  }
  const port = session.frame(open.screen);
  port?.focus();
  if (!plain || event.isComposing) return true;
  if (event.key === "Backspace" || event.key === "Delete")
    port?.post({ kind: "text-delete", forward: event.key === "Delete" });
  else if ([...event.key].length === 1) port?.post({ kind: "text-insert", words: event.key });
  return true;
}

/**
 * The keys given to the canvas while a text is open go to her words: whoever gives them (a list
 * closing onto the stage, the room after Enter in a field, `focusCanvas`). Until the returned call.
 */
export function keysToOpenText(store: DesignSessionStore, stage: HTMLElement): () => void {
  const onFocus = () => {
    const open = store.getState().editingText;
    if (open !== null) store.getState().frame(open.screen)?.focus();
  };
  stage.addEventListener("focus", onFocus);
  return () => stage.removeEventListener("focus", onFocus);
}

/** Gives the canvas the keys. */
export function focusCanvas(store: DesignSessionStore) {
  stages.get(store)?.focus({ preventScroll: true });
}

/**
 * Gives the inspector the keys (⌥8, as Figma's design panel): its first field, or its first press
 * where it has none. A sheet folded at a narrow canvas's foot opens first. Tab walks it from there.
 */
export function focusProperties(store: DesignSessionStore, opened = false) {
  // The column, never the view corner's press that bears the same name.
  const stage = stages.get(store);
  const properties = stage?.querySelector<HTMLElement>('aside[aria-label="Properties"]');
  if (!properties) {
    // Closed by the person: asking for them is opening them, by the corner's own press.
    const press = stage?.querySelector<HTMLElement>(
      'button[aria-label="Properties"][aria-pressed="false"]',
    );
    if (opened || !press) return;
    press.click();
    requestAnimationFrame(() => requestAnimationFrame(() => focusProperties(store, true)));
    return;
  }
  const first = () =>
    properties.querySelector<HTMLElement>("input:not([disabled]):not([type=hidden])") ??
    properties.querySelector<HTMLElement>("button:not([disabled]), [tabindex='0']");
  const folded = properties.closest("[inert]");
  if (folded === null) {
    first()?.focus();
    return;
  }
  folded
    .closest("[role=region]")
    ?.querySelector<HTMLElement>("button[aria-expanded=false]")
    ?.click();
  // Open, the sheet takes keys at its next frame.
  requestAnimationFrame(() => requestAnimationFrame(() => first()?.focus()));
}

/**
 * Goes to one property of what is selected ("colour", "size", "font" typed in ⌘P): the first of
 * `rows` (the ids rows wear) that stands in the column. Where the column is hidden, it
 * opens first. A colour's picker and a font's list open; a number is selected
 * to be typed over.
 */
export function focusProperty(store: DesignSessionStore, rows: ReadonlyArray<string>) {
  const stage = stages.get(store);
  if (!stage) return;
  const find = () => {
    for (const row of rows) {
      const found = stage.querySelector<HTMLElement>(
        `aside[aria-label="Properties"] [data-row="${row}"]`,
      );
      if (found) return found;
    }
    return null;
  };
  const go = (row: HTMLElement) => {
    const colour = row.querySelector<HTMLElement>('button[aria-label$="pick a colour"]');
    if (colour) return colour.click();
    const field = row.querySelector<HTMLElement>("input:not([disabled]):not([type=hidden])");
    if (field instanceof HTMLInputElement) {
      field.focus();
      return field.select();
    }
    const press = row.querySelector<HTMLElement>("button:not([disabled])");
    press?.focus();
    press?.click();
  };
  const here = find();
  if (here) return go(here);
  // The column is hidden: it opens first.
  stage
    .querySelector<HTMLElement>('button[aria-label="Properties"][aria-pressed="false"]')
    ?.click();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const there = find();
      if (there) go(there);
    }),
  );
}

/**
 * The canvas of `store` is `stage` until the returned call. It wears a ring (`data-tabbed`) only
 * while Tab brought the keys to it: a page load, Enter in a field or a closed menu give them back
 * with nothing to say, and Tab pressed on the canvas itself goes to the next element.
 */
export function holdStage(store: DesignSessionStore, stage: HTMLElement): () => void {
  stages.set(store, stage);
  // A field's ⌘Z is its own only for typing since it got the keys (`fieldKeeps`).
  const room = designRoomOf(stage);
  const given = (event: Event) => {
    if (isTyping(event.target))
      heldAsGiven.set(event.target as HTMLElement, wordsOf(event.target as HTMLElement));
  };
  room.addEventListener("focusin", given);
  room.addEventListener("change", given);
  // A page's frame holds the keys only while a field of this person is open in it: whichever way
  // the field ends (left, taken away, its element drawn anew) or never opens, the canvas has them.
  const inFrame = () => {
    const at = document.activeElement;
    return at instanceof HTMLIFrameElement && stage.contains(at);
  };
  let checking = 0;
  const keysBack = () => {
    cancelAnimationFrame(checking);
    // A frame after: a field that is opening is said open by then.
    checking = requestAnimationFrame(() => {
      if (store.getState().editingText === null && inFrame()) stage.focus({ preventScroll: true });
    });
  };
  const onFrameFocus = (event: FocusEvent) => {
    if (event.target instanceof HTMLIFrameElement) keysBack();
  };
  stage.addEventListener("focusin", onFrameFocus);
  const unfollow = store.subscribe((state, before) => {
    if (before.editingText !== null && state.editingText === null) keysBack();
  });
  let pressedHere = false;
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.code === "Tab") pressedHere = true;
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.code !== "Tab") return;
    // A Tab that brought the keys to a press on the canvas (Share, a bar) rings that press alone.
    if (!pressedHere && document.activeElement === stage)
      stage.toggleAttribute("data-tabbed", true);
    pressedHere = false;
  };
  const onLeft = () => {
    pressedHere = false;
    stage.toggleAttribute("data-tabbed", false);
  };
  stage.addEventListener("keydown", onKeyDown, true);
  stage.addEventListener("keyup", onKeyUp);
  stage.addEventListener("blur", onLeft);
  stage.addEventListener("pointerdown", onLeft);
  return () => {
    if (stages.get(store) === stage) stages.delete(store);
    stage.removeEventListener("keydown", onKeyDown, true);
    stage.removeEventListener("keyup", onKeyUp);
    stage.removeEventListener("blur", onLeft);
    stage.removeEventListener("pointerdown", onLeft);
    room.removeEventListener("focusin", given);
    room.removeEventListener("change", given);
    stage.removeEventListener("focusin", onFrameFocus);
    unfollow();
    cancelAnimationFrame(checking);
  };
}

/** The keys a field keeps for its own words while it has some: select all, copy, cut, paste, undo. */
const FIELD_KEYS = new Set(["KeyA", "KeyC", "KeyV", "KeyX", "KeyZ"]);

const wordsOf = (field: HTMLElement) =>
  field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? field.value
    : (field.textContent ?? "");

const hasWords = (field: HTMLElement) => wordsOf(field).length > 0;

/** What a field held as it got the keys, or as its value was last set: typing of hers is since. */
const heldAsGiven = new WeakMap<HTMLElement, string>();

/** Whether a field holds typing of the person's since it got the keys: its ⌘Z has something to take. */
const typedSince = (field: HTMLElement) => {
  const held = heldAsGiven.get(field);
  return held === undefined ? hasWords(field) : wordsOf(field) !== held;
};

const withMod = (event: KeyboardEvent) => event.metaKey || event.ctrlKey;

/**
 * Whether a field keeps a key as one of its editing keys: ⌘ alone (⇧⌘Z too), while it has words;
 * ⌘Z and ⇧⌘Z while it holds typing of hers since it got the keys, else they are the page's.
 */
export function fieldKeeps(event: KeyboardEvent): boolean {
  return (
    isTyping(event.target) &&
    FIELD_KEYS.has(event.code) &&
    !event.altKey &&
    (!event.shiftKey || event.code === "KeyZ") &&
    (event.code === "KeyZ"
      ? typedSince(event.target as HTMLElement)
      : hasWords(event.target as HTMLElement))
  );
}

/**
 * Whether a key takes back or makes again (⌘Z, ⇧⌘Z, ⌘Y) where it is not a field's own: while an
 * earlier moment is looked at, it brings the design back to now, and does nothing else.
 */
export function backToNow(event: KeyboardEvent): boolean {
  return (
    withMod(event) &&
    !event.altKey &&
    (event.code === "KeyZ" || (event.code === "KeyY" && !event.shiftKey)) &&
    !(isTyping(event.target) && fieldKeeps(event))
  );
}

/**
 * Whether a key pressed in the room is the canvas's: on the canvas itself; in a field, a key with
 * ⌘ or ⌃ that is no editing key of the field's words (⌘D, ⌘G, ⌘K; ⌘Z once it is empty); on one of
 * the room's controls (a heading, a layer row, a tab), a key that works no control there.
 */
export function canvasHears(stage: HTMLElement, event: KeyboardEvent): boolean {
  if (event.target === stage) return true;
  if (isTyping(event.target)) return withMod(event) && !fieldKeeps(event);
  if (event.defaultPrevented) return false;
  return withMod(event) || !CONTROL_KEYS.has(event.code);
}

/**
 * A field the canvas takes a key from first sets what was typed, as its Enter does, and gives up
 * the keys: the act then runs on the selection as it stands with those words.
 */
export function settleField(field: HTMLElement) {
  field.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }),
  );
  field.blur();
}

/** The menus and dialogs opened from inside a design's room: their keys are the design's too. */
const popupsOfRooms = new WeakSet<Element>();

/** The menu or dialog a focus went into from a room, or from one of its popups, if it did. */
export function popupEntered(room: HTMLElement, event: FocusEvent): Element | null {
  const target = event.target;
  const from = event.relatedTarget;
  if (!(target instanceof Element) || room.contains(target)) return null;
  const popup = target.closest(
    '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]',
  );
  if (!popup || !(from instanceof Element)) return null;
  const cameFromRoom =
    room.contains(from) || [...ancestorsOf(from)].some((each) => popupsOfRooms.has(each));
  if (!cameFromRoom) return null;
  popupsOfRooms.add(popup);
  (popup as HTMLElement).addEventListener("wheel", keepPinch, { passive: false });
  popup.addEventListener("gesturestart", keepGesture);
  popup.addEventListener("gesturechange", keepGesture);
  return popup;
}

function* ancestorsOf(element: Element) {
  for (let at: Element | null = element; at !== null; at = at.parentElement) yield at;
}

/** Whether an element stands inside a menu or dialog of a design's. */
const inPopupOfRoom = (element: Element) =>
  [...ancestorsOf(element)].some((each) => popupsOfRooms.has(each));

/** Whether a key was pressed inside a menu or dialog of a design's. */
export function inRoomPopup(event: KeyboardEvent): boolean {
  return event.target instanceof Element && inPopupOfRoom(event.target);
}

/** Whether an element is the design's: in its room, or in a menu or dialog opened from it. */
export const ofRoom = (room: HTMLElement, element: EventTarget | null): boolean =>
  element instanceof Element && (room.contains(element) || inPopupOfRoom(element));

/**
 * Whether a focus is a list or picker of the room closing onto the control that opened it (a
 * Weight's press, a font's) after a press in it: the canvas takes the keys from there, so a letter
 * is a tool again and never the closed list's typeahead. A field the person pressed to close it
 * keeps them, and so does a control whose list was closed by its keys (Enter, Escape): the browser
 * rings it then (`:focus-visible`), and the person walks on from what they just set. `from`: where
 * the focus came from, or the popup last entered where a list taken away with the focus in it says
 * nothing (a menu closed by Escape).
 */
export function closedOntoControl(
  stage: HTMLElement,
  target: EventTarget | null,
  from: EventTarget | null,
): boolean {
  return (
    target instanceof HTMLElement &&
    target !== stage &&
    !isTyping(target) &&
    !target.matches(":focus-visible") &&
    designRoomOf(stage).contains(target) &&
    from instanceof Element &&
    !designRoomOf(stage).contains(from) &&
    inPopupOfRoom(from)
  );
}

/**
 * Whether the canvas should take the keys as it comes into view: nothing has them (or only what
 * holds the canvas, the sheet the panel stands in), a control of the design's own room or of the
 * panel's tabs has, or a box the app focused by itself before the person did anything (the
 * composer at a page load). A box the person is typing in keeps them.
 */
export function takesKeysOnArrival(stage: HTMLElement): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body || active.contains(stage))
    return true;
  if (isTyping(active)) return !navigator.userActivation.hasBeenActive;
  return designRoomOf(stage).contains(active) || active.closest('[data-slot="tab-strip"]') !== null;
}

/** Enter or Escape in a one-line field keeps or drops what was typed, and then the canvas has the keys. */
export function leavesField(event: KeyboardEvent): boolean {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || event.isComposing) return false;
  if (event.key !== "Enter" && event.key !== "Escape") return false;
  // A field that opened a list chooses in it first.
  return target.getAttribute("aria-expanded") !== "true";
}

/**
 * After a key in the room: where Enter or Escape left a field (its value set) or Escape a press of
 * the inspector, and the keys stayed there or went nowhere, the canvas takes them, or the words of
 * a text open for writing (Enter in a panel field: the value set, her words have the keys again). A field whose
 * value could not be read (`aria-invalid`) keeps them, to be put right.
 */
export function keysAfterField(
  event: KeyboardEvent,
  /** Who takes the keys: the canvas, or the words of a text open for writing. */
  home: () => void,
  /** After the key's own doing (the form it sent, the focus it moved). */
  later: (then: () => void) => void = (then) => setTimeout(then, 0),
): void {
  const field = leavesField(event) ? event.target : null;
  // Escape on a press of the inspector leaves it for the canvas, the selection as it was (⌥8
  // came in): unless a list or popup of its own took that Escape first.
  const press =
    field === null && event.key === "Escape" && event.target instanceof Element
      ? event.target.closest('[aria-label="Properties"]') === null
        ? null
        : event.target
      : null;
  later(() => {
    const active = document.activeElement;
    if (
      !active ||
      active === document.body ||
      // A field whose value could not be read keeps the keys, to be put right.
      (field !== null && active === field && active.getAttribute("aria-invalid") !== "true") ||
      (press !== null && active === press && !event.defaultPrevented)
    ) {
      home();
    }
  });
}
