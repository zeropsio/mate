import { useCallback, useEffect, useEffectEvent, useState, type SetStateAction } from "react";
import type { ChatMessage } from "../../types";
import { revokeUserMessagePreviewUrls } from "../ChatView.logic";

const EMPTY_MESSAGES: ChatMessage[] = [];

export function useOptimisticMessages(threadKey: string | null) {
  const [byThread, setByThread] = useState(() => new Map<string, ChatMessage[]>());
  const setMessages = useCallback(
    (update: SetStateAction<ChatMessage[]>) => {
      if (threadKey === null) return;
      setByThread((current) => {
        const before = current.get(threadKey) ?? EMPTY_MESSAGES;
        const messages = typeof update === "function" ? update(before) : update;
        if (messages === before) return current;
        const next = new Map(current);
        if (messages.length === 0) next.delete(threadKey);
        else next.set(threadKey, messages);
        return next;
      });
    },
    [threadKey],
  );
  const releasePreviews = useEffectEvent(() => {
    for (const messages of byThread.values()) {
      for (const message of messages) revokeUserMessagePreviewUrls(message);
    }
  });
  useEffect(() => () => releasePreviews(), []);
  const messages =
    threadKey === null ? EMPTY_MESSAGES : (byThread.get(threadKey) ?? EMPTY_MESSAGES);
  return [messages, setMessages] as const;
}
