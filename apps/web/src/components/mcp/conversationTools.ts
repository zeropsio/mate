import type { ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";

const OPEN_TOOLS = "t3code:open-conversation-tools";

interface ConversationToolsRequest {
  readonly threadKey: string;
  readonly server?: string;
}

export function requestConversationTools(thread: ScopedThreadRef, server?: string): void {
  window.dispatchEvent(
    new CustomEvent<ConversationToolsRequest>(OPEN_TOOLS, {
      detail: { threadKey: scopedThreadKey(thread), ...(server === undefined ? {} : { server }) },
    }),
  );
}

export function onConversationTools(
  listener: (request: ConversationToolsRequest) => void,
): () => void {
  const receive = (event: Event) =>
    listener((event as CustomEvent<ConversationToolsRequest>).detail);
  window.addEventListener(OPEN_TOOLS, receive);
  return () => window.removeEventListener(OPEN_TOOLS, receive);
}
