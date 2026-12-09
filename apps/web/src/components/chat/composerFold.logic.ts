/**
 * Whether a phone's composer folds once focus has left its editor. It stays open while focus is
 * still within it, while it is being opened, and while its file picker is open: iOS takes focus
 * away to show the picker, and a folded composer drops the toolbar holding the picker's input,
 * so the picked files would arrive at no input.
 */
export function composerFoldsOnBlur(at: {
  readonly phone: boolean;
  readonly opening: boolean;
  readonly picking: boolean;
  readonly focusWithin: boolean;
}): boolean {
  return at.phone && !at.opening && !at.picking && !at.focusWithin;
}
