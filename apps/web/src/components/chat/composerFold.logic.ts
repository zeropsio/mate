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
 * Whether a phone's composer is one row: focus has left it and nothing holds it open. The row's
 * Send is the chat's, so a task being written holds it open, where Put on board stands.
 */
export function composerFolded(at: {
  readonly phone: boolean;
  /** Held open from outside, as while a question is answered. */
  readonly heldOpen: boolean;
  readonly focused: boolean;
  readonly taskWritten: boolean;
}): boolean {
  return at.phone && !at.heldOpen && !at.focused && !at.taskWritten;
}

/**
 * What a phone's folded composer ends with: while a turn or its background work runs, or a pressed
 * send is on its way, the open composer's own end (Stop, the turning circle); otherwise Send alone.
 */
export function foldedComposerEnd(at: {
  readonly chat: boolean;
  readonly running: boolean;
  readonly backgroundWork: boolean;
  /** A pressed send that hasn't gone yet. */
  readonly sending: boolean;
}): "work" | "send" {
  return at.chat && (at.running || at.backgroundWork || at.sending) ? "work" : "send";
}
