/** Which provider state should the composer show as the catalog arrives? */
export function providerChrome(input: {
  picked: boolean;
  catalogKnown: boolean;
}): "picked" | "pending" | "unavailable" {
  if (input.picked) return "picked";
  return input.catalogKnown ? "unavailable" : "pending";
}

/**
 * What the composer knows of the conversation's model: its name, or without one either that the Mate
 * hasn't said it yet ("unread": HQ's row names only the agent) or, in a conversation not begun, that
 * no default is set and the person chooses it ("unchosen").
 */
export function modelStanding(input: {
  model: string | undefined;
  begun: boolean;
}): "named" | "unread" | "unchosen" {
  if (input.model !== undefined && input.model !== "") return "named";
  return input.begun && input.model === "" ? "unread" : "unchosen";
}

/**
 * Does a press wait and go by itself? While the send waits, and while the Mate has not said which
 * agents it has: a pick made from the models last seen shows, and waits for that answer. An answer
 * is given to the question on the screen, never later by itself.
 */
export function pressWaitsFor(input: {
  answering: boolean;
  sendWaits: boolean;
  catalogKnown: boolean;
}): boolean {
  return !input.answering && (input.sendWaits || !input.catalogKnown);
}

/** Can the picked agent take this turn given the provider and Zerops blocks? */
export function agentTakesTurn(input: {
  providerPicked: boolean;
  providerBlock: unknown | null;
  zeropsBlock: unknown | null;
}): boolean {
  return input.providerPicked && input.providerBlock === null && input.zeropsBlock === null;
}

/** Which reason holds this send, given whether the person is answering a question? */
export function sendBlock<R>(input: {
  conversationBlock: R | null;
  answering: boolean;
  attachmentBlock: R | null;
  providerBlock: R | null;
  zeropsBlock: R | null;
}): R | null {
  const { conversationBlock, answering, attachmentBlock, providerBlock, zeropsBlock } = input;
  const agentBlock = providerBlock ?? zeropsBlock;
  return conversationBlock ?? (answering ? null : (attachmentBlock ?? agentBlock));
}
