import { surfaceInHand } from "~/lib/surfaceKeys";

/**
 * Typing with nothing to type into goes to the composer: a printable key,
 * unmodified, outside every field, control and open layer, while the composer
 * can be seen. `ChatView` routes it into the conversation's composer.
 */
const TYPE_TO_FOCUS_EDITABLE_SELECTOR = [
  "input",
  "textarea",
  "select",
  '[contenteditable="true"]',
  '[contenteditable="plaintext-only"]',
  '[role="textbox"]',
].join(",");
const TYPE_TO_FOCUS_INTERACTIVE_SELECTOR = [
  "button",
  "a[href]",
  "summary",
  '[role="button"]',
  '[role="checkbox"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
].join(",");
// Popups match only while open or closing: some stay mounted when closed,
// such as the chat header actions menu. A modal's own popup holds the focus
// once a click lands on it outside its fields — the jump box's list or foot —
// and the letters typed then are the dialog's, never the draft behind it.
const TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR = [
  '[role="dialog"][aria-modal="true"]',
  '[data-slot="dialog"]',
  '[data-slot="dialog-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="alert-dialog-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="sheet-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="command-dialog-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="menu-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="select-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="popover-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="combobox-popup"]:is([data-open],[data-ending-style])',
  '[data-slot="autocomplete-popup"]:is([data-open],[data-ending-style])',
].join(",");

function eventPathContainsSelector(event: Event, selector: string): boolean {
  const path = event.composedPath();
  if (path.length === 0 && event.target) {
    path.push(event.target);
  }
  return path.some((target) => target instanceof Element && target.closest(selector));
}

/** A printable key, unmodified, that no field, key-driven surface or open layer takes. */
export function letterIsFree(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing) return false;
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (event.key.length !== 1) return false;
  // "/" with nothing focused opens the jump box (`jumpSlash.ts`); a slash
  // command starts in the composer once it has the focus.
  if (event.key === "/") return false;

  if (eventPathContainsSelector(event, TYPE_TO_FOCUS_EDITABLE_SELECTOR)) return false;
  // A surface that works by keys keeps them all, those it has no use for too: a letter meant for the
  // design canvas's tools must never start a message.
  if (eventPathContainsSelector(event, '[role="application"]')) return false;
  // Nor one typed with the focus nowhere while that surface is in hand (a list of it just closed).
  if (surfaceInHand(event)) return false;
  // What is typed in a dialog is its own, modal or not.
  if (eventPathContainsSelector(event, '[role="dialog"]')) return false;
  return document.querySelector(TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR) === null;
}

export function shouldTypeToFocusComposer(event: KeyboardEvent): boolean {
  if (!letterIsFree(event)) return false;
  if (eventPathContainsSelector(event, TYPE_TO_FOCUS_INTERACTIVE_SELECTOR)) return false;

  // The right-panel surface launcher claims its shortcut letters while it is
  // visible (data attribute set in RightPanelTabs); those keys open surfaces
  // instead of typing into the composer.
  const launcherKeys = document
    .querySelector("[data-surface-launcher-keys]")
    ?.getAttribute("data-surface-launcher-keys");
  if (launcherKeys && launcherKeys.toLowerCase().includes(event.key.toLowerCase())) return false;

  // A message starts only in a box the person sees: a panel over the conversation (a design at
  // full width, a sheet on a phone) or the stand-in under the stage leaves a loose key nobody's.
  return composerInSight();
}

/**
 * Whether the conversation's box stands where the person sees it: drawn, not inert, and what is
 * at its middle is the box's own (no panel or sheet laid over it).
 */
function composerInSight(): boolean {
  const foot = document.querySelector<HTMLElement>("[data-conversation-footer]");
  if (foot === null || foot.closest("[inert]") !== null) return false;
  const box = foot.querySelector<HTMLElement>('[contenteditable="true"]') ?? foot;
  const seen = box.getBoundingClientRect();
  if (seen.width === 0 || seen.height === 0) return false;
  const at = document.elementFromPoint(seen.x + seen.width / 2, seen.y + seen.height / 2);
  return at !== null && foot.contains(at);
}
