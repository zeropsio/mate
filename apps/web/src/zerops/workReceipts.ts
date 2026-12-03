import { useEffect } from "react";
import { create } from "zustand";

interface Conversation {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly conversationId: string;
}

export interface WorkReceipt {
  readonly kind: "dropped" | "removed";
  readonly title: string;
}

type ReceivedWork = WorkReceipt & { readonly at: number };
const useReceipts = create<{ readonly byConversation: ReadonlyMap<string, ReceivedWork> }>(() => ({
  byConversation: new Map(),
}));

function conversationKey({ groupId, mateProjectId, conversationId }: Conversation): string {
  return JSON.stringify([groupId, mateProjectId, conversationId]);
}

/** A confirmed write leaves a receipt in this tab, in the conversation that held the work. */
export function receiveWork(conversation: Conversation, receipt: WorkReceipt): void {
  const key = conversationKey(conversation);
  const item = { ...receipt, at: Date.now() };
  useReceipts.setState(({ byConversation }) => ({
    byConversation: new Map(byConversation).set(key, item),
  }));
}

export function useWorkReceipt(conversation: Conversation, lastMessageAt: string | undefined) {
  const key = conversationKey(conversation);
  const receipt = useReceipts(({ byConversation }) => byConversation.get(key));
  const expired =
    receipt !== undefined && lastMessageAt !== undefined && Date.parse(lastMessageAt) >= receipt.at;
  useEffect(() => {
    if (!expired) return;
    useReceipts.setState((state) => {
      if (state.byConversation.get(key) !== receipt) return state;
      const byConversation = new Map(state.byConversation);
      byConversation.delete(key);
      return { byConversation };
    });
  }, [expired, key, receipt]);
  return expired ? undefined : receipt;
}
