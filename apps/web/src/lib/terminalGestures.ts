// What a key or mouse press in a terminal means: the decisions the Ghostty surface asks of each
// event, over the event's own fields and the platform alone.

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
