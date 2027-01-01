import { use } from "react";

import type { ChatMessage } from "../../types";
import { sendAgainBy } from "../ChatView.logic";
import { InlineButton } from "../ui/button";
import { TimelineRowCtx } from "./timelineContext";

/**
 * Send again under a message its agent did not get, or may not have: no press where another composer
 * has its words or none stands here, and one that waits until the page knows who has them.
 */
export function SendAgain({ message }: { readonly message: ChatMessage }) {
  const { onSendAgain, sendAgainFrom } = use(TimelineRowCtx);
  if (onSendAgain == null || sendAgainFrom == null) return null;
  const { by } = sendAgainBy(message, sendAgainFrom);
  if (by === "none") return null;
  return (
    <InlineButton disabled={by === "waits"} onClick={() => onSendAgain(message)}>
      Send again
    </InlineButton>
  );
}
