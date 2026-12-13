import { isEditableFocused } from "../../lib/editableFocus";

// A dialog or sheet open over the composer owns the keyboard.
const OPEN_MODAL_LAYER_SELECTOR =
  ':is([data-slot="dialog-popup"], [data-slot="alert-dialog-popup"], [data-slot="command-dialog-popup"], [data-slot="sheet-popup"]):is([data-open],[data-ending-style])';

/**
 * Whether ⌘S pressed at `target` stashes this composer's draft: never while the person types
 * in another field (a search box, the Files editor) or works in a dialog or sheet the composer
 * is not part of.
 */
export function isComposerStashKey(
  target: EventTarget | null,
  composerForm: HTMLFormElement | null,
): boolean {
  const modalLayer = document.querySelector(OPEN_MODAL_LAYER_SELECTOR);
  if (modalLayer !== null && !(composerForm !== null && modalLayer.contains(composerForm))) {
    return false;
  }
  return (
    !isEditableFocused(target) ||
    (target instanceof Node && composerForm?.contains(target) === true)
  );
}
