/**
 * Which conversation's Tools a person asked to open, and on which tool. Opening it opens the
 * conversation's Tools page in its side panel; the tool it names is opened there until the person
 * leaves the conversation.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import { useRightPanelStore } from "./rightPanelStore";

export interface ConversationToolsRequest {
  readonly threadKey: string;
  readonly focus?: { readonly server: string };
}

interface ConversationToolsState {
  readonly request: ConversationToolsRequest | null;
  readonly open: (
    thread: ScopedThreadRef,
    opening?: { readonly server?: string | undefined },
  ) => void;
  readonly close: (threadKey: string) => void;
}

export const useConversationToolsStore = create<ConversationToolsState>()((set) => ({
  request: null,
  open: (thread, opening) => {
    const server = opening?.server;
    set({
      request: {
        threadKey: scopedThreadKey(thread),
        ...(server === undefined ? {} : { focus: { server } }),
      },
    });
    useRightPanelStore.getState().open(thread, "mcp");
  },
  close: (threadKey) =>
    set((state) => (state.request?.threadKey === threadKey ? { request: null } : state)),
}));
