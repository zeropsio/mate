/**
 * Which conversation's Tools a person asked to open, and on which tool. A
 * Mate's conversation draws it as a sheet until the sheet closes or the person
 * leaves the conversation; the Chief's keeps Tools as its panel page, so its
 * opening also opens that page.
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
    opening: { readonly chief: boolean; readonly server?: string | undefined },
  ) => void;
  readonly close: (threadKey: string) => void;
}

export const useConversationToolsStore = create<ConversationToolsState>()((set) => ({
  request: null,
  open: (thread, { chief, server }) => {
    set({
      request: {
        threadKey: scopedThreadKey(thread),
        ...(server === undefined ? {} : { focus: { server } }),
      },
    });
    if (chief) useRightPanelStore.getState().open(thread, "mcp");
  },
  close: (threadKey) =>
    set((state) => (state.request?.threadKey === threadKey ? { request: null } : state)),
}));
