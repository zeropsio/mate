import type { ComposerWaits } from "./facts.ts";

/**
 * What prevents adding this attachment to the draft? Files `shared` to the app are given to the
 * Mate, not to its question: the draft takes and keeps them behind it.
 */
export function attachmentRefusal(waits: ComposerWaits, shared: boolean): "question-waits" | null {
  return waits.questions && !shared ? "question-waits" : null;
}

/** Which attachment holds the send while its picture or upload is preparing? */
export function attachmentSendBlock<R>(input: {
  picturesBlock: R | null;
  uploadBlock: R | null;
}): R | null {
  return input.picturesBlock ?? input.uploadBlock;
}

/** Where does a file picked or pasted into the composer go? */
export function attachmentDestination(waits: ComposerWaits): "answer" | "message" | "nowhere" {
  switch (waits.openQuestion) {
    case "own-words":
      return "answer";
    case "choice-only":
      return "nowhere";
    case "none":
      return "message";
  }
}
