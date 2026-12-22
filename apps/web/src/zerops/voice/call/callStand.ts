/**
 * Where a call stands: the message box and the conversation, as the view that draws them serves
 * them. A new conversation's first message moves it to another address, whose view serves them
 * anew; the call goes on there with the hands it has.
 */
import type { CallBox, CallConversation } from "./callHands";

export interface CallStand {
  readonly box: CallBox;
  /** `null` while the page has not read it. */
  readonly conversation: () => CallConversation | null;
}

/** One box and one conversation over whichever view serves them now. */
export function asItStands(at: () => CallStand): CallStand {
  let read: CallConversation | null = null;
  const here = (): CallConversation | null => (read = at().conversation() ?? read);
  // Given out only once `here` has read it.
  const page: CallConversation = {
    now: () => here()!.now(),
    post: (text, id) => here()!.post(text, id),
    withdraw: (runId) => here()!.withdraw(runId),
    stopWork: (card) => here()!.stopWork(card),
    answer: (question, value) => here()!.answer(question, value),
  };
  return {
    box: {
      read: () => at().box.read(),
      write: (text) => at().box.write(text),
      send: (text, id) => at().box.send(text, id),
      stop: () => at().box.stop(),
    },
    conversation: () => (here() === null ? null : page),
  };
}
