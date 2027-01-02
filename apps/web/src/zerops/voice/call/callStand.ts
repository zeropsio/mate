/**
 * Where a call stands: the message box and the conversation, as the view that draws them serves
 * them. A new conversation's first message moves it to another address, whose view serves them
 * anew; the call goes on there with the hands it has.
 */
import type { ShowAnswer } from "./callEngine";
import type { CallBox, CallConversation } from "./callHands";

/** The side panel beside the conversation, as the call may open it. */
export interface CallPanel {
  readonly show: (what: string, which: string | null) => ShowAnswer;
}

export interface CallStand {
  readonly box: CallBox;
  /** `null` while the page has not read it. */
  readonly conversation: () => CallConversation | null;
  readonly panel: CallPanel;
}

/** The panel of the conversation the call belongs to; another one's is never touched. */
export const panelWhile = (isHere: () => boolean, panel: () => CallPanel | null): CallPanel => ({
  show: (what, which) =>
    (isHere() ? panel()?.show(what, which) : undefined) ?? {
      shown: false,
      why: "their conversation is not on the screen now",
    },
});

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
      keep: (text) => at().box.keep(text),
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
    panel: { show: (what, which) => at().panel.show(what, which) },
  };
}
