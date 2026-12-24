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

/**
 * What a phone's folded composer ends with: while a turn or its background work runs, the open
 * composer's own Stop (beside Send, with words to send); otherwise Send alone.
 */
export function foldedComposerEnd(at: {
  readonly chat: boolean;
  readonly running: boolean;
  readonly backgroundWork: boolean;
}): "work" | "send" {
  return at.chat && (at.running || at.backgroundWork) ? "work" : "send";
}
