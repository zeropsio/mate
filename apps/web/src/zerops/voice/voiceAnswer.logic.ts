/** Which answer of the Mate's the voice reads after the person spoke. */
import { firstSpokenPart } from "./voice.logic";

export interface SpokenMessage {
  readonly id: string;
  readonly role: string;
  readonly text: string;
  readonly streaming: boolean;
}

/**
 * The first answer that was not there when the person spoke, once its first paragraph is whole:
 * its id and the words to read. An answer already read is not read again.
 */
export function answerToSay(
  messages: ReadonlyArray<SpokenMessage>,
  known: ReadonlySet<string>,
  said: ReadonlySet<string>,
): { readonly id: string; readonly text: string } | undefined {
  const answer = messages.find(
    (message) => message.role === "assistant" && !known.has(message.id) && !said.has(message.id),
  );
  if (answer === undefined) return undefined;
  const text = firstSpokenPart(answer.text, !answer.streaming);
  return text === undefined ? undefined : { id: answer.id, text };
}
