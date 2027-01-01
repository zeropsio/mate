import { use } from "react";

import type { ChatMessage } from "../../types";
import { sendAgainBy } from "../ChatView.logic";
import { InlineButton } from "../ui/button";
import { TimelineRowCtx } from "./timelineContext";

/**
 * Send again under a message its agent did not get, or may not have: null where another composer
 * has its words or none stands here, and a press that waits until the page knows who has them.
 * `own`: the viewer wrote the message. The line beside it advises the press only where one is.
 */
export function useSendAgain(message: ChatMessage | undefined, own: boolean) {
  const { onSendAgain, sendAgainFrom } = use(TimelineRowCtx);
  const state = message?.notDelivered?.state;
  if (!own || message === undefined || state === undefined || state === "crew") return null;
  if (onSendAgain == null || sendAgainFrom == null) return null;
  const { by } = sendAgainBy(message, sendAgainFrom);
  if (by === "none") return null;
  return (
    <InlineButton disabled={by === "waits"} onClick={() => onSendAgain(message)}>
      Send again
    </InlineButton>
  );
}
