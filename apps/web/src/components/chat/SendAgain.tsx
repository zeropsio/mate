import { use } from "react";

import type { ChatMessage } from "../../types";
import { wordsToSendAgain } from "../ChatView.logic";
import { InlineButton } from "../ui/button";
import { TimelineRowCtx } from "./timelineContext";

/**
 * Send again under a message its agent did not get, or may not have: null where the Mate does not
 * hand its words back, a composer has them, or none stands here (`wordsToSendAgain`).
 * `own`: the viewer wrote the message. The line beside it advises the press only where one is.
 */
export function useSendAgain(message: ChatMessage | undefined, own: boolean) {
  const { onSendAgain, sendAgainFrom } = use(TimelineRowCtx);
  const state = message?.notDelivered?.state;
  if (!own || message === undefined || state === undefined) return null;
  // Its crew sends the one again; nobody is left to read the other.
  if (state === "crew" || state === "dropped") return null;
  if (onSendAgain == null || sendAgainFrom == null) return null;
  if (wordsToSendAgain(message, sendAgainFrom) === null) return null;
  return <InlineButton onClick={() => onSendAgain(message)}>Send again</InlineButton>;
}
