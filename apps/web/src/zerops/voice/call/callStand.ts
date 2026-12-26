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
    unseenSince: () => here()!.unseenSince(),
  };
  return {
    box: {
      read: () => at().box.read(),
      write: (text) => at().box.write(text),
      send: (text, id) => at().box.send(text, id),
      sendPast: (text, id) => at().box.sendPast(text, id),
      holds: (text) => at().box.holds(text),
      taken: () => at().box.taken(),
      bare: () => at().box.bare(),
      stuck: (id) => at().box.stuck(id),
      waits: (id) => at().box.waits(id),
      stop: () => at().box.stop(),
      answer: (question, value) => at().box.answer(question, value),
    },
    conversation: () => (here() === null ? null : page),
  };
}
