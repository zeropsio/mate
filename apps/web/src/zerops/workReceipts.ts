import { useEffect } from "react";
import { create } from "zustand";

interface Conversation {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly conversationId: string;
}

export type WorkReceipt =
  | { readonly kind: "dropped" | "removed"; readonly title: string }
  | { readonly kind: "changed"; readonly title: string; readonly key: string }
  | { readonly kind: "live"; readonly title: string; readonly url?: string | undefined };

type ReceivedWork = WorkReceipt & { readonly at: number };
const useReceipts = create<{
  readonly byConversation: ReadonlyMap<string, ReceivedWork>;
  readonly dismissedLiveAt: ReadonlyMap<string, string>;
}>(() => ({
  byConversation: new Map(),
  dismissedLiveAt: new Map(),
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

function dismissWork(key: string, receipt: ReceivedWork) {
  useReceipts.setState((state) => {
    if (state.byConversation.get(key) !== receipt) return state;
    const byConversation = new Map(state.byConversation);
    byConversation.delete(key);
    return { byConversation };
  });
}

export function useWorkReceipt(conversation: Conversation, lastMessageAt: string | undefined) {
  const key = conversationKey(conversation);
  const receipt = useReceipts(({ byConversation }) => byConversation.get(key));
  const dismissedLiveAt = useReceipts((state) => state.dismissedLiveAt.get(key));
  const expired =
    receipt !== undefined && lastMessageAt !== undefined && Date.parse(lastMessageAt) >= receipt.at;
  useEffect(() => {
    if (expired) dismissWork(key, receipt);
  }, [expired, key, receipt]);
  return {
    receipt: expired ? undefined : receipt,
    dismiss: receipt === undefined ? undefined : () => dismissWork(key, receipt),
    dismissedLiveAt,
    dismissLive: (at: string) => {
      useReceipts.setState((state) => ({
        dismissedLiveAt: new Map(state.dismissedLiveAt).set(key, at),
      }));
    },
  };
}
