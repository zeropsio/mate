import type { ComposerWaits } from "./facts.ts";

/** What prevents adding this attachment to the draft? */
export function attachmentRefusal(waits: ComposerWaits): "question-waits" | null {
  return waits.questions ? "question-waits" : null;
}

/** Can files that come on their own (shared to the app) land now, in the message or the answer? */
export function attachmentsLand(waits: ComposerWaits): boolean {
  const destination = attachmentDestination(waits);
  return destination === "message" ? attachmentRefusal(waits) === null : destination === "answer";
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
