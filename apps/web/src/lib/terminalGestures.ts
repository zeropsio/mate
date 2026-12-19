import { resolveEventKeys } from "../keybindings";
import { isMacPlatform, isWindowsPlatform } from "./utils";

// What a key or mouse press in a terminal means: the decisions the Ghostty surface asks of each
// event, over the event's own fields and the platform alone.

type TerminalShortcutEvent = Pick<
  KeyboardEvent,
  "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
>;

/** The X11 button a browser mouse button reports to a terminal program as. */
export function ghosttyMouseButton(button: number): number | null {
  switch (button) {
    case 0:
      return 1;
    case 1:
      return 3;
    case 2:
      return 2;
    // X11 reserves buttons 4–7 for scrolling; browser Back/Forward are 8 and 9.
    case 3:
      return 8;
    case 4:
      return 9;
    default:
      return null;
  }
}

/** The X11 button of a drag, read from the buttons a `MouseEvent.buttons` mask holds down. */
export function ghosttyMouseButtonFromButtons(buttons: number): number | null {
  if ((buttons & 1) !== 0) return 1;
  if ((buttons & 4) !== 0) return 3;
  if ((buttons & 2) !== 0) return 2;
  if ((buttons & 8) !== 0) return 8;
  if ((buttons & 16) !== 0) return 9;
  return null;
}

/** Whether a key press copies the terminal's selection rather than reaching the program. */
export function isTerminalCopyShortcut(event: TerminalShortcutEvent, platform: string): boolean {
  const keys = resolveEventKeys(event);
  if (keys.has("insert") && !isMacPlatform(platform)) {
    return event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
  }
  if (!keys.has("c")) return false;
  // Alt, or the other primary modifier, makes a chord a program may bind, as Emacs binds C-M-c.
  if (event.altKey) return false;
  return isMacPlatform(platform)
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}

/** Whether a key press pastes the clipboard into the terminal rather than reaching the program. */
export function isTerminalPasteShortcut(event: TerminalShortcutEvent, platform: string): boolean {
  const keys = resolveEventKeys(event);
  if (keys.has("insert") && !isMacPlatform(platform)) {
    return event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
  }
  if (!keys.has("v")) return false;
  if (isMacPlatform(platform)) return event.metaKey;
  // Windows terminals paste on Ctrl+V; Linux terminals keep it for the shell's ^V.
  if (isWindowsPlatform(platform)) return event.ctrlKey && !event.altKey && !event.metaKey;
  return event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
}
