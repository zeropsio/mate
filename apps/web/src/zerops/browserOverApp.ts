import type { AddressCopy, BrowserDestination } from "@t3tools/client-runtime/zerops/addressFirst";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import { create } from "zustand";

import { pressAddress } from "./pressedAddress";

/**
 * The application's browser opened full screen over the app, in this window, where no conversation
 * has a side panel for it (Settings, the Board). It shows one address of `groupId`'s application,
 * or its first one where it opened on none; its Mate bar switches the shown address in place.
 */
export interface BrowserOverApp {
  readonly groupId: string;
  readonly url?: string;
  readonly copy?: AddressCopy;
}

interface BrowserOverAppState {
  readonly shown: BrowserOverApp | null;
  readonly open: (groupId: string, page?: string | BrowserDestination) => void;
  readonly keepCopy: (shown: BrowserOverApp, copy: AddressCopy) => void;
  readonly close: () => void;
}

export const useBrowserOverApp = create<BrowserOverAppState>()((set) => ({
  shown: null,
  open: (groupId, page) => {
    const destination = typeof page === "string" ? { url: page } : page;
    if (destination === undefined || !isBrowsableUrl(destination.url))
      return set({ shown: { groupId } });
    pressAddress(destination.url);
    set({ shown: { groupId, ...destination } });
  },
  keepCopy: (shown, copy) =>
    set((state) => (state.shown === shown ? { shown: { ...shown, copy } } : state)),
  close: () => set({ shown: null }),
}));

/** Opens an application's address in the browser over the app. */
export function openBrowserOverApp(groupId: string, url?: string) {
  useBrowserOverApp.getState().open(groupId, url);
}
