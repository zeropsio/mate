// Tiny event bus allowing components to programmatically open the command palette
// without owning its React state.
const COMMAND_PALETTE_OPEN_EVENT = "t3code:open-command-palette";

export function openCommandPalette(): void {
  window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_OPEN_EVENT));
}

export function onOpenCommandPalette(listener: () => void): () => void {
  const handler = () => {
    listener();
  };
  window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, handler);
  return () => window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, handler);
}

/**
 * The open palette's popup carries this id. Every key pressed anywhere asks whether a palette is
 * open, several times over (each window key handler asks for itself): by id that is one lookup,
 * where a selector searched the whole page each time.
 */
export const COMMAND_PALETTE_ID = "command-palette";

/** Read at event time so consumers do not subscribe to transient dialog state. */
export function isCommandPaletteOpen(): boolean {
  return typeof document !== "undefined" && document.getElementById(COMMAND_PALETTE_ID) !== null;
}
