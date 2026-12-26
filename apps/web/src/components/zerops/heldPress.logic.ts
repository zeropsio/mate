/**
 * What becomes of a Send pressed on a Mate that was asleep, once the person is on another page
 * (`HeldPressSender`). It goes as it was pressed, or waits in its composer for their return.
 */
export type HeldPressStep = "wait" | "send" | "late" | "elsewhere";

/** Whether its words and files are all it needs: the rest goes only from its own conversation. */
export function heldPressGoesAlone(draft: {
  readonly prompt: string;
  readonly images: ReadonlyArray<unknown>;
  readonly files: ReadonlyArray<unknown>;
  readonly terminalContexts: ReadonlyArray<unknown>;
  readonly reviewComments: ReadonlyArray<unknown>;
}): boolean {
  const words = draft.prompt.trim();
  return (
    draft.terminalContexts.length === 0 &&
    draft.reviewComments.length === 0 &&
    !words.startsWith("/") &&
    (words !== "" || draft.images.length + draft.files.length > 0)
  );
}

export function heldPressStep(input: {
  readonly pressedAt: number;
  readonly nowMs: number;
  readonly keptMs: number;
  /** Nothing of it needs its conversation open: its content, its model known, no question there. */
  readonly goesAlone: boolean;
  /** The Mate's list, or the conversation itself, is read over a live link. */
  readonly live: boolean;
  /** It is a first message, and the Mate has a conversation begun elsewhere. */
  readonly begunElsewhere: boolean;
}): HeldPressStep {
  if (input.nowMs - input.pressedAt > input.keptMs) return "late";
  if (!input.live) return "wait";
  if (input.begunElsewhere) return "elsewhere";
  return input.goesAlone ? "send" : "wait";
}
